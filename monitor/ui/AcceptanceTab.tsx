import { useLayoutEffect, useRef, type MouseEvent } from "react"
import type { AcceptanceCriterion, GraphNode } from "../src/graph.ts"
import { EvidenceTime } from "./EvidenceTime.tsx"
import { FieldList } from "./NodePanel.tsx"
import { featureHref } from "./routes.ts"
import { StatusChip } from "./StatusChip.tsx"

export function AcceptanceTab({
  acceptance,
  nodes,
  storeId,
  criterion,
}: {
  acceptance: AcceptanceCriterion[]
  nodes: GraphNode[]
  storeId: string
  criterion?: string
}) {
  const criterionRef = useRef<HTMLLIElement>(null)
  const recoveryRef = useRef<HTMLAnchorElement>(null)
  const missingCriterion = !!criterion && !acceptance.some((item) => item.id === criterion)
  useLayoutEffect(() => {
    const current = criterionRef.current
    if (!criterion) return
    if (!current) {
      recoveryRef.current?.focus()
      return
    }
    const href = window.history.state?.acceptanceFocusHref
    const origin = [...current.querySelectorAll("a")].find((link) => link.getAttribute("href") === href)
    const target = origin ?? current.querySelector("h3")
    target?.focus()
  }, [storeId, criterion, missingCriterion])

  const saveOrigin = (event: MouseEvent<HTMLAnchorElement>, criterionId: string) => {
    if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    // The link creates the next entry. Keep the previous entry anchored at
    // its criterion so Back can focus this evidence link after the tab remounts.
    window.history.replaceState(
      { ...window.history.state, acceptanceFocusHref: event.currentTarget.getAttribute("href") },
      "",
      featureHref(storeId, "acceptance", undefined, { criterion: criterionId }),
    )
  }

  const bySlug = new Map(nodes.map((node) => [node.slug, node]))
  const assigned = new Set(acceptance.flatMap((item) => item.covered_by))
  const tasks = nodes.filter((node) => assigned.has(node.slug))
  const outstanding = tasks.filter((node) => !["completed", "failed", "cancelled"].includes(node.status)).length
  const failed = tasks.filter((node) => node.status === "failed").length
  const covered = acceptance.filter((item) => item.covered_by.length > 0).length

  return (
    <section aria-label="What needs to be verified">
      {missingCriterion && (
        <p className="state state-error">
          Criterion {criterion} is unavailable. <a ref={recoveryRef} href={featureHref(storeId, "acceptance")}>View all criteria</a>
        </p>
      )}
      {acceptance.length === 0 ? (
        <p className="state state-empty">No acceptance criteria recorded. Criteria appear here when the gbuild plan specifies what to verify.</p>
      ) : (
        <>
          <p>Covered criteria {covered} of {acceptance.length} · Outstanding tasks {outstanding} · Failed tasks {failed}</p>
          <p className="text-dim">Coverage shows which tasks are assigned to a criterion. Review verdicts apply to individual tasks.</p>
          <ul className="acceptance-list">
            {acceptance.map((item) => (
              <li key={item.id} ref={item.id === criterion ? criterionRef : undefined} data-current={item.id === criterion}>
                <h3 tabIndex={-1}>
                  <a
                    className="mono"
                    href={featureHref(storeId, "acceptance", undefined, { criterion: item.id })}
                    aria-current={item.id === criterion ? "location" : undefined}
                  >
                    {item.id}
                  </a>{" "}{item.text}
                </h3>
                {item.covered_by.length === 0 ? (
                  <p className="text-dim">uncovered</p>
                ) : (
                  <ul className="acceptance-tasks">
                    {item.covered_by.map((slug) => {
                      const node = bySlug.get(slug)
                      const latest = node?.reviews.reduce<GraphNode["reviews"][number] | undefined>(
                        (newest, review) => !newest || review.attempt > newest.attempt ? review : newest,
                        undefined,
                      )
                      const outputs = node?.outputs.filter((field) => field.value != null) ?? []
                      const evidence = latest ? [...latest.failed_criteria, ...latest.checklist] : []
                      return (
                        <li key={slug}>
                          <div className="acceptance-task-links">
                            {node
                              ? <a href={featureHref(storeId, "graph", slug)} onClick={(event) => saveOrigin(event, item.id)}>{slug}</a>
                              : <span>{slug}</span>}
                            {node ? <StatusChip status={node.status} /> : <span className="text-dim">Status unavailable</span>}
                            {latest ? (
                              <a
                                href={featureHref(storeId, "repairs", slug, { attempt: latest.attempt })}
                                onClick={(event) => saveOrigin(event, item.id)}
                              >
                                Latest review · {latest.verdict} · attempt {latest.attempt}
                              </a>
                            ) : <span className="text-dim">No review recorded</span>}
                            {latest && <EvidenceTime value={latest.at} />}
                          </div>
                          {(outputs.length > 0 || evidence.length > 0) && (
                            <details>
                              <summary>Recorded evidence</summary>
                              <FieldList title="Recorded outputs" fields={outputs} />
                              {evidence.length > 0 && (
                                <ul>
                                  {evidence.map((line, i) => <li key={i}>{line}</li>)}
                                </ul>
                              )}
                            </details>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
