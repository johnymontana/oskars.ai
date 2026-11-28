import { compareFailures, dependencyImpact } from "../src/failureImpact.ts"
import type { AttentionItem } from "./api.ts"
import { fetchOverview } from "./api.ts"
import { RefreshNotice } from "./RefreshNotice.tsx"
import { featureHref } from "./routes.ts"
import { StatusChip } from "./StatusChip.tsx"
import { usePoll } from "./usePoll.ts"

export const attentionImpactHref = (store: string, failure: string) =>
  "#/attention?" + new URLSearchParams({ store, failure }).toString()

export function AttentionTable({ items, incomplete = false }: { items: AttentionItem[]; incomplete?: boolean }) {
  if (items.length === 0) {
    return (
      <p className="state state-empty">
        {incomplete ? "no attention items in the available data" : "nothing needs attention"}
      </p>
    )
  }
  const failed = items.filter((item) => item.state === "failed").sort(compareFailures)
  const blocked = items.filter((item) => item.state === "blocked")
  const groups = [
    { label: "Failures", items: failed },
    { label: "Blocked by failures", items: blocked.filter((item) => item.blocking_failures.length > 0) },
    { label: "Waiting on work", items: blocked.filter((item) => item.blocking_failures.length === 0) },
  ]
  const blockedTotal = new Set(blocked.map((item) => JSON.stringify([item.store_id, item.node]))).size
  return (
    <table>
      <caption>{failed.length} failed · {blockedTotal} blocked</caption>
      <thead>
        <tr>
          <th>project</th>
          <th>feature</th>
          <th>node</th>
          <th>state</th>
          <th>waiting on</th>
          <th>failure impact</th>
          <th>last failed criteria</th>
        </tr>
      </thead>
      {groups.filter((group) => group.items.length > 0).map((group) => (
        <tbody key={group.label}>
          <tr><th scope="rowgroup" colSpan={7}>{group.label}</th></tr>
          {group.items.map((item) => (
            <tr key={JSON.stringify([item.store_id, item.node])}>
              <td className="mono">{item.project}</td>
              <td><a className="mono" href={featureHref(item.store_id)}>{item.feature}</a></td>
              <td><a className="mono" href={featureHref(item.store_id, "graph", item.node)}>{item.node}</a></td>
              <td><StatusChip status={item.state} /></td>
              <td className="mono">{item.waiting_on.join(", ") || "—"}</td>
              <td>
                {item.state === "failed"
                  ? <a href={attentionImpactHref(item.store_id, item.node)}>{item.blocked_count} downstream blocked</a>
                  : item.blocking_failures.join(", ") || "—"}
              </td>
              <td>{item.last_failed_criteria.join("; ") || "—"}</td>
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  )
}

function ScopedImpact({ items, store, failure }: { items: AttentionItem[]; store: string; failure: string }) {
  const root = items.find((item) => item.store_id === store && item.node === failure && item.state === "failed")
  if (!root) return <p className="state state-empty">This failure is unavailable in the current snapshot.</p>
  const affected = items.filter((item) =>
    item.store_id === store && item.state === "blocked" && item.blocking_failures.includes(failure))
  const details = affected.map((item) => ({ item, ...dependencyImpact(item, failure) }))
  const wouldBeReady = details.filter((task) => task.wouldBeReady).length
  return (
    <>
      <h2>Impact of {root.node}</h2>
      <p className="text-dim">{root.project} / {root.feature}</p>
      <p>
        <a href={featureHref(store, "graph", failure)}>Open failed task</a>
        {" · "}{affected.length} affected {affected.length === 1 ? "task" : "tasks"}
        {" · "}{wouldBeReady} would be ready if this failure completed
      </p>
      {details.length === 0 ? <p className="state state-empty">No tasks are blocked by this failure.</p> : (
        <div className="table-scroll">
          <table>
            <thead><tr><th>Task</th><th>Dependency</th><th>If this failure completes</th><th>Other blocking failures</th></tr></thead>
            <tbody>
              {details.map(({ item, direct, remaining, wouldBeReady }) => {
                const otherFailures = item.blocking_failures.filter((other) => other !== failure)
                return (
                  <tr key={item.node}>
                    <td><a className="mono" href={featureHref(store, "graph", item.node)}>{item.node}</a></td>
                    <td>{direct ? "Direct" : "Transitive"}</td>
                    <td>{wouldBeReady ? "Would be ready" : "Still waiting on " + remaining.join(", ")}</td>
                    <td>{otherFailures.length ? (
                      <ul>
                        {otherFailures.map((other) => (
                          <li key={other}><a href={attentionImpactHref(store, other)}>{other}</a></li>
                        ))}
                      </ul>
                    ) : "—"}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

export function AttentionView({ pollInterval }: { pollInterval?: number }) {
  const { data, error, updatedAt } = usePoll(fetchOverview, pollInterval)
  if (!data) return error
    ? <RefreshNotice error={error} updatedAt={updatedAt} />
    : <p className="state state-loading">loading…</p>

  const query = new URLSearchParams(window.location.hash.split("?", 2)[1] ?? "")
  const store = query.get("store")
  const failure = query.get("failure")
  const scoped = Boolean(store && failure)
  return (
    <section>
      <h1>{scoped ? "Failure impact" : "Needs attention"}</h1>
      <RefreshNotice error={error} diagnostics={data.diagnostics} updatedAt={data.observed_at} />
      {store && failure ? (
        <>
          <p><a href="#/attention">All attention items</a></p>
          <ScopedImpact items={data.attention} store={store} failure={failure} />
        </>
      ) : (
        <>
          <p className="text-dim">Failures and the tasks waiting on them. Ordinary dependency waits are listed below.</p>
          <div className="table-scroll">
            <AttentionTable items={data.attention} incomplete={data.diagnostics.length > 0 || error !== null} />
          </div>
        </>
      )}
    </section>
  )
}
