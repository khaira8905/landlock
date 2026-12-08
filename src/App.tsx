import { Suspense, lazy, useEffect, useRef, type ComponentType, type LazyExoticComponent } from 'react';
import { Header } from './components/Header';
import { Link } from './components/Link';
import { BrandMark } from './components/Icons';
import { setRoutePreloader, usePath } from './state/router';
import { TOOLS, toolByPath, type ToolDef } from './tools/registry';
import Home from './pages/Home';

type ToolModule = { default: ComponentType<{ tool: ToolDef }> };

const imageBatch = () => import('./tools/images/ImageBatchTool');

/** Each tool's code loads only when its page is opened (or about to be). */
const LOADERS: Record<string, () => Promise<ToolModule>> = {
  convert: imageBatch,
  compress: imageBatch,
  resize: imageBatch,
  crop: () => import('./tools/images/CropTool'),
  metadata: () => import('./tools/images/MetadataTool'),
  'images-to-pdf': () => import('./tools/pdf/ImagesToPdfTool'),
  merge: () => import('./tools/pdf/MergeTool'),
  split: () => import('./tools/pdf/SplitTool'),
  organize: () => import('./tools/pdf/OrganizeTool'),
  'pdf-to-images': () => import('./tools/pdf/PdfToImagesTool'),
  word: () => import('./tools/word/WordTool'),
};

const COMPONENTS = new Map<() => Promise<ToolModule>, LazyExoticComponent<ComponentType<{ tool: ToolDef }>>>();
function componentFor(id: string) {
  const loader = LOADERS[id];
  if (!COMPONENTS.has(loader)) COMPONENTS.set(loader, lazy(loader));
  return COMPONENTS.get(loader)!;
}

setRoutePreloader(async (path) => {
  const tool = toolByPath(path);
  if (tool) await LOADERS[tool.id]();
});

// Every tool must have a page.
for (const t of TOOLS) if (!LOADERS[t.id]) throw new Error(`No page for tool ${t.id}`);

function NotFound() {
  return (
    <div className="page not-found">
      <p className="not-found-code num">404</p>
      <h1>Off the map.</h1>
      <p>This address doesn't lead anywhere. It may be mistyped, or the page has moved.</p>
      <Link href="/" className="btn btn-primary">
        See all tools
      </Link>
    </div>
  );
}

function Loading() {
  return (
    <div className="page route-loading" role="status">
      <span className="spinner" aria-hidden="true" />
      <span className="visually-hidden">Loading</span>
    </div>
  );
}

export default function App() {
  const path = usePath();
  const tool = toolByPath(path);
  const isHome = path === '/' || path === '';
  const mainRef = useRef<HTMLElement>(null);
  const firstRender = useRef(true);

  useEffect(() => {
    document.title = tool ? `${tool.title} · Landlock` : isHome ? 'Landlock: convert files without uploading them' : 'Page not found · Landlock';
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    // Move keyboard and screen reader focus to the new page.
    mainRef.current?.focus({ preventScroll: true });
  }, [path, tool, isHome]);

  let content;
  if (isHome) content = <Home />;
  else if (tool) {
    const Tool = componentFor(tool.id);
    // Keyed by tool so switching between tools that share a component starts fresh.
    content = <Tool key={tool.id} tool={tool} />;
  } else content = <NotFound />;

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Header />
      <main id="main" ref={mainRef} tabIndex={-1}>
        <Suspense fallback={<Loading />}>{content}</Suspense>
      </main>
      <footer className="site-footer">
        <div className="page">
          <div className="footer-brand">
            <BrandMark />
            <p>
              <strong>Landlock</strong> runs in your browser. Your files stay on your device.
            </p>
          </div>
          <p>
            Built with <a href="https://pdf-lib.js.org/">pdf-lib</a>, <a href="https://mozilla.github.io/pdf.js/">PDF.js</a>, <a href="https://github.com/mwilliamson/mammoth.js">mammoth.js</a> and{' '}
            <a href="https://github.com/strukturag/libheif">libheif</a>.
          </p>
        </div>
      </footer>
    </>
  );
}
