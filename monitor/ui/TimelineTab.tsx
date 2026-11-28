// Plot execution intervals and recorded review events on a shared UTC axis.
// The successful poll time describes data freshness and is kept off that axis.
import { useEffect, useState } from "react"
import type { GraphNode } from "../src/graph.ts"
import { EvidenceTime, recordedTime } from "./EvidenceTime.tsx"
import { formatDuration } from "./NodePanel.tsx"
import { featureHref } from "./routes.ts"

export function TimelineTab({
  nodes,
  storeId,
  refreshedAt,
}: {
  nodes: GraphNode[]
  storeId: string
  refreshedAt: string | null
}) {
  const [clock, setClock] = useState(Date.now)
  const ticking = nodes.some((node) => node.status === "in_progress" &&
    recordedTime(node.active_attempt?.started_at) !== null && recordedTime(node.active_attempt?.completed_at) === null)
  useEffect(() => {
    if (!ticking) return
    setClock(Date.now())
    const interval = setInterval(() => setClock(Date.now()), 1000)
    return () => clearInterval(interval)
  }, [ticking])

  const rows = []
  const untimed = { running: [] as string[], queued: [] as string[], pending: [] as string[], finished: [] as string[] }
  const times: number[] = []
  for (const node of nodes) {
    const active = node.status === "in_progress"
    const attempt = active ? node.active_attempt : null
    const startedAt = active ? attempt?.started_at : node.started_at
    const finishedAt = active ? attempt?.completed_at : node.completed_at
    const start = recordedTime(startedAt)
    const finish = recordedTime(finishedAt)
    const plottedEnd = (active && start !== null && finish === null) ? Math.max(start, clock) : finish
    const reviews = node.reviews?.map((review) => ({ review, at: recordedTime(review.at) })) ?? []
    const eventTimes = [start, finish, plottedEnd, ...reviews.map(({ at }) => at)]
      .filter((time): time is number => time !== null)

    if (eventTimes.length === 0) {
      if (active) (attempt ? untimed.queued : untimed.running).push(node.slug)
      else if (node.status === "completed" || node.status === "failed") untimed.finished.push(node.slug)
      else untimed.pending.push(node.slug)
      continue
    }
    times.push(...eventTimes)
    const duration = formatDuration(startedAt ?? null, plottedEnd === null ? null : new Date(plottedEnd).toISOString())
    rows.push({
      node, start, plottedEnd, duration, reviews, startedAt, finishedAt,
      firstEvent: Math.min(...eventTimes),
      awaitingVerdict: active && finish !== null,
    })
  }

  rows.sort((a, b) => a.firstEvent - b.firstEvent || a.node.slug.localeCompare(b.node.slug))
  const first = times.length > 0 ? times.reduce((min, time) => Math.min(min, time)) : 0
  const last = times.length > 0 ? times.reduce((max, time) => Math.max(max, time)) : 0
  const percentage = (time: number) => ((time - first) / Math.max(last - first, 1)) * 100
  const untimedCount = Object.values(untimed).reduce((sum, group) => sum + group.length, 0)

  return (
    <section className="timeline" aria-label="Task and review timeline">
      <p className="text-dim">Last successful refresh · <EvidenceTime value={refreshedAt} /></p>
      {rows.length > 0 && (
        <p className="timeline-axis text-dim" aria-label="Timeline range in UTC">
          <time className="mono" dateTime={new Date(first).toISOString()}>{new Date(first).toISOString()}</time>
          {" → "}
          <time className="mono" dateTime={new Date(last).toISOString()}>{new Date(last).toISOString()}</time>
        </p>
      )}
      {rows.map(({ node, start, plottedEnd, duration, reviews, startedAt, finishedAt, awaitingVerdict }) => (
        <article className="timeline-record" key={node.slug}>
          <div className="timeline-row">
            <span className="timeline-label mono" title={node.slug}>
              {node.slug}{awaitingVerdict && " · awaiting verdict"}
            </span>
            <div className="timeline-track">
              {start !== null && plottedEnd !== null && plottedEnd >= start && (
                <div
                  className="timeline-bar"
                  data-status={node.status}
                  style={{ left: `${percentage(start)}%`, width: `${Math.max(percentage(plottedEnd) - percentage(start), 1)}%` }}
                >
                  {duration}
                </div>
              )}
              {reviews.map(({ review, at }) => {
                if (at === null) return null
                const label = `${node.slug} · Review attempt ${review.attempt} · ${review.verdict} · ${new Date(at).toISOString()}`
                return (
                  <a
                    key={review.attempt}
                    className="timeline-review-marker"
                    data-verdict={review.verdict}
                    href={featureHref(storeId, "repairs", node.slug, { attempt: review.attempt })}
                    aria-label={label}
                    title={label}
                    style={{ left: `${percentage(at)}%` }}
                  >{review.attempt}</a>
                )
              })}
            </div>
          </div>
          <ul className="timeline-events">
            <li>Start · <EvidenceTime value={startedAt} /></li>
            <li>Finish · <EvidenceTime value={finishedAt} /></li>
            {duration === "—" && <li className="text-dim">Duration unavailable</li>}
            {reviews.map(({ review }) => (
              <li key={review.attempt}>
                <a href={featureHref(storeId, "repairs", node.slug, { attempt: review.attempt })}>
                  Review attempt {review.attempt} · {review.verdict}
                </a>{" · "}<EvidenceTime value={review.at} />
              </li>
            ))}
          </ul>
        </article>
      ))}
      {nodes.length === 0 && <p className="state state-empty">This feature has no tasks with timing data yet.</p>}
      {untimedCount > 0 && (
        <details className="timeline-untimed">
          <summary>Tasks without recorded times ({untimedCount})</summary>
          {untimed.running.length > 0 && (
            <p className="text-dim">
              Store reports in progress · start time unavailable: <span className="mono">{untimed.running.join(", ")}</span>
            </p>
          )}
          {untimed.queued.length > 0 && (
            <p className="text-dim">
              Queued · waiting for worker start signal: <span className="mono">{untimed.queued.join(", ")}</span>
            </p>
          )}
          {untimed.pending.length > 0 && (
            <p className="text-dim">not started: <span className="mono">{untimed.pending.join(", ")}</span></p>
          )}
          {untimed.finished.length > 0 && (
            <p className="text-dim">Timing unavailable: <span className="mono">{untimed.finished.join(", ")}</span></p>
          )}
        </details>
      )}
    </section>
  )
}
