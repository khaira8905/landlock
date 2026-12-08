import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { imagesToPdf, layoutImagePage, mergePdfs, extractPages, loadPdf } from '../src/lib/pdf/build';

const file = (name: string, type: string) => new File([readFileSync(join(__dirname, 'fixtures', name))], name, { type });
const pageCount = async (blob: Blob) => (await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()))).getPageCount();

describe('page layout for images', () => {
  it('matches the image at 96 dpi plus margins', () => {
    const l = layoutImagePage(960, 480, { pageSize: 'image', orientation: 'auto', margin: 10 });
    expect([l.pageWidth, l.pageHeight, l.width, l.height]).toEqual([740, 380, 720, 360]);
  });
  it('turns A4 sideways for wide images and centres them', () => {
    const l = layoutImagePage(2000, 1000, { pageSize: 'a4', orientation: 'auto', margin: 0 });
    expect(l.pageWidth).toBeCloseTo(841.89);
    expect(l.width).toBeCloseTo(841.89);
    expect(l.y).toBeCloseTo((595.28 - 420.945) / 2);
  });
  it('respects a forced orientation', () => {
    const l = layoutImagePage(2000, 1000, { pageSize: 'letter', orientation: 'portrait', margin: 36 });
    expect([l.pageWidth, l.pageHeight]).toEqual([612, 792]);
    expect(l.width).toBeCloseTo(540);
  });
});

describe('PDF building', () => {
  it('puts JPG and PNG images on pages without their metadata', async () => {
    const pdf = await imagesToPdf([file('photo-gps.jpg', 'image/jpeg'), file('graphic-text.png', 'image/png')], { pageSize: 'a4', orientation: 'auto', margin: 18 });
    expect(await pageCount(pdf)).toBe(2);
    const raw = Buffer.from(await pdf.arrayBuffer()).toString('latin1');
    expect(raw).not.toContain('SampleCam');
    expect(raw).not.toContain('Sample Author');
    expect(raw).not.toContain('pdf-lib');
  });

  it('merges PDFs in the given order', async () => {
    const merged = await mergePdfs([file('two-pages.pdf', 'application/pdf'), file('five-pages.pdf', 'application/pdf')]);
    const doc = await PDFDocument.load(new Uint8Array(await merged.arrayBuffer()));
    expect(doc.getPageCount()).toBe(7);
    // The first two pages come from the landscape document.
    expect(doc.getPage(0).getWidth()).toBeGreaterThan(doc.getPage(0).getHeight());
    expect(doc.getPage(2).getWidth()).toBeLessThan(doc.getPage(2).getHeight());
  });

  it('extracts chosen pages', async () => {
    const src = await loadPdf(file('five-pages.pdf', 'application/pdf'));
    expect(await pageCount(await extractPages(src, [5, 1]))).toBe(2);
  });

  it('explains when a file is not a PDF', async () => {
    await expect(loadPdf(file('notes.docx', 'application/pdf'))).rejects.toThrow(/couldn't be read as a PDF/);
  });
});

describe('organising pages', () => {
  it('reorders, rotates and drops pages', async () => {
    const { organizePdf } = await import('../src/lib/pdf/build');
    const src = await PDFDocument.create();
    src.addPage([100, 200]);
    src.addPage([300, 400]);
    src.addPage([500, 600]);
    const { degrees } = await import('pdf-lib');
    src.getPage(2).setRotation(degrees(90));
    const loaded = await PDFDocument.load(await src.save());
    const blob = await organizePdf(loaded, [
      { page: 3, rotate: 270 },
      { page: 1, rotate: 90 },
    ]);
    const out = await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()), { updateMetadata: false });
    expect(out.getPageCount()).toBe(2);
    expect(out.getPage(0).getSize()).toEqual({ width: 500, height: 600 });
    expect(out.getPage(0).getRotation().angle).toBe(0);
    expect(out.getPage(1).getSize()).toEqual({ width: 100, height: 200 });
    expect(out.getPage(1).getRotation().angle).toBe(90);
    expect(out.getProducer()).toBe('Landlock');
  });

  it('refuses to make an empty PDF', async () => {
    const { organizePdf } = await import('../src/lib/pdf/build');
    const src = await PDFDocument.create();
    src.addPage();
    await expect(organizePdf(src, [])).rejects.toThrow('Keep at least one page');
  });
});
