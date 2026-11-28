// Query tab: an ad-hoc read-only Cypher console against one feature's store.
// Submits to POST /api/features/:ref/query and renders the returned rows as a
// table; rows carrying node/rel values (relate jsonl shape) additionally
// render as an NVL graph. Rejected statements show the server's error message.
import { useEffect, useRef, useState } from "react"
import type { FormEvent } from "react"
import type { Layout } from "@neo4j-nvl/base"
import { postQuery } from "./api.ts"
import type { QueryRow } from "./api.ts"
import { CopyTextButton } from "./CopyTextButton.tsx"
import { GraphFrame } from "./GraphFrame.tsx"
import { QUERY_RECIPES } from "./queryRecipes.ts"
import { querySessionKey, readQueryDraft, readQueryRun, saveQueryDraft, saveQueryRun, type QueryRun } from "./querySession.ts"

// Node/rel values inside rows serialize the relate jsonl way:
// { id, kind: "node", labels, properties } and
// { id, kind: "relationship", type, start_node, end_node, properties }.
interface NodeValue {
  id: number
  kind: "node"
  labels: string[]
  properties: Record<string, unknown>
}
interface RelValue {
  id: number
  kind: "relationship"
  type: string
  start_node: number
  end_node: number
  properties: Record<string, unknown>
}

const isNode = (value: unknown): value is NodeValue =>
  typeof value === "object" && value !== null && (value as { kind?: unknown }).kind === "node"
const isRel = (value: unknown): value is RelValue =>
  typeof value === "object" && value !== null && (value as { kind?: unknown }).kind === "relationship"

const captionOf = (properties: Record<string, unknown>, fallback: number) => {
  for (const key of ["slug", "name", "title"]) {
    const value = properties[key]
    if (typeof value === "string" && value !== "") return value
  }
  return `#${fallback}`
}

const cellText = (value: unknown): string => {
  if (value === null || value === undefined) return "null"
  if (isNode(value)) return `${value.labels.map((label) => `:${label}`).join("")} ${captionOf(value.properties, value.id)}`
  if (isRel(value)) return `[:${value.type}] #${value.id}`
  if (typeof value === "object") return JSON.stringify(value)
  return String(value)
}

// Collects the node/rel values of every row into NVL nodes/rels. Rels whose
// endpoints were not returned as node values are dropped — NVL cannot draw an
// edge to a node it does not hold.
export const toResultGraph = (rows: QueryRow[]) => {
  const nodes = new Map<number, NodeValue>()
  const rels = new Map<number, RelValue>()
  for (const row of rows)
    for (const value of Object.values(row)) {
      if (isNode(value)) nodes.set(value.id, value)
      if (isRel(value)) rels.set(value.id, value)
    }
  return {
    nodes: [...nodes.values()].map((n) => ({ id: String(n.id), caption: captionOf(n.properties, n.id) })),
    rels: [...rels.values()]
      .filter((r) => nodes.has(r.start_node) && nodes.has(r.end_node))
      .map((r) => ({ id: String(r.id), from: String(r.start_node), to: String(r.end_node), caption: r.type })),
  }
}

const tableCell = (text: string): string =>
  /[\t\r\n"]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text

const copyTable = (rows: QueryRow[], columns: string[]) =>
  [
    columns.map(tableCell).join("\t"),
    ...rows.map((row) => columns.map((column) => tableCell(cellText(row[column]))).join("\t")),
  ].join("\n")

export function QueryTab({ storeId, project, feature }: { storeId: string; project: string; feature: string }) {
  const key = querySessionKey(storeId)
  const [cypher, setCypher] = useState(() => readQueryDraft(key))
  const [lastRun, setLastRun] = useState(() => readQueryRun(key))
  const [running, setRunning] = useState(false)
  const [layout, setLayout] = useState<Layout>("forceDirected")
  const request = useRef<AbortController | null>(null)

  useEffect(() => () => request.current?.abort(), [])

  const edit = (draft: string) => {
    setCypher(draft)
    saveQueryDraft(key, draft)
  }

  const run = async (event: FormEvent) => {
    event.preventDefault()
    if (request.current || !cypher.trim()) return
    const controller = new AbortController()
    request.current = controller
    setRunning(true)
    const finish = (next: QueryRun) => {
      if (controller.signal.aborted) return
      saveQueryRun(key, next)
      setLastRun(next)
      setRunning(false)
    }
    try {
      const result = await postQuery(storeId, cypher, controller.signal)
      finish({ cypher, finishedAt: new Date().toISOString(), result })
    } catch (cause) {
      const error = cause instanceof Error ? cause.message : String(cause)
      finish({ cypher, finishedAt: new Date().toISOString(), error })
    } finally {
      request.current = null
    }
  }

  const result = lastRun?.result ?? null
  const rows = result?.rows ?? null
  const columns = rows ? [...new Set(rows.flatMap((row) => Object.keys(row)))] : []
  const graph = rows ? toResultGraph(rows) : { nodes: [], rels: [] }

  return (
    <section className="query-console">
      <p className="text-dim">
        Read-only Cypher for <strong>{feature}</strong> in <code>{project}</code>
      </p>
      <form onSubmit={run}>
        <textarea
          aria-label="Cypher"
          className="mono"
          rows={4}
          placeholder={QUERY_RECIPES.example.cypher}
          value={cypher}
          onChange={(event) => edit(event.target.value)}
        />
        <div className="query-actions">
          <button type="submit" disabled={running || !cypher.trim()}>
            {running ? "running…" : "run query"}
          </button>
          {Object.values(QUERY_RECIPES).map(({ label, cypher: recipe }) => (
            <button type="button" key={label} disabled={running} onClick={() => edit(recipe)}>
              {label}
            </button>
          ))}
        </div>
      </form>
      <p className="text-dim">The example shows stored status. Use Readiness to distinguish ready and waiting tasks.</p>
      {lastRun && (
        <details className="query-last-run">
          <summary>
            Last run <time dateTime={lastRun.finishedAt}>{lastRun.finishedAt.slice(0, 19).replace("T", " ")} UTC</time>
          </summary>
          <pre className="mono" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{lastRun.cypher}</pre>
        </details>
      )}
      {!running && lastRun?.error && <p role="alert" className="state state-error">{lastRun.error}</p>}
      {result && (
        <p className="state" role="status">
          {result.truncated
            ? `Showing the first ${result.limit} rows`
            : result.rows.length === 0
              ? "no rows returned"
              : `${result.rows.length} ${result.rows.length === 1 ? "row" : "rows"}`}
        </p>
      )}
      {rows && (
        <div className="query-actions" role="group" aria-label="Copy results">
          {rows.length > 0 && (
            <CopyTextButton key={lastRun?.finishedAt + "-table"} label="Copy table" text={() => copyTable(rows, columns)} />
          )}
          <CopyTextButton key={lastRun?.finishedAt + "-json"} label="Copy JSON" text={() => JSON.stringify(rows, null, 2)} />
        </div>
      )}
      {rows && rows.length > 0 && (
        <table className="query-results">
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column}>{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                {columns.map((column) => (
                  <td key={column}>{cellText(row[column])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {(graph.nodes.length > 0 || graph.rels.length > 0) && (
        <GraphFrame nodes={graph.nodes} rels={graph.rels} layout={layout} onLayoutChange={setLayout} height={320} />
      )}
    </section>
  )
}
