/** Every tool on the site: names, copy, accepted files and where its page lives. */
import type { ComponentType } from 'react';
import type { FileKind } from '../lib/files';
import * as Icon from '../components/Icons';

export type GroupId = 'images' | 'pdf' | 'word';

export interface ToolDef {
  id: string;
  group: GroupId;
  path: string;
  title: string;
  /** One line for menus and the index. */
  summary: string;
  /** Longer intro on the tool page. */
  intro: string;
  formats: string;
  icon: ComponentType;
  /** Extra words the command palette matches on. */
  keywords?: string;
  accepts: FileKind[];
  multiple: boolean;
}

export const GROUPS: { id: GroupId; title: string; note: string }[] = [
  { id: 'images', title: 'Images', note: 'JPG, PNG, WebP, HEIC and more' },
  { id: 'pdf', title: 'PDF', note: 'Build, combine and take apart' },
  { id: 'word', title: 'Word', note: '.docx documents' },
];

const IMAGE_IN: FileKind[] = ['jpeg', 'png', 'webp', 'gif', 'bmp', 'avif', 'heic', 'svg', 'tiff'];

export const TOOLS: ToolDef[] = [
  {
    id: 'convert',
    group: 'images',
    path: '/images/convert',
    title: 'Convert images',
    summary: 'Change images to JPG, PNG or WebP.',
    intro: 'Change the file type of one image or a whole batch. HEIC photos from iPhones work too.',
    formats: 'JPG, PNG, WebP, HEIC, GIF, AVIF, BMP, SVG in; JPG, PNG, WebP out',
    icon: Icon.ImageIcon,
    accepts: IMAGE_IN,
    multiple: true,
  },
  {
    id: 'compress',
    group: 'images',
    path: '/images/compress',
    title: 'Compress images',
    summary: 'Make images smaller, or fit them under a size like 100 KB.',
    intro: 'Lower the file size by quality, or set a limit and get the best image that fits under it.',
    formats: 'Any image in; JPG, PNG, WebP out',
    icon: Icon.Shrink,
    accepts: IMAGE_IN,
    multiple: true,
  },
  {
    id: 'resize',
    group: 'images',
    path: '/images/resize',
    title: 'Resize images',
    summary: 'Set exact pixel sizes, scale by percent, or fit inside a box.',
    intro: 'Set an exact size in pixels, keep proportions by width, or scale everything by a percentage.',
    formats: 'Any image in; JPG, PNG, WebP out',
    icon: Icon.Resize,
    accepts: IMAGE_IN,
    multiple: true,
  },
  {
    id: 'crop',
    group: 'images',
    path: '/images/crop',
    title: 'Crop and rotate',
    summary: 'Cut an image to a shape like 1:1 or passport size, and turn or flip it.',
    intro: 'Drag the frame to choose what to keep. Pick a shape such as square or passport photo, rotate in quarter turns, or flip.',
    formats: 'Any image in; JPG, PNG, WebP out',
    icon: Icon.Crop,
    keywords: 'cut trim aspect ratio square passport rotate turn flip mirror',
    accepts: IMAGE_IN,
    multiple: false,
  },
  {
    id: 'metadata',
    group: 'images',
    path: '/images/remove-metadata',
    title: 'Remove image metadata',
    summary: 'See and remove location, camera and date details in photos.',
    intro: 'Photos often carry the place they were taken, the camera, and the time. See what is there, then remove it. JPG, PNG and WebP keep their exact image quality.',
    formats: 'JPG, PNG, WebP kept as they are; HEIC and others saved as JPG or PNG',
    icon: Icon.Scrub,
    accepts: IMAGE_IN,
    multiple: true,
  },
  {
    id: 'images-to-pdf',
    group: 'pdf',
    path: '/pdf/from-images',
    title: 'Images to PDF',
    summary: 'Put images into one PDF, in the order you choose.',
    intro: 'Turn scans, photos or screenshots into a single PDF. Drag to set the page order.',
    formats: 'Any image in; PDF out',
    icon: Icon.ImagesToPdf,
    accepts: IMAGE_IN,
    multiple: true,
  },
  {
    id: 'merge',
    group: 'pdf',
    path: '/pdf/merge',
    title: 'Merge PDFs',
    summary: 'Combine several PDFs into one file.',
    intro: 'Combine PDFs into one file. Drag them into the order you want.',
    formats: 'PDFs in; one PDF out',
    icon: Icon.Stack,
    accepts: ['pdf'],
    multiple: true,
  },
  {
    id: 'split',
    group: 'pdf',
    path: '/pdf/split',
    title: 'Split a PDF',
    summary: 'Pull out pages, or break a PDF into smaller files.',
    intro: 'Pick the pages you need, cut the PDF into ranges, or save every page as its own file.',
    formats: 'One PDF in; one or more PDFs out',
    icon: Icon.Split,
    accepts: ['pdf'],
    multiple: false,
  },
  {
    id: 'organize',
    group: 'pdf',
    path: '/pdf/organize',
    title: 'Organize a PDF',
    summary: 'Reorder, rotate and delete pages inside one PDF.',
    intro: 'Drag pages into a new order, turn the ones that are sideways, and remove the ones you don’t need.',
    formats: 'One PDF in; one PDF out',
    icon: Icon.Organize,
    keywords: 'reorder rearrange rotate delete remove pages sort',
    accepts: ['pdf'],
    multiple: false,
  },
  {
    id: 'pdf-to-images',
    group: 'pdf',
    path: '/pdf/to-images',
    title: 'PDF to images',
    summary: 'Save PDF pages as PNG or JPG images.',
    intro: 'Save each page, or just the ones you pick, as an image at screen or print resolution.',
    formats: 'One PDF in; PNG or JPG out',
    icon: Icon.Pages,
    accepts: ['pdf'],
    multiple: false,
  },
  {
    id: 'word',
    group: 'word',
    path: '/word/to-html',
    title: 'Word to HTML or text',
    summary: 'Read a .docx file and save it as a web page or plain text.',
    intro: 'Open a .docx document, check the preview, and save it as a web page or as plain text. Headings, lists, tables and pictures carry over; page layout does not.',
    formats: '.docx in; HTML or plain text out',
    icon: Icon.Doc,
    accepts: ['docx'],
    multiple: false,
  },
];

export function toolByPath(path: string): ToolDef | undefined {
  const clean = path.replace(/\/+$/, '') || '/';
  return TOOLS.find((t) => t.path === clean);
}

export function toolsFor(kinds: FileKind[]): ToolDef[] {
  return TOOLS.filter((t) => kinds.some((k) => t.accepts.includes(k)));
}

/** The accept attribute for a file input. */
export function acceptAttr(tool: ToolDef): string {
  if (tool.accepts.includes('docx')) return '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (tool.accepts.includes('pdf')) return '.pdf,application/pdf';
  return 'image/*,.heic,.heif,.avif';
}
