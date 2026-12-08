# Landlock

File tools that run entirely in the browser. Images, PDFs and Word documents are processed on the user's device; nothing is uploaded, and after the first visit the site works offline.

## Tools

| Group  | Tool                 | Notes                                                                                               |
| ------ | -------------------- | --------------------------------------------------------------------------------------------------- |
| Images | Convert              | JPG, PNG, WebP, HEIC, GIF, AVIF, BMP, SVG in; JPG, PNG, WebP out                                    |
|        | Compress             | By quality, or under a size limit (e.g. 100 KB)                                                     |
|        | Resize               | Exact size (cover / contain / stretch), width, percent, or fit in a box                             |
|        | Crop and rotate      | Free, 1:1, 4:5, 16:9 or passport (35 × 45 mm, optional exact 413 × 531 px); quarter turns and flips |
|        | Remove metadata      | Shows what's there first. JPG, PNG and WebP are cleaned without re-encoding                         |
| PDF    | Images to PDF        | A4, Letter or image size; drag to reorder                                                           |
|        | Merge                | Drag to reorder                                                                                     |
|        | Split                | Pick pages, ranges, or every page                                                                   |
|        | Organize             | Reorder, turn and remove pages within one PDF                                                       |
|        | PDF to images        | PNG or JPG at 72, 150 or 300 dpi                                                                    |
| Word   | Word to HTML or text | `.docx` only; layout is not kept                                                                    |

Convert, Compress and Resize offer an optional **Compare** button on each finished image: a before/after slider with a zoom to actual pixels. It only opens when asked.

Ctrl+K (⌘K on a Mac) or `/` opens a search to jump to any tool. On narrow screens the tools are in a menu.

## Design

The look and feel follow [`docs/design-prompt.md`](docs/design-prompt.md): a lit relief map, with the day/night switch moving the light across the terrain. The hero map is drawn with WebGL2 (one full-screen shader, no 3D library), falling back to contour lines on a 2D canvas. With `prefers-reduced-motion` the map is still and nothing animates.

## Development

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (Vitest)
npm run build      # type-check and build to dist/
npm run preview    # serve dist/ at http://localhost:4173
npm run e2e        # browser test of every tool, search and the mobile menu; needs `npm run preview` running and Playwright installed
```

`npm run dev` and `npm run build` first copy PDF.js fonts, cmaps and WebAssembly files into `public/pdfjs/` (ignored by git).

Test fixtures in `tests/fixtures/` are synthetic and can be regenerated with `python3 scripts/make-fixtures.py` (needs Pillow, pillow-heif and python-docx).

## How files stay on the device

- There is no backend. The build is static files.
- The production page carries a Content Security Policy with `connect-src 'self' blob: data:`, so the page can't send data to any other origin. The same policy is sent as a header by `vercel.json`, plus `frame-ancestors 'none'`; a unit test keeps the two in sync.
- Heavy work runs in Web Workers (image encoding, PDF.js). HEIC decoding uses the CSP-safe build of `heic-to`.
- The service worker precaches every asset, including the lazily loaded HEIC, PDF and Word libraries, so every tool works offline.

## Deploying to Vercel

Import the repository in Vercel. `vercel.json` sets the build command, output directory, SPA rewrites, security headers and caching. No environment variables are needed.

## Stack

Vite, React, TypeScript, Motion; pdf-lib, PDF.js, mammoth.js, heic-to (libheif), exifr, fflate, DOMPurify; vite-plugin-pwa.
