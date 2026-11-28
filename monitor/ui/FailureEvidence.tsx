import { Fragment, useState } from "react"
import { graphFailureImpact } from "../src/failureImpact.ts"
import type { GraphDetail, GraphNode } from "./api.ts"
import { attentionImpactHref } from "./AttentionView.tsx"
import { featureHref } from "./routes.ts"

const recordedTime = (value: string | null | undefined) =>
  value && Number.isFinite(Date.parse(value)) ? value : "Unavailable"

function relatedIssues(node: GraphNode) {
  const recordedText = [
    node.title,
    ...node.acceptance,
    ...node.inputs.flatMap(({ shape, value }) => typeof value === "string" ? [shape, value] : [shape]),
    ...node.reviews.flatMap((review) => [...review.failed_criteria, ...review.checklist]),
  ].join("\n")
  const urls = new Set<string>()
  const repos = new Set<string>()
  for (const entry of recordedText.matchAll(/https:\/\/github\.com\/([A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+)\/issues\/(\d+)\b/g)) {
    repos.add(entry[1]!.toLowerCase())
    urls.add(`https://github.com/${entry[1]!.toLowerCase()}/issues/${entry[2]}`)
  }
  if (repos.size === 1) {
    const [repo] = repos
    for (const entry of recordedText.matchAll(/(?:^|[\s(,;:])#(\d+)\b/g)) {
      urls.add(`https://github.com/${repo}/issues/${entry[1]}`)
    }
  }
  return [...urls].map((href) => ({
    href,
    label: href.replace("https://github.com/", "").replace("/issues/", "#"),
  }))
}

interface FailureEvidenceProps {
  data: GraphDetail
  node: GraphNode
  affected?: readonly string[]
}

export function FailureEvidence({ data, node, affected }: FailureEvidenceProps) {
  const [copyResult, setCopyResult] = useState<{ key: string; manual?: string } | null>(null)
  const impacted = affected ?? graphFailureImpact(data.nodes).get(node.slug) ?? []
  const review = node.reviews.reduce<GraphNode["reviews"][number] | undefined>(
    (latest, candidate) => !latest || candidate.attempt > latest.attempt ? candidate : latest,
    undefined,
  )
  const taskHref = featureHref(data.store_id, "graph", node.slug)
  const reviewHref = review ? featureHref(data.store_id, "repairs", node.slug, { attempt: review.attempt }) : undefined
  const copyKey = JSON.stringify([data.store_id, node.slug, review?.attempt])
  const currentCopy = copyResult?.key === copyKey ? copyResult : null
  const times = [
    ["Task start", recordedTime(node.started_at)],
    ["Task finish", recordedTime(node.completed_at)],
    ["Review recorded", recordedTime(review?.at)],
  ] as const
  const issues = relatedIssues(node)

  const copy = async () => {
    const absolute = (href: string) => new URL(href, window.location.href).href
    const text = [
      `Project ${data.project}`,
      `Feature ${data.slug}`,
      `Failed task ${node.slug} · ${node.title}`,
      review ? `Review attempt ${review.attempt} · Verdict ${review.verdict}` : "Review attempt unavailable",
      `Failure policy ${node.failure_policy}`,
      ...times.map(([label, value]) => `${label} ${value}`),
      "Failed criteria",
      ...(review?.failed_criteria.length ? review.failed_criteria.map((criterion) => `- ${criterion}`) : ["Unavailable"]),
      "Checklist evidence",
      ...(review?.checklist.length ? review.checklist.map((line) => `- ${line}`) : ["Unavailable"]),
      `${impacted.length} downstream ${impacted.length === 1 ? "task" : "tasks"} blocked`,
      ...impacted.map((slug) => `- ${slug}`),
      `Failed task ${absolute(taskHref)}`,
      ...(reviewHref ? [`Exact review ${absolute(reviewHref)}`] : []),
      `Failure impact ${absolute(attentionImpactHref(data.store_id, node.slug))}`,
      ...issues.map(({ href }) => href),
    ].join("\n")
    try {
      await globalThis.navigator.clipboard.writeText(text)
      setCopyResult({ key: copyKey })
    } catch {
      setCopyResult({ key: copyKey, manual: text })
    }
  }

  return (
    <section className="failure-evidence" aria-label={`Failure evidence for ${node.slug}`}>
      <p>
        {review ? (
          <>
            <strong>Latest review attempt {review.attempt}</strong>
            {" · "}<span className="review-verdict mono" data-verdict={review.verdict}>{review.verdict}</span>
          </>
        ) : "No review attempt was recorded."}
      </p>
      {review?.failed_criteria.length ? (
        <div>
          <strong>Failed criteria</strong>
          <ul className="failed-criteria">{review.failed_criteria.map((criterion, index) => <li key={index}>{criterion}</li>)}</ul>
        </div>
      ) : <p>No failed criteria were recorded.</p>}
      {review?.checklist.length ? (
        <div>
          <strong>Checklist evidence</strong>
          <ul className="review-checklist">{review.checklist.map((line, index) => <li key={index}>{line}</li>)}</ul>
        </div>
      ) : <p>No checklist evidence was recorded.</p>}
      <dl>
        <dt>Failure policy</dt><dd>{node.failure_policy}</dd>
        {times.map(([label, value]) => (
          <Fragment key={label}>
            <dt>{label}</dt><dd><span className="mono">{value}</span></dd>
          </Fragment>
        ))}
      </dl>
      {issues.length > 0 && (
        <ul aria-label="Related issues">
          {issues.map(({ href, label }) => <li key={href}><a href={href}>{label}</a></li>)}
        </ul>
      )}
      <p>
        <a href={attentionImpactHref(data.store_id, node.slug)}>
          {impacted.length} downstream {impacted.length === 1 ? "task" : "tasks"} blocked
        </a>
        {reviewHref && <>{" · "}<a href={reviewHref}>Open review attempt {review?.attempt}</a></>}
      </p>
      <button type="button" className="monitor-action" onClick={() => void copy()}>Copy failure details</button>
      {currentCopy && currentCopy.manual === undefined && <span className="text-dim" role="status"> Failure details copied</span>}
      {currentCopy?.manual !== undefined && (
        <p>
          <label>
            Clipboard unavailable. Copy the handoff below.
            <br /><textarea className="mono" rows={8} readOnly value={currentCopy.manual} aria-label="Failure handoff" />
          </label>
        </p>
      )}
    </section>
  )
}
