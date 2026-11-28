import assert from "node:assert/strict"
import { test } from "node:test"
import { blockedByFailure, compareFailures, dependencyImpact } from "../src/failureImpact.ts"
import type { GraphNode } from "../src/graph.ts"
import { GRAPH, OVERVIEW } from "./fixtures.ts"
import { act, render } from "./helpers.tsx"

const { AttentionView } = await import("../ui/AttentionView.tsx")
const { FeatureList } = await import("../ui/FeatureList.tsx")
const { FeatureOverview } = await import("../ui/FeatureOverview.tsx")

const failure = "check-navigation"
const smallFailure = "a-small-failure"
const tasks = [
  { node: smallFailure, state: "failed", waiting_on: [] },
  { node: failure, state: "failed", waiting_on: [] },
  { node: "publish-the-site", state: "blocked", waiting_on: [failure] },
  { node: "both-blockers", state: "blocked", waiting_on: [smallFailure, failure, "publish-the-site"] },
  { node: "downstream", state: "blocked", waiting_on: ["publish-the-site"] },
  { node: "started", state: "in_progress", waiting_on: [failure] },
  { node: "waiting-on-worker", state: "blocked", waiting_on: ["started"] },
  { node: "check-page-titles", state: "frontier", waiting_on: ["draft-the-pages", "old-check"] },
  { node: "draft-the-pages", state: "completed", waiting_on: [] },
  { node: "old-check", state: "cancelled", waiting_on: [] },
]
const impact = blockedByFailure(tasks)
const identity = { store_id: "store-alpha", project: "/repo/project-one", feature: "alpha" }
const attention = tasks.filter((task) => ["failed", "blocked"].includes(task.state)).map((task) => ({
  ...identity,
  ...task,
  blocked_count: impact.get(task.node)?.length ?? 0,
  blocking_failures: [...impact].filter(([, affected]) => affected.includes(task.node)).map(([node]) => node),
  last_failed_criteria: task.node === failure ? ["Getting started links to an outdated page address."] : [],
}))

const graph = {
  ...GRAPH,
  github_repository: "team/site",
  nodes: tasks.map((task): GraphNode => ({
    ...GRAPH.nodes[0]!,
    slug: task.node,
    title: task.node === failure ? "Check the navigation links" :
      task.node === "check-page-titles" ? "Check page titles" : task.node,
    status: task.state,
    depends_on: task.waiting_on,
    started_at: task.node === failure ? "2026-01-01T09:06:00Z" : null,
    completed_at: task.node === failure ? "2026-01-01T09:08:00Z" : null,
    failure_policy: "escalate",
    acceptance: task.node === failure ? ["See https://github.com/team/site/issues/21 and #22."] : [],
    reviews: task.node === failure ? [{
      attempt: 2,
      verdict: "fail",
      at: "2026-01-01T09:09:00Z",
      failed_criteria: ["Getting started links to an outdated page address. See issue #22."],
      checklist: ["The guide exists but its navigation link returns 404."],
    }] : [],
  })),
}

test("impact distinguishes overlapping, direct and transitive waits from independent work", () => {
  assert.deepEqual(impact.get(failure), ["both-blockers", "downstream", "publish-the-site"])
  assert.deepEqual(impact.get(smallFailure), ["both-blockers"])
  assert.deepEqual(dependencyImpact(tasks[2]!, failure), { direct: true, remaining: [], wouldBeReady: true })
  assert.equal(dependencyImpact(tasks[3]!, failure).wouldBeReady, false)
  assert.equal(dependencyImpact(tasks[4]!, failure).direct, false)
  assert.equal(dependencyImpact(tasks[5]!, failure).wouldBeReady, false)
  assert.deepEqual(
    [
      { ...identity, node: failure, blocked_count: 1 },
      { ...identity, node: smallFailure, blocked_count: 1 },
    ].sort(compareFailures).map(({ node }) => node),
    [smallFailure, failure],
  )
})

test("Home, Feature Overview and Attention prioritize the same distinct impact count", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ ...OVERVIEW, attention }))
  const href = "#/attention?store=store-alpha&failure=check-navigation"
  const views = [
    [<FeatureList pollInterval={60_000} />, "section[aria-labelledby='attention-summary']"],
    [<FeatureOverview data={graph} />, "section[aria-labelledby='overview-failures']"],
    [<AttentionView pollInterval={60_000} />, "tbody"],
  ] as const
  for (const [view, selector] of views) {
    const { container, unmount } = await render(view)
    try {
      const group = container.querySelector(selector)
      assert.ok(group)
      assert.equal(group.querySelector("a[href^='#/attention?']")?.getAttribute("href"), href)
    } finally {
      await unmount()
    }
  }
})

