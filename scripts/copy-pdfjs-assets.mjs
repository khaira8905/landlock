// Copies the PDF.js files that are loaded at runtime (character maps, standard
// fonts, colour profiles and WebAssembly decoders) into public/pdfjs, so they
// are served from this site and cached for offline use.
import { cpSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', 'pdfjs-dist');
const dest = join(root, 'public', 'pdfjs');

if (!existsSync(src)) {
  console.error('pdfjs-dist is not installed; run npm install first.');
  process.exit(1);
}

rmSync(dest, { recursive: true, force: true });
mkdirSync(dest, { recursive: true });
for (const dir of ['cmaps', 'standard_fonts', 'iccs']) {
  cpSync(join(src, dir), join(dest, dir), { recursive: true });
}
// Image decoders only. The QuickJS files run scripts embedded in PDFs, which
// this site never does.
cpSync(join(src, 'wasm'), join(dest, 'wasm'), {
  recursive: true,
  filter: (path) => !/quickjs/i.test(path),
});
console.log('Copied PDF.js assets to public/pdfjs');
