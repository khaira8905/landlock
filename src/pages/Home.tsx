import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { DropZone } from '../components/DropZone';
import { Link } from '../components/Link';
import { Reveal } from '../components/motion';
import { METRES_PER_PX, Terrain, type Readout } from '../components/Terrain';
import { KIND_LABEL, sniffFile, type FileKind } from '../lib/files';
import { seedFrom, TerrainField } from '../lib/terrain/field';
import { handOffFiles, onDrop } from '../state/handoff';
import { navigate } from '../state/router';
import { GROUPS, TOOLS, toolsFor, type ToolDef } from '../tools/registry';
import { plural } from '../tools/shared';

const EASE = [0.16, 1, 0.3, 1] as const;

interface Dropped {
  files: File[];
  kinds: FileKind[];
}

function describeKinds(kinds: FileKind[]): string {
  const counts = new Map<string, number>();
  for (const k of kinds) counts.set(KIND_LABEL[k], (counts.get(KIND_LABEL[k]) ?? 0) + 1);
  return [...counts].map(([label, n]) => `${n} ${label}`).join(', ');
}

function Handoff({ dropped, onClear }: { dropped: Dropped; onClear: () => void }) {
  const tools = toolsFor(dropped.kinds);
  const go = (tool: ToolDef) => {
    const files = dropped.files.filter((_, i) => tool.accepts.includes(dropped.kinds[i]));
    handOffFiles(tool.multiple ? files : files.slice(0, 1));
    void navigate(tool.path);
  };
  const name = dropped.files.length === 1 ? dropped.files[0].name : plural(dropped.files.length, 'file');
  return (
    <motion.div className="handoff" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.32, ease: EASE }}>
      <p className="handoff-files">
        <strong>{name}</strong> ({describeKinds(dropped.kinds)}). {tools.length ? 'What would you like to do?' : 'None of the tools can open this. Try an image, a PDF or a .docx file.'}
      </p>
      {tools.length > 0 && (
        <div className="handoff-actions">
          {tools.map((t, i) => (
            <motion.button
              key={t.id}
              type="button"
              className="btn btn-secondary btn-small"
              onClick={() => go(t)}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.04 * i, duration: 0.3, ease: EASE }}
            >
              <t.icon /> {t.title}
            </motion.button>
          ))}
        </div>
      )}
      <button type="button" className="btn btn-quiet btn-small handoff-clear" onClick={onClear}>
        Clear
      </button>
    </motion.div>
  );
}

const fmt = new Intl.NumberFormat('en-GB');
const signed = (n: number, pos: string, neg: string) => `${fmt.format(Math.abs(n))} m ${n >= 0 ? pos : neg}`;

/** The strip along the bottom of the hero map: readout, scale, north arrow and legend. */
function MapCollar({ readout }: { readout: Readout | null }) {
  const scalePx = 96;
  return (
    <div className="map-collar" aria-hidden="true">
      <div className="collar-readout num">
        {readout ? (
          <>
            <span>{signed(readout.east, 'E', 'W')}</span>
            <span>{signed(readout.north, 'N', 'S')}</span>
            <span className="collar-elev">{fmt.format(readout.elevation)} m</span>
          </>
        ) : (
          <span className="collar-hint">Point at the map for coordinates</span>
        )}
      </div>
      <div className="collar-scale num">
        <span className="scale-bar" style={{ width: scalePx }}>
          <i />
          <i />
        </span>
        <span>{scalePx * METRES_PER_PX} m</span>
      </div>
      <div className="collar-legend num">
        <span className="legend-ramp">
          <i />
          <i />
          <i />
          <i />
          <i />
        </span>
        <span className="legend-ends">
          <span>0</span>
          <span>1,400 m</span>
        </span>
      </div>
      <svg className="north-arrow" viewBox="0 0 24 36" width="18" height="28">
        <path d="M12 2 L19 26 L12 21 L5 26 Z" />
        <text x="12" y="35" textAnchor="middle">
          N
        </text>
      </svg>
    </div>
  );
}

interface Pin {
  id: number;
  x: number;
  y: number;
}

let pinId = 0;

/** Survey pins planted where files were dropped on the hero. */
function usePins(host: React.RefObject<HTMLElement | null>) {
  const [pins, setPins] = useState<Pin[]>([]);
  useEffect(
    () =>
      onDrop((p) => {
        const el = host.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        if (p.x < r.left || p.x > r.right || p.y < r.top || p.y > r.bottom) return;
        setPins((prev) => [...prev.slice(-2), { id: pinId++, x: p.x - r.left, y: p.y - r.top }]);
      }),
    [host],
  );
  return pins;
}

/** A still contour map for one tool tile, drawn once it scrolls into view. */
function TileMap({ seed }: { seed: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const field = new TerrainField(seed);
    let shown = false;
    const draw = () => {
      if (!shown) return;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const css = getComputedStyle(canvas);
      field.resize(w, h);
      field.draw(ctx, seed % 7, [], { line: css.getPropertyValue('--contour').trim(), index: css.getPropertyValue('--contour-index').trim() }, dpr);
    };
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !shown) {
          shown = true;
          draw();
          io.disconnect();
        }
      },
      { rootMargin: '200px' },
    );
    io.observe(canvas);
    const ro = new ResizeObserver(() => draw());
    ro.observe(canvas);
    // Colours change with the theme; redraw once the crossfade has started.
    const onTheme = () => requestAnimationFrame(draw);
    window.addEventListener('landlock:theme', onTheme);
    return () => {
      io.disconnect();
      ro.disconnect();
      window.removeEventListener('landlock:theme', onTheme);
    };
  }, [seed]);
  return <canvas ref={ref} className="tile-map" aria-hidden="true" />;
}

