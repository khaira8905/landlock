/** Hand-drawn line icons (24px grid, 1.6 stroke) so the set looks like one family. */
import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement>;

function Svg(props: P) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...props} />;
}

export const Sun = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4" />
  </Svg>
);

export const Moon = (p: P) => (
  <Svg {...p}>
    <path d="M19.5 14.6A7.8 7.8 0 0 1 9.4 4.5a7.8 7.8 0 1 0 10.1 10.1Z" />
  </Svg>
);

export const Chevron = (p: P) => (
  <Svg {...p}>
    <path d="m6 9 6 6 6-6" />
  </Svg>
);

export const Download = (p: P) => (
  <Svg {...p}>
    <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" />
  </Svg>
);

export const Close = (p: P) => (
  <Svg {...p}>
    <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
  </Svg>
);

export const Check = (p: P) => (
  <Svg {...p}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Svg>
);

export const Alert = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7.5v5.5M12 16.3v.2" />
  </Svg>
);

export const Info = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5.5M12 7.7v.2" />
  </Svg>
);

export const Grip = (p: P) => (
  <Svg {...p} strokeWidth={2.2}>
    <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" />
  </Svg>
);

export const Restart = (p: P) => (
  <Svg {...p}>
    <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9" />
    <path d="M4.5 4.5V9H9" />
  </Svg>
);

export const Copy = (p: P) => (
  <Svg {...p}>
    <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
    <path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
  </Svg>
);

/** Two sheets with a fold, used for "drop files". */
export const Sheets = (p: P) => (
  <Svg {...p} strokeWidth={1.4}>
    <path d="M8.5 6.5V4.8c0-.7.6-1.3 1.3-1.3h6.4l4.3 4.3v9.4c0 .7-.6 1.3-1.3 1.3h-1.7" />
    <path d="M16.2 3.5v3.1c0 .7.6 1.2 1.2 1.2h3.1" />
    <rect x="3.5" y="6.5" width="11" height="14" rx="1.3" />
    <path d="M9 11v6M6.5 13.5 9 11l2.5 2.5" />
  </Svg>
);

export const ImageIcon = (p: P) => (
  <Svg {...p}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
    <path d="m3.5 16 5-5 4 4 2.5-2.5 5.5 5.5" />
    <circle cx="15.5" cy="9" r="1.5" />
  </Svg>
);

export const Shrink = (p: P) => (
  <Svg {...p}>
    <path d="M4 9.5h5.5V4M20 14.5h-5.5V20M9.5 9.5 4 4M14.5 14.5 20 20" />
  </Svg>
);

export const Resize = (p: P) => (
  <Svg {...p}>
    <rect x="3.5" y="9.5" width="11" height="11" rx="1.5" />
    <path d="M10 3.5h10.5V14M14.5 9.5l6-6" />
  </Svg>
);

export const Scrub = (p: P) => (
  <Svg {...p}>
    <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 1 1 13 0c0 5.4-6.5 11-6.5 11Z" />
    <path d="M4 4l16 16" />
  </Svg>
);

export const FilePdf = (p: P) => (
  <Svg {...p}>
    <path d="M6.5 3.5h7.5l4.5 4.5v11.2c0 .7-.6 1.3-1.3 1.3H6.5c-.7 0-1.3-.6-1.3-1.3V4.8c0-.7.6-1.3 1.3-1.3Z" />
    <path d="M14 3.5V8h4.5" />
    <path d="M8.5 13h7M8.5 16.5h4.5" />
  </Svg>
);

export const Stack = (p: P) => (
  <Svg {...p}>
    <path d="M12 3.5 3.5 8 12 12.5 20.5 8 12 3.5Z" />
    <path d="m3.5 12 8.5 4.5 8.5-4.5M3.5 16l8.5 4.5 8.5-4.5" />
  </Svg>
);

export const Split = (p: P) => (
  <Svg {...p}>
    <rect x="3.5" y="4.5" width="7" height="15" rx="1.3" />
    <rect x="13.5" y="4.5" width="7" height="15" rx="1.3" />
  </Svg>
);

export const Pages = (p: P) => (
  <Svg {...p}>
    <rect x="3.5" y="3.5" width="11" height="14" rx="1.3" />
    <path d="M17.5 7v11.2c0 .7-.6 1.3-1.3 1.3H7" />
    <path d="m6 14 3-3 2.5 2.5" />
  </Svg>
);

export const ImagesToPdf = (p: P) => (
  <Svg {...p}>
    <rect x="3.5" y="5.5" width="10" height="9" rx="1.5" />
    <path d="m3.5 12.5 3-3 3 3" />
    <path d="M13 18.5h5.2c.7 0 1.3-.6 1.3-1.3V8.5l-3-3h-1" />
  </Svg>
);