test("scoped Attention shows only affected tasks, their dependency path and other failures", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({
    ...OVERVIEW,
    attention: [...attention, { ...attention[2], store_id: "store-beta", node: "different-store-task" }],
  }))
  const restore = window.location.href
  window.history.replaceState(null, "", "#/attention?store=store-alpha&failure=check-navigation")
  t.after(() => window.history.replaceState(null, "", restore))
  const { container, unmount } = await render(<AttentionView pollInterval={60_000} />)
  t.after(unmount)
  const rows = [...container.querySelectorAll("tbody tr")]
  const textFor = (node: string) => rows.find((row) => row.textContent?.startsWith(node))?.textContent ?? ""
  assert.equal(rows.length, 3)
  assert.match(container.textContent ?? "", /3 affected tasks · 1 would be ready/)
  assert.match(textFor("publish-the-site"), /DirectWould be ready/)
  assert.match(textFor("both-blockers"), /DirectStill waiting on a-small-failure, publish-the-site/)
  assert.match(textFor("downstream"), /TransitiveStill waiting on publish-the-site/)
  assert.ok(container.querySelector("a[href='#/attention?store=store-alpha&failure=a-small-failure']"))
  assert.doesNotMatch(container.textContent ?? "", /different-store-task/)
})

test("Overview opens independent ready work and copies exact recorded failure evidence", async (t) => {
  const savedClip = Object.getOwnPropertyDescriptor(navigator, "clipboard")
  let copied = ""
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: async (text: string) => { copied = text } },
  })
  t.after(() => {
    if (savedClip) Object.defineProperty(navigator, "clipboard", savedClip)
    else Reflect.deleteProperty(navigator, "clipboard")
  })
  const { container, unmount } = await render(<FeatureOverview data={graph} />)
  t.after(unmount)
  const copy = container.querySelector<HTMLButtonElement>("article button")
  assert.ok(copy)
  await act(async () => { copy.click() })
  assert.match(copied, /The guide exists but its navigation link returns 404\./)
  assert.match(copied, /Task finish 2026-01-01T09:08:00Z/)
  assert.match(copied, /Review recorded 2026-01-01T09:09:00Z/)
  assert.match(copied, /3 downstream tasks blocked[\s\S]*publish-the-site/)
  assert.match(copied, /http:\/\/localhost\/#\/features\/store-alpha\/repairs\?node=check-navigation&attempt=2/)
  assert.ok(container.querySelector("a[href='#/features/store-alpha?node=check-page-titles']"))
  assert.match(container.textContent ?? "", /Completed prerequisites · draft-the-pages/)
  assert.match(container.textContent ?? "", /Cancelled prerequisites count as satisfied · old-check/)
  assert.ok(container.querySelector("a[href='https://github.com/team/site/issues/22']"))
  assert.match(container.textContent ?? "", /No review attempt was recorded\./)
  assert.match(container.textContent ?? "", /Task startUnavailable/)
})

test("bare issue numbers use the checkout repository while explicit issue URLs keep their own repository", async (t) => {
  const { container, unmount } = await render(<FeatureOverview data={{ ...graph, github_repository: "actual/checkout" }} />)
  t.after(unmount)
  assert.ok(container.querySelector("a[href='https://github.com/team/site/issues/21']"))
  assert.ok(container.querySelector("a[href='https://github.com/actual/checkout/issues/22']"))
  assert.equal(container.querySelector("a[href='https://github.com/team/site/issues/22']"), null)
})

test("bare issue numbers stay text when their repository is unknown, even if evidence has another link", async (t) => {
  const { github_repository: _, ...legacyGraph } = graph
  const { container, unmount } = await render(<FeatureOverview data={legacyGraph} />)
  t.after(unmount)
  assert.match(container.textContent ?? "", /See issue #22/)
  assert.ok(container.querySelector("a[href='https://github.com/team/site/issues/21']"))
  assert.equal(container.querySelector("a[href$='/issues/22']"), null)
})