export default function Home() {
  const [dropped, setDropped] = useState<Dropped | null>(null);
  const [readout, setReadout] = useState<Readout | null>(null);
  const heroRef = useRef<HTMLElement>(null);
  const pins = usePins(heroRef);

  async function take(files: File[]) {
    const kinds = await Promise.all(files.map((f) => sniffFile(f)));
    setDropped({ files, kinds });
  }

  return (
    <>
      <section className="hero" ref={heroRef}>
        <div className="hero-terrain">
          <Terrain live seed={11} tilt={1} flattenOnScroll onReadout={setReadout} />
        </div>
        <div className="hero-pins" aria-hidden="true">
          <AnimatePresence>
            {pins.map((p, i) => (
              <motion.span
                key={p.id}
                className="pin"
                style={{ left: p.x, top: p.y }}
                initial={{ y: -36, opacity: 0, scale: 0.6 }}
                animate={{ y: 0, opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.6 }}
                transition={{ type: 'spring', stiffness: 520, damping: 22 }}
              >
                <span className="pin-head num">{i + 1}</span>
              </motion.span>
            ))}
          </AnimatePresence>
        </div>
        <div className="page hero-grid">
          <div className="hero-text">
            <motion.h1 initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, ease: EASE }}>
              Your files stay on <em>your</em> ground.
            </motion.h1>
            <motion.p className="lead" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, delay: 0.1, ease: EASE }}>
              Convert, compress, crop and combine images, PDFs and Word documents in your browser. Nothing is uploaded, so the tools keep working with Wi-Fi turned off.
            </motion.p>
            <motion.div className="hero-links" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, delay: 0.2, ease: EASE }}>
              <Link href="/#tools" className="btn btn-secondary">
                See all {TOOLS.length} tools
              </Link>
              <Link href="/#proof" className="btn btn-quiet">
                How to check
              </Link>
            </motion.div>
          </div>
          <motion.div className="hero-drop" initial={{ opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, delay: 0.25, ease: EASE }}>
            <DropZone onFiles={take} title="Drop files to start" hint="Images, PDFs or .docx. You'll pick what to do next." pasteImages>
              <AnimatePresence>{dropped && <Handoff key="handoff" dropped={dropped} onClear={() => setDropped(null)} />}</AnimatePresence>
            </DropZone>
          </motion.div>
        </div>
        <MapCollar readout={readout} />
      </section>

      <section className="section" id="tools" aria-labelledby="tools-title">
        <div className="page">
          <Reveal className="section-head">
            <span className="grid-ref num" aria-hidden="true">
              A
            </span>
            <div>
              <h2 id="tools-title">Tools</h2>
              <p className="section-intro">
                {TOOLS.length} tools for everyday jobs: fitting a photo under an upload limit, cropping a passport photo, joining scans into one PDF, getting the text out of a document.
              </p>
            </div>
          </Reveal>
          {GROUPS.map((g, gi) => (
            <div className="tile-group" key={g.id} id={g.id}>
              <Reveal className="tile-group-head">
                <h3>{g.title}</h3>
                <small>{g.note}</small>
              </Reveal>
              <ul className="tiles">
                {TOOLS.filter((t) => t.group === g.id).map((t, i) => (
                  <Reveal as="li" key={t.id} delay={Math.min(i, 6) * 0.04}>
                    <Link href={t.path} className="tile">
                      <span className="tile-sheet">
                        <TileMap seed={seedFrom(t.path)} />
                        <span className="tile-ref num" aria-hidden="true">
                          {String.fromCharCode(65 + gi)}
                          {i + 1}
                        </span>
                        <span className="tile-icon" aria-hidden="true" style={{ viewTransitionName: `icon-${t.id}` }}>
                          <t.icon />
                        </span>
                      </span>
                      <span className="tile-body">
                        <span className="tile-name" style={{ viewTransitionName: `title-${t.id}` }}>
                          {t.title}
                        </span>
                        <span className="tile-summary">{t.summary}</span>
                        <span className="tile-formats">{t.formats}</span>
                      </span>
                    </Link>
                  </Reveal>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="section section-proof" id="proof" aria-labelledby="proof-title">
        <div className="page proof">
          <Reveal className="section-head">
            <span className="grid-ref num" aria-hidden="true">
              B
            </span>
            <div>
              <h2 id="proof-title">Check it for yourself</h2>
              <p className="section-intro">You don't have to take our word for it.</p>
            </div>
          </Reveal>
          <ol className="proof-list">
            {[
              ['Turn off Wi-Fi', 'After your first visit the site is saved in your browser. Disconnect, reload, and every tool still works.'],
              ['Watch the network', "Open your browser's developer tools, go to the Network tab, and run any tool. No request carries your file."],
              ['Read the security policy', "The page's content security policy only allows connections back to this site, which serves static files and has nowhere to receive uploads."],
            ].map(([title, body], i) => (
              <Reveal as="li" key={title} delay={i * 0.06}>
                <span className="proof-num num" aria-hidden="true">
                  {i + 1}
                </span>
                <h3>{title}</h3>
                <p>{body}</p>
              </Reveal>
            ))}
          </ol>
        </div>
      </section>
    </>
  );
}
