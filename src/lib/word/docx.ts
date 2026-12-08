/** Word (.docx) to HTML and plain text with mammoth.js, loaded on demand. */

export interface DocxResult {
  /** Sanitised HTML body content. */
  html: string;
  text: string;
  /** Things mammoth couldn't map, such as unknown styles. */
  warnings: string[];
  imageCount: number;
}

export class DocxReadError extends Error {}

export async function convertDocx(file: File): Promise<DocxResult> {
  const [{ default: mammoth }, { default: DOMPurify }] = await Promise.all([import('mammoth'), import('dompurify')]);
  const arrayBuffer = await file.arrayBuffer();
  let htmlResult: { value: string; messages: { type: string; message: string }[] };
  let textResult: { value: string };
  try {
    [htmlResult, textResult] = await Promise.all([mammoth.convertToHtml({ arrayBuffer }), mammoth.extractRawText({ arrayBuffer })]);
  } catch {
    throw new DocxReadError(`“${file.name}” couldn't be read. Make sure it's a .docx file saved by Word, Google Docs or LibreOffice.`);
  }
  const html = DOMPurify.sanitize(htmlResult.value, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['style', 'form', 'input', 'button'],
  });
  const warnings = [...new Set(htmlResult.messages.filter((m) => m.type === 'warning').map((m) => m.message))];
  const imageCount = (html.match(/<img\b/g) ?? []).length;
  return { html, text: textResult.value.replace(/\n{3,}/g, '\n\n').trim() + '\n', warnings, imageCount };
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Wraps converted content in a complete, readable HTML page. */
export function standaloneHtml(title: string, body: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  body { font: 17px/1.6 Georgia, 'Times New Roman', serif; max-width: 42rem; margin: 3rem auto; padding: 0 1.25rem; color: #1a1a1a; }
  h1, h2, h3, h4 { font-family: system-ui, sans-serif; line-height: 1.25; }
  img { max-width: 100%; height: auto; }
  table { border-collapse: collapse; margin: 1rem 0; }
  td, th { border: 1px solid #c8c8c8; padding: .4em .6em; vertical-align: top; }
</style>
</head>
<body>
${body}
</body>
</html>
`;
}
