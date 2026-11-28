import { compareFailures, graphFailureImpact } from "../src/failureImpact.ts"
import type { GraphDetail, GraphNode } from "./api.ts"
import { FailureEvidence } from "./FailureEvidence.tsx"
import { featureHref } from "./routes.ts"
import { StatusChip, statusLabel } from "./StatusChip.tsx"

const readinessReason = (node: GraphNode, bySlug: Map<string, GraphNode>) => {
  if (node.depends_on.length === 0) return "No prerequisites."
  const completed = node.depends_on.filter((slug) => bySlug.get(slug)?.status === "completed")
  const cancelled = node.depends_on.filter((slug) => bySlug.get(slug)?.status === "cancelled")
  return [
    completed.length > 0 ? `Completed prerequisites · ${completed.join(", ")}.` : "",
    cancelled.length > 0 ? `Cancelled prerequisites count as satisfied · ${cancelled.join(", ")}.` : "",
  ].filter(Boolean).join(" ") || "Its prerequisites are satisfied."
}

export function FeatureOverview({ data }: { data: GraphDetail }) {
  const counts = new Map<string, number>()
  for (const node of data.nodes) counts.set(node.status, (counts.get(node.status) ?? 0) + 1)
  const bySlug = new Map(data.nodes.map((node) => [node.slug, node]))
  const impact = graphFailureImpact(data.nodes)
  const failures = data.nodes.filter((node) => node.status === "failed").map((task) => {
    const affected = impact.get(task.slug) ?? []
    return {
      task,
      affected,
      blocked_count: affected.length,
      node: task.slug,
      store_id: data.store_id,
      project: data.project,
      feature: data.slug,
    }
  }).sort(compareFailures)
  const ready = data.nodes.filter((node) => node.status === "frontier")
  const inProgress = counts.get("in_progress") ?? 0
  const withStart = data.nodes.filter((node) =>
    node.status === "in_progress" && node.active_attempt?.started_at && !node.active_attempt.completed_at).length
  const orderedStatuses = ["completed", "in_progress", "frontier", "failed", "blocked", "pending", "cancelled"]
  const statuses = [...orderedStatuses, ...[...counts.keys()].filter((status) => !orderedStatuses.includes(status))]

  return (
    <section aria-label="Feature overview">
      <h2>Progress</h2>
      {counts.size === 0 && <p className="text-dim">The feature has no tasks yet.</p>}
      <div className="feature-counts">
        {statuses.map((status) => counts.has(status) && (
          <StatusChip key={status} status={status}>{statusLabel(status)}: {counts.get(status)}</StatusChip>
        ))}
      </div>
      {inProgress > 0 && (
        <p className="text-dim">
          {inProgress} {inProgress === 1 ? "task reports" : "tasks report"} in progress.
          {" "}{withStart} {withStart === 1 ? "has" : "have"} a recorded worker start without a recorded finish.
          {" "}<a href={featureHref(data.store_id, "timeline")}>View timeline</a>
        </p>
      )}
      {failures.length > 0 && (
        <section aria-labelledby="overview-failures">
          <h3 id="overview-failures">Investigate a failure</h3>
          {failures.map(({ task, affected }) => (
            <article key={task.slug}>
              <h4><a href={featureHref(data.store_id, "graph", task.slug)}>{task.title}</a></h4>
              <FailureEvidence data={data} node={task} affected={affected} />
            </article>
          ))}
        </section>
      )}
      {ready.length > 0 && (
        <section aria-labelledby="overview-ready">
          <h3 id="overview-ready">Ready to run</h3>
          <ul>
            {ready.map((node) => (
              <li key={node.slug}>
                <a href={featureHref(data.store_id, "graph", node.slug)}>{node.title}</a>
                <p className="text-dim">{readinessReason(node, bySlug)}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p><a href={featureHref(data.store_id)}>Explore the task graph</a></p>
    </section>
  )
}
