import type { ReactNode } from 'react';
import { Terrain } from './Terrain';
import { Link } from './Link';
import { GROUPS, type ToolDef } from '../tools/registry';
import { seedFrom } from '../lib/terrain/field';

/** Shared frame for tool pages: heading over a tilted relief map, then the workspace. The icon and title share view-transition names with the home tiles, so they morph between pages. */
export function ToolPage({ tool, children }: { tool: ToolDef; children: ReactNode }) {
  const group = GROUPS.find((g) => g.id === tool.group)!;
  return (
    <>
      <section className="tool-head">
        <div className="tool-head-terrain">
          <Terrain seed={seedFrom(tool.path)} tilt={0.55} strength={0.7} />
        </div>
        <div className="page">
          <nav className="crumbs" aria-label="Breadcrumb">
            <Link href="/">All tools</Link>
            <span aria-hidden="true">/</span>
            <Link href={`/#${group.id}`}>{group.title}</Link>
          </nav>
          <div className="tool-title">
            <span className="tool-head-icon" aria-hidden="true" style={{ viewTransitionName: `icon-${tool.id}` }}>
              <tool.icon />
            </span>
            <h1 style={{ viewTransitionName: `title-${tool.id}` }}>{tool.title}</h1>
          </div>
          <p>{tool.intro}</p>
        </div>
      </section>
      <div className="page">{children}</div>
    </>
  );
}

export function Workspace({ main, settings }: { main: ReactNode; settings: ReactNode }) {
  return (
    <div className="workspace">
      <div className="workspace-main">{main}</div>
      <aside className="panel settings" aria-label="Settings">
        {settings}
      </aside>
    </div>
  );
}
