import type { GraphDetail, GraphNode } from "../src/graph.ts"
import { StatusChip } from "./StatusChip.tsx"

// Follow only unsatisfied dependencies. Keep a shortest path to each failed ancestor.
export function blockingPaths(task: GraphNode, bySlug: Map<string, GraphNode>): string[][] {
  const previous = new Map<string, string | null>([[task.slug, null]])
  const queue = [task]
  const paths: string[][] = []
  for (let index = 0; index < queue.length; index++) {
    const current = queue[index]!
    for (const slug of current.depends_on) {
      const next = bySlug.get(slug)
      if (!next || previous.has(slug) || (next.status !== "blocked" && next.status !== "failed")) continue
      previous.set(slug, current.slug)
      queue.push(next)
      if (next.status === "failed") {
        const path = [slug]
        for (let parent = previous.get(slug); parent; parent = previous.get(parent)) path.push(parent)
        paths.push(path.reverse())
      }
    }
  }
  return paths
}

export function TaskTrace({ data, task, tracing, onTraceTask }: {
  data: GraphDetail
  task: GraphNode
  tracing: boolean
  onTraceTask: (slug: string, origin?: HTMLButtonElement) => void
}) {
  if (!tracing) return <button className="monitor-action" type="button" onClick={(event) => onTraceTask(task.slug, event.currentTarget)}>
    {task.status === "blocked" ? "Why is this blocked?" : "Trace dependencies"}
  </button>
  const bySlug = new Map(data.nodes.map((node) => [node.slug, node]))
  const paths = blockingPaths(task, bySlug)
  return (
    <section aria-label="Dependency trace" className="task-trace">
      <h3>Dependency trace</h3>
      {task.depends_on.length ? <><h4>Immediate prerequisites</h4><ul>{task.depends_on.map((slug) => (
        <li key={slug}><button type="button" onClick={() => onTraceTask(slug)}>{slug}</button>{" "}
          <StatusChip status={bySlug.get(slug)?.status ?? "unavailable"} /></li>
      ))}</ul></> : <p>This task has no prerequisites.</p>}
      {paths.length > 0 && <><h4>Paths to blocking failures</h4>
        {paths.map((path) => <details key={path.at(-1)}><summary>{path.at(-1)} · {path.length - 1} dependency {path.length === 2 ? "step" : "steps"}</summary>
          <ol>{path.slice(1).map((slug) => <li key={slug}>Waits for <button type="button" onClick={() => onTraceTask(slug)}>{slug}</button></li>)}</ol>
        </details>)}
      </>}
    </section>
  )
}