export const Doc = (p: P) => (
  <Svg {...p}>
    <path d="M6.5 3.5h7.5l4.5 4.5v11.2c0 .7-.6 1.3-1.3 1.3H6.5c-.7 0-1.3-.6-1.3-1.3V4.8c0-.7.6-1.3 1.3-1.3Z" />
    <path d="M14 3.5V8h4.5M8.5 12.5h7M8.5 15.5h7M8.5 18h4" />
  </Svg>
);

/** The logo: an island of contour rings with a keyhole at its summit. */
export function BrandMark(p: P) {
  return (
    <svg viewBox="0 0 32 32" className="brand-mark" aria-hidden="true" focusable="false" {...p}>
      <path className="ring" d="M16 3.6c6.4 0 12.2 4.4 12.2 11.3 0 7.6-5.8 13.6-12.9 13.6C7.9 28.5 3.8 23.3 3.8 16.6 3.8 9.2 9.4 3.6 16 3.6Z" />
      <path className="ring" d="M16.5 8.4c4.2 0 7.4 3 7.4 7.2 0 4.7-3.5 8.4-7.9 8.4-4.3 0-7.2-3.2-7.2-7.3 0-4.6 3.4-8.3 7.7-8.3Z" />
      <path className="peak" d="M16.4 12.3a2.5 2.5 0 0 1 1.2 4.7l.7 3.3h-3.8l.7-3.3a2.5 2.5 0 0 1 1.2-4.7Z" />
    </svg>
  );
}

export const Search = (p: P) => (
  <Svg {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m20 20-4.2-4.2" />
  </Svg>
);

export const Menu = (p: P) => (
  <Svg {...p}>
    <path d="M4 7h16M4 12h16M4 17h10" />
  </Svg>
);

export const Crop = (p: P) => (
  <Svg {...p}>
    <path d="M6.5 2.8v13.7a1 1 0 0 0 1 1h13.7" />
    <path d="M2.8 6.5h13.7a1 1 0 0 1 1 1v13.7" />
  </Svg>
);

export const RotateLeft = (p: P) => (
  <Svg {...p}>
    <path d="M4.5 9.5A8 8 0 1 1 6 16.2" />
    <path d="M4.2 4.8v4.9h4.9" />
  </Svg>
);

export const RotateRight = (p: P) => (
  <Svg {...p}>
    <path d="M19.5 9.5A8 8 0 1 0 18 16.2" />
    <path d="M19.8 4.8v4.9h-4.9" />
  </Svg>
);

export const FlipH = (p: P) => (
  <Svg {...p}>
    <path d="M12 3v18" strokeDasharray="2 2.4" />
    <path d="M9 6.5 3.5 17.5H9ZM15 6.5l5.5 11H15Z" />
  </Svg>
);

export const FlipV = (p: P) => (
  <Svg {...p}>
    <path d="M3 12h18" strokeDasharray="2 2.4" />
    <path d="M6.5 9 17.5 3.5V9ZM6.5 15l11 5.5V15Z" />
  </Svg>
);

export const Trash = (p: P) => (
  <Svg {...p}>
    <path d="M4.5 6.5h15M9.5 6.5V4.3h5v2.2M6.5 6.5l.9 13.2h9.2l.9-13.2" />
  </Svg>
);

export const Undo = (p: P) => (
  <Svg {...p}>
    <path d="M8.5 5 4 9.5 8.5 14" />
    <path d="M4.5 9.5h9.8a5.2 5.2 0 0 1 0 10.4H9" />
  </Svg>
);

export const Compare = (p: P) => (
  <Svg {...p}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
    <path d="M12 2.5v19" />
    <path d="m8.5 10-2 2 2 2M15.5 10l2 2-2 2" />
  </Svg>
);

export const Organize = (p: P) => (
  <Svg {...p}>
    <rect x="3.5" y="3.5" width="7" height="8.5" rx="1" />
    <rect x="13.5" y="3.5" width="7" height="8.5" rx="1" />
    <rect x="3.5" y="15" width="7" height="5.5" rx="1" />
    <path d="M14 17.8h6M17 14.8v6" />
  </Svg>
);

export const Lock = (p: P) => (
  <Svg {...p}>
    <rect x="4.5" y="10.5" width="15" height="10" rx="2" />
    <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
  </Svg>
);

export const Wifi = (p: P) => (
  <Svg {...p}>
    <path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.3a9.5 9.5 0 0 1 13 0M8.6 15.5a5 5 0 0 1 6.8 0" />
    <circle cx="12" cy="18.8" r="0.9" fill="currentColor" />
  </Svg>
);

export const Network = (p: P) => (
  <Svg {...p}>
    <path d="M3.5 18.5h4l2.5-9 4 12 2.5-8h4" />
  </Svg>
);

export const Shield = (p: P) => (
  <Svg {...p}>
    <path d="M12 3 4.5 6v5.6c0 4.6 3.2 8.2 7.5 9.4 4.3-1.2 7.5-4.8 7.5-9.4V6Z" />
    <path d="m8.8 12.2 2.3 2.3 4.2-4.4" />
  </Svg>
);
