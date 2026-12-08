const { chromium } = require('playwright');
const fs = require('fs');
const BASE = process.env.BASE_URL || 'http://localhost:4173';
const FX = require('path').join(__dirname, '../tests/fixtures/');
const OUT = require('path').join(__dirname, '../test-results/e2e/');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

function jpegSize(buf) {
  let i = 2;
  while (i < buf.length) {
    const marker = buf[i + 1];
    const len = buf.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
    i += 2 + len;
  }
  return null;
}

function checkJpegSize(label, w, h) {
  const file = fs.readdirSync(OUT).find((f) => f.startsWith(label + '__'));
  const size = file && jpegSize(fs.readFileSync(OUT + file));
  if (!size || size.w !== w || size.h !== h) {
    process.exitCode = 1;
    console.log(`FAIL ${label}: expected ${w}×${h}, got ${size ? size.w + '×' + size.h : 'nothing'}`);
  } else console.log(`OK   ${label}: output is ${w}×${h}`);
}

async function checkOrganized() {
  const { PDFDocument } = require('pdf-lib');
  const file = fs.readdirSync(OUT).find((f) => f.startsWith('organize__'));
  if (!file) return;
  const src = await PDFDocument.load(fs.readFileSync(FX + 'five-pages.pdf'));
  const out = await PDFDocument.load(fs.readFileSync(OUT + file));
  // Pages are told apart by a hash of their content streams.
  const { PDFArray } = require('pdf-lib');
  // Each fixture page is one full-page image, so hash its content stream plus the images it draws.
  const { PDFName, PDFDict } = require('pdf-lib');
  const hash = (pg) => {
    const ctx = pg.doc.context;
    const c = pg.node.Contents();
    const streams = c instanceof PDFArray ? c.asArray().map((r) => ctx.lookup(r)) : [c];
    const xobjects = pg.node.Resources()?.lookupMaybe(PDFName.of('XObject'), PDFDict);
    if (xobjects) for (const [, ref] of xobjects.entries()) streams.push(ctx.lookup(ref));
    return require('crypto').createHash('sha1').update(Buffer.concat(streams.map((st) => Buffer.from(st.getContents())))).digest('hex').slice(0, 8);
  };
  const sizes = (d) => d.getPages().map(hash);
  const s = sizes(src);
  const o = sizes(out);
  if (new Set(s).size !== 5) console.log('note: fixture pages are not all distinct');
  const rotations = out.getPages().map((pg) => pg.getRotation().angle);
  const expected = [s[4], s[0], s[2], s[3]];
  if (out.getPageCount() !== 4 || o.join() !== expected.join() || rotations.join() !== '0,90,0,0') {
    process.exitCode = 1;
    console.log(`FAIL organize check: pages ${o.join(' ')} rotations ${rotations.join(',')} (expected ${expected.join(' ')} / 0,90,0,0)`);
  } else console.log('OK   organize check: 4 pages, page 5 first, page 1 turned 90°, page 2 gone');
}

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const problems = [];
  const requests = [];
  // "GPU stall due to ReadPixels" comes from Playwright screenshotting the WebGL map, not from the app.
  p.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/GL Driver Message/.test(m.text())) problems.push(`[${m.type()}] ${m.text()}`); });
  p.on('pageerror', (e) => problems.push(`[pageerror] ${e.message}`));
  p.on('request', (r) => { if (!r.url().startsWith(BASE) && !r.url().startsWith('blob:') && !r.url().startsWith('data:')) requests.push(r.url()); });
  await p.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => console.error('CSP', e.violatedDirective, e.blockedURI)));

  const actions = p.locator('.settings-actions');
  async function run(label, path, files, setup, opts = {}) {
    const t0 = Date.now();
    try {
      await p.goto(BASE + path, { waitUntil: 'networkidle' });
      await p.locator('input[type=file]').first().setInputFiles(files.map((f) => FX + f));
      if (setup) await setup();
      if (!opts.noRun) {
        const btn = actions.locator('button.btn-primary').first();
        await btn.waitFor();
        await p.waitForFunction((el) => !el.disabled, await btn.elementHandle(), { timeout: 20000 });
        await btn.click();
      }
      const dl = actions.locator('button', { hasText: /Download|Save as web page/ }).first();
      await dl.waitFor({ timeout: 60000 });
      await p.waitForTimeout(300);
      await p.screenshot({ path: `${OUT}tool-${label}.png`, fullPage: true });
      const [download] = await Promise.all([p.waitForEvent('download'), dl.click()]);
      const name = `${label}__${download.suggestedFilename()}`;
      await download.saveAs(OUT + name);
      console.log(`OK   ${label}: ${name} (${fs.statSync(OUT + name).size} B, ${Date.now() - t0} ms)`);
    } catch (e) {
      await p.screenshot({ path: `${OUT}fail-${label}.png`, fullPage: true }).catch(() => {});
      process.exitCode = 1;
      console.log(`FAIL ${label}: ${e.message.split('\n')[0]}`);
    }
  }
  const seg = (_g, option) => p.getByRole('radio', { name: option, exact: true }).click();

  await run('convert-png', '/images/convert', ['photo-gps.jpg', 'photo.heic', 'graphic-text.png', 'small.gif', 'photo-rotated.jpg'], () => seg('Convert to', 'PNG'));
  await run('convert-webp', '/images/convert', ['photo-gps.jpg'], () => seg('Convert to', 'WebP'));
  await run('compress-100kb', '/images/compress', ['large.jpg'], async () => {
    await p.getByRole('button', { name: '100 KB' }).click().catch(async () => { await seg('', 'Size limit'); await p.getByRole('button', { name: '100 KB' }).click(); });
  });
  await run('resize-exact', '/images/resize', ['photo-rotated.jpg'], async () => {
    await p.getByRole('button', { name: /Passport/ }).click();
  });
  await run('metadata', '/images/remove-metadata', ['photo-gps.jpg', 'photo-exif.webp', 'photo-rotated.jpg', 'photo.heic']);
  await run('images-to-pdf', '/pdf/from-images', ['photo-gps.jpg', 'graphic-text.png', 'photo-rotated.jpg', 'photo.heic']);
  await run('merge', '/pdf/merge', ['five-pages.pdf', 'two-pages.pdf']);
  await run('split-ranges', '/pdf/split', ['five-pages.pdf'], async () => {
    await seg('', 'Ranges');
    await p.locator('.settings input.input').fill('1-2, 4, 5-');
  });
  await run('split-pick', '/pdf/split', ['five-pages.pdf'], async () => {
    await p.locator('.page-tile').nth(1).waitFor();
    await p.locator('.page-tile').nth(1).click();
    await p.locator('.page-tile').nth(3).click();
  });
  await run('pdf-to-images', '/pdf/to-images', ['two-pages.pdf'], async () => {
    await p.locator('.page-tile').first().waitFor();
    await seg('', 'JPG');
  });
  await run('word', '/word/to-html', ['notes.docx'], null, { noRun: true });

  // Crop: passport preset, drag and nudge the frame, turn right, export at exactly 413 × 531.
  await run('crop-passport', '/images/crop', ['photo-rotated.jpg'], async () => {
    await p.locator('.crop-box').waitFor();
    await seg('', 'Passport');
    const box = await p.locator('.crop-box').boundingBox();
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await p.mouse.down();
    await p.mouse.move(box.x + box.width / 2 + 30, box.y + box.height / 2 + 10, { steps: 5 });
    await p.mouse.up();
    await p.locator('.crop-box').focus();
    await p.keyboard.press('ArrowLeft');
    await p.getByRole('button', { name: 'Right', exact: true }).click();
    await p.locator('.crop-handle-se').focus();
    await p.keyboard.press('Shift+ArrowLeft');
    const readout = await p.locator('.crop-readout').innerText();
    if (!/Saved at 413 × 531 px/.test(readout)) throw new Error('passport readout: ' + readout);
  });
  checkJpegSize('crop-passport', 413, 531);

  // Organize: turn page 1, remove page 2, move page 5 to the front with the keyboard.
  await run('organize', '/pdf/organize', ['five-pages.pdf'], async () => {
    await p.locator('.organize-tile').nth(4).waitFor();
    await p.getByRole('button', { name: 'Turn page 1 right' }).click();
    await p.getByRole('button', { name: 'Remove page 2' }).click();
    const grip = p.getByRole('button', { name: /^Move page 5\./ });
    await grip.focus();
    for (let i = 0; i < 4; i++) await p.keyboard.press('ArrowLeft');
    await p.waitForTimeout(400);
  });
  await checkOrganized();

  // Compare is optional: it only opens from its button, after a result exists.
  try {
    await p.goto(BASE + '/images/compress', { waitUntil: 'networkidle' });
    await p.locator('input[type=file]').first().setInputFiles([FX + 'large.jpg']);
    if (await p.locator('.compare-dialog').count()) throw new Error('compare opened before asked');
    await actions.locator('button.btn-primary').first().click();
    await p.getByRole('button', { name: /^Compare / }).click();
    await p.locator('.compare-stage').waitFor({ timeout: 15000 });
    await p.locator('.compare-range').fill('25');
    await p.getByRole('radio', { name: 'Actual pixels' }).click();
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${OUT}tool-compare.png` });
    await p.keyboard.press('Escape');
    await p.locator('.compare-dialog').waitFor({ state: 'detached' });
    console.log('OK   compare: opens on request, slider and zoom work, Escape closes');
  } catch (e) {
    process.exitCode = 1;
    console.log(`FAIL compare: ${e.message.split('\n')[0]}`);
  }

  // Command palette: Ctrl+K, type, Enter.
  try {
    await p.goto(BASE + '/', { waitUntil: 'networkidle' });
    await p.keyboard.press('Control+k');
    await p.getByRole('combobox', { name: 'Search tools' }).fill('organ');
    await p.keyboard.press('Enter');
    await p.waitForURL('**/pdf/organize');
    console.log('OK   palette: Ctrl+K → "organ" → /pdf/organize');
  } catch (e) {
    process.exitCode = 1;
    console.log(`FAIL palette: ${e.message.split('\n')[0]}`);
  }

  // Mobile menu on a phone-sized screen.
  try {
    const phone = await b.newContext({ viewport: { width: 390, height: 844 } });
    const m = await phone.newPage();
    m.on('pageerror', (e) => problems.push(`[pageerror mobile] ${e.message}`));
    await m.goto(BASE + '/', { waitUntil: 'networkidle' });
    await m.getByRole('button', { name: 'Menu' }).click();
    await m.getByRole('dialog', { name: 'Menu' }).waitFor();
    await m.waitForTimeout(500);
    await m.screenshot({ path: `${OUT}mobile-menu.png` });
    await m.getByRole('dialog', { name: 'Menu' }).getByRole('link', { name: /Crop and rotate/ }).click();
    await m.waitForURL('**/images/crop');
    await m.getByRole('dialog', { name: 'Menu' }).waitFor({ state: 'detached' });
    await phone.close();
    console.log('OK   mobile menu: opens, links work, closes on navigation');
  } catch (e) {
    process.exitCode = 1;
    console.log(`FAIL mobile menu: ${e.message.split('\n')[0]}`);
  }

  console.log('External requests:', requests.length ? requests : 'none');
  if (problems.length || requests.length) process.exitCode = 1;
  console.log('PROBLEMS:\n' + problems.join('\n'));
  await b.close();
})();
