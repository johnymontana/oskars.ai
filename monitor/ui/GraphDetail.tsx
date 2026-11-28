import type { RefObject } from "react"
import type NVL from "@neo4j-nvl/base"
import { AcceptanceTab } from "./AcceptanceTab.tsx"
import { AmbiguousStoreError, fetchGraph } from "./api.ts"
import { FeatureOverview } from "./FeatureOverview.tsx"
import { GraphWorkspace } from "./GraphWorkspace.tsx"
import { QueryTab } from "./QueryTab.tsx"
import { RefreshNotice } from "./RefreshNotice.tsx"
import { RepairsTab } from "./RepairsTab.tsx"
import { featureHref, type FeatureTab, type Investigation } from "./routes.ts"
import { TimelineTab } from "./TimelineTab.tsx"
import { usePoll } from "./usePoll.ts"

const TABS: { id: FeatureTab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "graph", label: "Graph" },
  { id: "timeline", label: "Timeline" },
  { id: "acceptance", label: "Acceptance" },
  { id: "repairs", label: "Review history" },
  { id: "query", label: "Query" },
]

export function GraphDetail({ slug, tab = "graph", node, context = {}, onNavigate, pollInterval, nvlRef }: {
  slug: string
  tab?: FeatureTab
  node?: string
  context?: Investigation
  onNavigate?: (store: string, node?: string, context?: Investigation) => void
  pollInterval: number
  nvlRef?: RefObject<NVL | null>
}) {
  const { data, error, updatedAt } = usePoll((signal) => fetchGraph(slug, signal), pollInterval, slug)
  if (error instanceof AmbiguousStoreError) return (
    <section>
      <h1>Choose a project for {slug}</h1>
      <ul>{error.matches.map((match) => (
        <li key={match.store_id}><a href={featureHref(match.store_id, tab, node, context)}>{match.project} / {match.slug}</a></li>
      ))}</ul>
    </section>
  )
  if (!data) return error
    ? <><RefreshNotice error={error} updatedAt={updatedAt} /><a href="#/">Return to features</a></>
    : <p className="state state-loading">Loading feature…</p>

  const storeId = data.store_id
  return (
    <section>
      <header className="feature-header">
        <div className="feature-location"><a href="#/">All features</a> / <details><summary>{data.project.split("/").filter(Boolean).at(-1)}</summary><code>{data.project}</code></details></div>
        <h1>{data.slug}</h1>
        <p>{data.destination}</p>
        {tab !== "timeline" && !error && updatedAt && <small>Last refreshed <time dateTime={updatedAt}>{new Date(updatedAt).toLocaleTimeString()}</time></small>}
      </header>
      <RefreshNotice error={error} updatedAt={updatedAt} />
      <nav className="tab-bar" aria-label="feature views">
        {TABS.map((t) => (
          <a key={t.id} href={t.id === tab ? featureHref(storeId, tab, node, context) : featureHref(storeId, t.id)}
            aria-current={tab === t.id ? "page" : undefined}>{t.label}</a>
        ))}
      </nav>
      {tab === "overview" && <FeatureOverview data={data} />}
      {tab === "timeline" && <TimelineTab nodes={data.nodes} storeId={storeId} refreshedAt={updatedAt} />}
      {tab === "acceptance" && <AcceptanceTab nodes={data.nodes} acceptance={data.acceptance} storeId={storeId} criterion={context.criterion} />}
      {tab === "repairs" && <RepairsTab nodes={data.nodes} storeId={storeId} task={node} attempt={context.attempt} />}
      {tab === "query" && <QueryTab key={storeId} storeId={storeId} project={data.project} feature={data.slug} />}
      {tab === "graph" && <GraphWorkspace key={storeId} data={data} node={node} context={context} onNavigate={onNavigate}
        pollInterval={pollInterval} nvlRef={nvlRef} />}
    </section>
  )
}
