// Node detail side panel: everything the store knows about one gbuild node —
// properties, acceptance criteria, input/output field values, review history,
// and the notes/symbols the node left. Opened by clicking a graph node or a
// wave-list entry; closed via the close button, Esc, or canvas double-click.
import type { ReactNode, Ref } from "react"
import type { FieldValue, GraphNode } from "../src/graph.ts"
import type { KnowledgeNote, KnowledgeSymbol } from "../src/knowledge.ts"
import { CopyTextButton } from "./CopyTextButton.tsx"
import { StatusChip } from "./StatusChip.tsx"
import type { StoreGraph } from "../src/storegraph.ts"
import { featureHref } from "./routes.ts"
import { formatValue } from "./format.ts"

// Human-readable run duration from the ISO timestamps, e.g. "3m 5s".
export const formatDuration = (startedAt: string | null, completedAt: string | null) => {
  if (!startedAt || !completedAt) return "—"
  const ms = Date.parse(completedAt) - Date.parse(startedAt)
  if (Number.isNaN(ms) || ms < 0) return "—"
  const s = Math.round(ms / 1000)
  const parts: string[] = []
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (h > 0) parts.push(`${h}h`)
  if (h > 0 || m > 0) parts.push(`${m}m`)
  parts.push(`${s % 60}s`)
  return parts.join(" ")
}

export function FieldList({ title, fields, fieldIds, onInspect }: { title: string; fields: FieldValue[]; fieldIds?: Map<string, string>; onInspect?: (id: string) => void }) {
  if (fields.length === 0) return null
  return (
    <div>
      <h4>{title}</h4>
      <ul>
        {fields.map((f) => (
          <li key={f.name}>
            {onInspect && fieldIds?.has(f.name)
              ? <button type="button" onClick={() => onInspect(fieldIds.get(f.name)!)}>{f.name}</button>
              : <code>{f.name}</code>} {f.shape}
            {f.from ? ` (from ${f.from})` : ""}: <code>{formatValue(f.value)}</code>
          </li>
        ))}
      </ul>
    </div>
  )
}

export interface NodePanelProps {
  node: GraphNode
  storeId: string
  back: ReactNode
  graph: StoreGraph | null
  taskId?: string
  inspectField: (id: string) => void
  children: ReactNode
  notes: KnowledgeNote[]
  symbols: KnowledgeSymbol[]
  onClose: () => void
  headingRef?: Ref<HTMLHeadingElement>
}

export function NodePanel({ node, notes, symbols, onClose, headingRef, storeId, back, children, graph, taskId, inspectField }: NodePanelProps) {
  const startedAt = node.status === "in_progress" ? node.active_attempt?.started_at ?? null : node.started_at
  const completedAt = node.status === "in_progress" ? node.active_attempt?.completed_at ?? null : node.completed_at
  const inputIds = new Map<string, string>()
  const outputIds = new Map<string, string>()
  if (graph && taskId) {
    const fields = new Map(graph.nodes.map((field) => [field.id, field.properties.name]))
    for (const rel of graph.rels) {
      if (rel.from !== taskId || (rel.type !== "INPUT" && rel.type !== "OUTPUT")) continue
      const name = fields.get(rel.to)
      if (typeof name === "string") (rel.type === "INPUT" ? inputIds : outputIds).set(name, rel.to)
    }
  }
  return (
    <aside className="node-panel" aria-label={`node ${node.slug}`}>
      <button type="button" className="node-panel-close" aria-label="close panel" onClick={onClose}>
        ×
      </button>
      {back}
      <h2 tabIndex={-1} ref={headingRef}>
        <span className="mono">{node.slug}</span> <StatusChip status={node.status} />
      </h2>
      <p>{node.title}</p>
      {children}
      <dl>
        <dt>type</dt>
        <dd>{node.type}</dd>
        <dt>wave</dt>
        <dd>{node.wave}</dd>
        <dt>Configured model tier</dt>
        <dd className="mono">{node.model_tier}</dd>
        <dt>failure policy</dt>
        <dd className="mono">{node.failure_policy}</dd>
        <dt>started</dt>
        <dd className="mono">{startedAt ?? "—"}</dd>
        <dt>completed</dt>
        <dd className="mono">{completedAt ?? "—"}</dd>
        <dt>duration</dt>
        <dd className="mono">{formatDuration(startedAt, completedAt)}</dd>
      </dl>
      {node.acceptance.length > 0 && (
        <div>
          <h4>acceptance</h4>
          <ul>
            {node.acceptance.map((criterion) => (
              <li key={criterion}>{criterion}</li>
            ))}
          </ul>
        </div>
      )}
      <FieldList title="inputs" fields={node.inputs} fieldIds={inputIds} onInspect={inspectField} />
      <FieldList title="outputs" fields={node.outputs} fieldIds={outputIds} onInspect={inspectField} />
      {node.reviews.length > 0 && (
        <div>
          <h4>reviews</h4>
          <ul>
            {node.reviews.map((r) => (
              <li key={r.attempt}>
                <a href={featureHref(storeId, "repairs", node.slug, { attempt: r.attempt })}>attempt {r.attempt}</a>: {r.verdict} ({r.at})
                {r.failed_criteria.length > 0 && ` — failed: ${r.failed_criteria.join("; ")}`}
                {r.checklist.length > 0 && (
                  <ul>
                    {r.checklist.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {notes.length > 0 && (
        <div>
          <h4>notes</h4>
          <ul>
            {notes.map((note, i) => (
              <li key={i}>
                <strong>{note.topic}</strong> · {note.text} <a href={featureHref(storeId, "graph", note.by_node)}>{note.by_node}</a>
              </li>
            ))}
          </ul>
        </div>
      )}
      {symbols.length > 0 && (
        <div>
          <h4>symbols</h4>
          <ul>
            {symbols.map((symbol) => (
              <li key={JSON.stringify([symbol.name, symbol.file, symbol.by_node])}>
                <code>{symbol.name}</code> (<span className="mono">{symbol.file}</span>) — {symbol.purpose} <a href={featureHref(storeId, "graph", symbol.by_node)}>{symbol.by_node}</a> <CopyTextButton label="Copy path" accessibleLabel={`Copy path for ${symbol.name}`} text={() => symbol.file} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  )
}
