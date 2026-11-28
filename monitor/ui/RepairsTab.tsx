import { useLayoutEffect, useRef } from "react"
import type { GraphNode } from "../src/graph.ts"
import { EvidenceTime } from "./EvidenceTime.tsx"
import { featureHref } from "./routes.ts"
import { StatusChip } from "./StatusChip.tsx"

export function RepairsTab({
  nodes,
  storeId,
  task,
  attempt,
}: {
  nodes: GraphNode[]
  storeId: string
  task?: string
  attempt?: number
}) {
  const selected = task ? nodes.find((node) => node.slug === task) : undefined
  const missingAttempt = attempt !== undefined && !selected?.reviews.some((review) => review.attempt === attempt)
  const missingTask = task !== undefined && !selected
  const recovery = useRef<HTMLAnchorElement>(null)
  const selectedHeading = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    if (!task && attempt === undefined) return
    const destination = recovery.current ?? selectedHeading.current
    destination?.focus()
  }, [storeId, task, attempt, missingTask, missingAttempt])

  if (missingTask || missingAttempt) return (
    <p className="state state-error">
      {missingTask ? "This task is no longer available." : "This review attempt is no longer available."}{" "}
      <a ref={recovery} href={featureHref(storeId, "repairs", selected?.slug)}>
        {selected ? "View recorded attempts for " + selected.slug : "View all reviews"}
      </a>
    </p>
  )

  const reviewed = (selected ? [selected] : nodes).filter((node) => node.reviews.length > 0)
  if (reviewed.length === 0) return (
    <p className="state state-empty">
      No reviews recorded yet. The latest verdict and evidence will appear here after a task is reviewed.{" "}
      {selected && <a ref={recovery} href={featureHref(storeId, "graph", selected.slug)}>Open task {selected.slug}</a>}
    </p>
  )

  return (
    <div className="repairs-list">
      {selected && <p><a href={featureHref(storeId, "repairs")}>View all reviews</a></p>}
      {reviewed.map((node) => {
        const reviews = attempt === undefined
          ? node.reviews
          : node.reviews.filter((review) => review.attempt === attempt)
        return (
          <article key={node.slug}>
            <h3 ref={selectedHeading} tabIndex={-1}>
              <a href={featureHref(storeId, "graph", node.slug)} className="mono">{node.slug}</a>{" "}
              {attempt !== undefined && <>· attempt {attempt} </>}<StatusChip status={node.status} />
            </h3>
            {attempt !== undefined && (
              <p><a href={featureHref(storeId, "repairs", node.slug)}>View recorded attempts for {node.slug}</a></p>
            )}
            <ul>
              {reviews.map((review) => (
                <li key={review.attempt}>
                  {attempt === undefined && (
                    <>
                      <a href={featureHref(storeId, "repairs", node.slug, { attempt: review.attempt })}>
                        attempt {review.attempt}
                      </a>{" "}
                    </>
                  )}
                  <span className="review-verdict mono" data-verdict={review.verdict}>{review.verdict}</span>{" "}
                  <EvidenceTime value={review.at} />
                  {review.failed_criteria.length > 0 && (
                    <ul className="failed-criteria">
                      {review.failed_criteria.map((criterion, i) => <li key={i}>{criterion}</li>)}
                    </ul>
                  )}
                  {review.checklist.length > 0 && (
                    <ul className="review-checklist">
                      {review.checklist.map((line, i) => <li key={i}>{line}</li>)}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </article>
        )
      })}
    </div>
  )
}
