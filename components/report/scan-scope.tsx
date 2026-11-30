'use client';
// Which scan a report on screen belongs to, so a copied fix can be counted for that scan. Read-only views (shared links) provide nothing, and nothing is counted there.
import * as React from 'react';
const Ctx = React.createContext<string | null>(null);
export const ScanScope = Ctx.Provider;
export const useScanScope = () => React.useContext(Ctx);

// The builder a person fixes in, for a scan that belongs to a project: their choice for the whole project and for single findings is saved on the server (see lib/builders.ts).
// Reports without a project (an anonymous scan, a personal one) have none, and the choice stays on this device.
type Builders = { project: string | null; findings: Record<string, string> };
type BuilderCtx = { projectId: string; builders: Builders; setFinding: (subject: string, tool: string) => Promise<boolean>; setProject: (tool: string) => Promise<boolean> };
const BCtx = React.createContext<BuilderCtx | null>(null);
export const useBuilderScope = () => React.useContext(BCtx);
export function BuilderScope({ projectId, initial, children }: { projectId: string; initial: Builders; children: React.ReactNode }) {
  const [builders, setBuilders] = React.useState<Builders>(initial);
  const put = React.useCallback(async (body: Record<string, unknown>) => { try { const r = await fetch(`/api/projects/${projectId}/builder`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); if (!r.ok) return false; setBuilders(await r.json()); return true; } catch { return false; } }, [projectId]);
  const value = React.useMemo<BuilderCtx>(() => ({ projectId, builders, setFinding: (subject, tool) => put({ scope: 'finding', subject, tool }), setProject: (tool) => put({ scope: 'project', tool }) }), [projectId, builders, put]);
  return <BCtx.Provider value={value}>{children}</BCtx.Provider>;
}
