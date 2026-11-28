import { useEffect, useMemo, useState } from "react"
import type { Layout } from "@neo4j-nvl/base"
import { fetchKnowledge, fetchKnowledgeGraph } from "./api.ts"
import type { KnowledgeGraph, KnowledgeGraphNode } from "./api.ts"
import { statusColor } from "./colors.ts"
import { CopyTextButton } from "./CopyTextButton.tsx"
import { GraphFrame } from "./GraphFrame.tsx"
import { RefreshNotice } from "./RefreshNotice.tsx"
import { featureHref } from "./routes.ts"
import { usePoll } from "./usePoll.ts"

// Node colors keyed by label, from the status palette (the one color
// language): features are frontier blue, symbols completed green, notes
// in-progress amber, topic hubs blocked gray; edges are dim.
const LABEL_COLORS: Record<string, string> = {
  Feature: statusColor("frontier"),
  Symbol: statusColor("completed"),
  Note: statusColor("in_progress"),
  Topic: statusColor("blocked"),
}

const caption = (node: KnowledgeGraphNode): string => {
  const props = node.properties as { name?: string; topic?: string; feature?: string; text?: string }
  return props.name ?? props.topic ?? props.feature ?? (props.text ?? "").slice(0, 60)
}

export const toNvlKnowledgeGraph = (graph: KnowledgeGraph) => ({
  nodes: graph.nodes.map((n) => ({
    id: n.id,
    caption: caption(n),
    color: LABEL_COLORS[n.labels[0] ?? ""] ?? statusColor("blocked"),
  })),
  rels: graph.rels.map((r) => ({ id: r.id, from: r.from, to: r.to, color: statusColor("blocked") })),
})

const filterFromHash = () => new URLSearchParams(window.location.hash.split("?", 2)[1]).get("q") ?? ""

export function KnowledgeView({ pollInterval }: { pollInterval?: number }) {
  const { data, error, updatedAt } = usePoll(fetchKnowledge, pollInterval)
  const { data: graph, error: graphError, updatedAt: graphUpdatedAt } = usePoll(fetchKnowledgeGraph, pollInterval)
  const [filter, setFilter] = useState(filterFromHash)
  const [layout, setLayout] = useState<Layout>("forceDirected")
  useEffect(() => {
    const restore = () => setFilter(filterFromHash())
    window.addEventListener("hashchange", restore)
    return () => window.removeEventListener("hashchange", restore)
  }, [])

  const updateFilter = (next: string) => {
    setFilter(next)
    const params = new URLSearchParams(window.location.hash.split("?", 2)[1])
    if (next) params.set("q", next)
    else params.delete("q")
    const search = params.toString()
    window.history.replaceState(window.history.state, "", search ? `#/knowledge?${search}` : "#/knowledge")
  }

  const nvlGraph = useMemo(() => (graph ? toNvlKnowledgeGraph(graph) : null), [graph])
  const notesByTopic = useMemo(() => {
    const query = filter.trim().toLowerCase()
    const groups = new Map<string, NonNullable<typeof data>["notes"]>()
    for (const note of data?.notes ?? []) {
      if (query && ![note.topic, note.text, note.by_node, note.project, note.feature].some((f) => f.toLowerCase().includes(query)))
        continue
      const group = groups.get(note.topic) ?? []
      group.push(note)
      groups.set(note.topic, group)
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [data, filter])
  const symbols = useMemo(() => {
    const query = filter.trim().toLowerCase()
    return (data?.symbols ?? []).filter(
      (s) =>
        !query ||
        [s.name, s.file, s.purpose, s.by_node, s.project, s.feature].some((f) => f.toLowerCase().includes(query)),
    )
  }, [data, filter])
  if (!data) return error
    ? <RefreshNotice error={error} updatedAt={updatedAt} />
    : <p className="state state-loading">loading…</p>
  const hasRecords = data.notes.length > 0 || data.symbols.length > 0
  return (
    <section>
      <h1>Knowledge</h1>
      <p className="text-dim">Notes and reusable code symbols recorded by gbuild agents across the projects in view.</p>
      <RefreshNotice error={error} updatedAt={updatedAt} />
      <RefreshNotice error={graphError} updatedAt={graphUpdatedAt} />
      {hasRecords && (
        <p>
          <input
            type="search"
            placeholder="filter notes and symbols…"
            value={filter}
            onChange={(event) => updateFilter(event.target.value)}
            aria-label="filter knowledge"
          />
        </p>
      )}
      {nvlGraph && nvlGraph.nodes.length > 0 && (
        <>
          <p className="text-dim">The graph shows the full workspace. Search filters the lists below.</p>
          <GraphFrame
            nodes={nvlGraph.nodes}
            rels={nvlGraph.rels}
            layout={layout}
            onLayoutChange={setLayout}
            mouseEventCallbacks={{
              onZoomAndPan: true,
              onNodeClick: ({ id }: { id: string }) => {
                const feature = graph?.nodes.find((node) => node.id === id && node.labels.includes("Feature"))
                const storeId = feature?.properties.store_id
                if (typeof storeId === "string") window.location.hash = featureHref(storeId)
              },
            }}
          />
        </>
      )}
      <h2>notes</h2>
      {notesByTopic.length === 0 ? (
        <p className="state state-empty">
          {data.notes.length === 0 ? "No notes have been recorded yet." : "No notes match this filter."}
        </p>
      ) : (
        notesByTopic.map(([topic, notes]) => (
          <section key={topic}>
            <h3>{topic}</h3>
            <ul>
              {notes.map((note) => (
                <li key={`${note.store_id}/${note.by_node}/${note.text}`}>
                  {note.text}{" "}
                  <span className="text-dim">
                    — <a className="mono" href={featureHref(note.store_id, "graph", note.by_node)}>{note.by_node}</a>
                    {" "}({note.project}/{note.feature})
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
      <h2>symbols</h2>
      {symbols.length === 0 ? (
        <p className="state state-empty">
          {data.symbols.length === 0 ? "No symbols have been recorded yet." : "No symbols match this filter."}
        </p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>name</th>
              <th>file</th>
              <th>purpose</th>
              <th>by</th>
              <th>project / feature</th>
            </tr>
          </thead>
          <tbody>
            {symbols.map((s) => (
              <tr key={`${s.store_id}/${s.by_node}/${s.file}/${s.name}`}>
                <td className="mono">{s.name}</td>
                <td>
                  <code>{s.file}</code>{" "}
                  <CopyTextButton label="Copy path" accessibleLabel={`Copy file path ${s.file}`} text={() => s.file} />
                </td>
                <td>{s.purpose}</td>
                <td><a className="mono" href={featureHref(s.store_id, "graph", s.by_node)}>{s.by_node}</a></td>
                <td className="mono">{s.project}/{s.feature}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
