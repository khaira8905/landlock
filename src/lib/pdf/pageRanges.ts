/** Parsing and formatting of page selections like "1-3, 5, 8-". Pages are 1-based. */

export interface PageRange {
  start: number;
  end: number;
}

export type RangeParse = { ok: true; ranges: PageRange[] } | { ok: false; error: string };

export function parsePageRanges(input: string, pageCount: number): RangeParse {
  const text = input
    .replace(/[–—]/g, '-') // en and em dashes
    .replace(/\s*-\s*/g, '-') // "1 - 3" → "1-3"
    .trim();
  if (!text) return { ok: false, error: 'Enter the pages you want, like 1-3, 5.' };

  const ranges: PageRange[] = [];
  for (const item of text.split(/[,;\s]+/).filter(Boolean)) {
    let start: number;
    let end: number;
    const m = /^(\d*)-(\d*)$/.exec(item);
    if (/^\d+$/.test(item)) {
      start = end = Number(item);
    } else if (m && (m[1] || m[2])) {
      start = m[1] ? Number(m[1]) : 1;
      end = m[2] ? Number(m[2]) : pageCount;
    } else {
      return { ok: false, error: `“${item}” isn't a page number or range.` };
    }
    if (start < 1 || end < 1) return { ok: false, error: 'Page numbers start at 1.' };
    if (start > pageCount || end > pageCount) {
      return { ok: false, error: `“${item}” goes past the last page. This PDF has ${pageCount} ${pageCount === 1 ? 'page' : 'pages'}.` };
    }
    if (start > end) return { ok: false, error: `“${item}” runs backwards. Write it as ${end}-${start}.` };
    ranges.push({ start, end });
  }
  return { ok: true, ranges };
}

/** Expands ranges into page numbers, in the order written. */
export function rangesToPages(ranges: PageRange[]): number[] {
  const pages: number[] = [];
  for (const r of ranges) for (let p = r.start; p <= r.end; p++) pages.push(p);
  return pages;
}

/** [1,2,3,5,7,8] → "1-3, 5, 7-8" */
export function formatPages(pages: number[]): string {
  const sorted = [...new Set(pages)].sort((a, b) => a - b);
  const parts: string[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    parts.push(i === j ? `${sorted[i]}` : `${sorted[i]}-${sorted[j]}`);
    i = j + 1;
  }
  return parts.join(', ');
}

export function describeRange(r: PageRange): string {
  return r.start === r.end ? `page ${r.start}` : `pages ${r.start}–${r.end}`;
}
