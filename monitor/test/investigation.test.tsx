import assert from "node:assert/strict"
import { test } from "node:test"
import { GRAPH } from "./fixtures.ts"
import { act, render } from "./helpers.tsx"
import { featureHref } from "../ui/routes.ts"
import { App } from "../ui/App.tsx"
import { blockingPaths } from "../ui/TaskTrace.tsx"
import type { GraphNode } from "../src/graph.ts"

test("a task, input and output can be inspected and restored from history or a copied link", async (t) => {
  const base = "#/features/store-alpha"
  window.history.replaceState(null, "", base + "?node=b-use")
  const { container, unmount } = await render(<App pollInterval={60_000} />)
  t.after(async () => {
    await unmount()
    window.history.replaceState(null, "", "/#/")
  })
  const panel = () => container.querySelector<HTMLElement>(".node-panel")
  const button = (text: string) => {
    const target = [...(panel()?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find((btn) => btn.textContent === text)
    assert.ok(target, text)
    return target
  }
  const traverse = (direction: "back" | "forward") => act(async () => {
    const restored = new Promise<void>((resolve) => window.addEventListener("hashchange", () => resolve(), { once: true }))
    window.history[direction]()
    await restored
  })
  await act(async () => button("Trace dependencies").click())
  assert.match(window.location.hash, /trace=1/)
  await act(async () => button("value").click())
  const input = "Field:b-use:input:value"
  const output = "Field:a-impl:output:value"
  assert.equal(panel()?.getAttribute("aria-label"), "element " + input)
  const copied = window.location.hash
  await act(async () => button("FROM a-impl output value").click())
  await act(async () => button("a-impl output value").click())
  assert.equal(panel()?.getAttribute("aria-label"), "element " + output)
  assert.match(panel()?.textContent ?? "", /21/)
  await traverse("back")
  assert.equal(panel()?.querySelector("h2")?.textContent, "FROM")
  await traverse("forward")
  assert.equal(panel()?.getAttribute("aria-label"), "element " + output)
  await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })) })
  assert.equal(panel(), null)
  assert.equal(window.location.hash, base)

  window.history.replaceState(null, "", copied)
  const reopened = await render(<App pollInterval={60_000} />)
  t.after(reopened.unmount)
  assert.equal(reopened.container.querySelector(".node-panel")?.getAttribute("aria-label"), "element " + input)
})

test("missing task and element deep links provide recovery", async (t) => {
  t.after(() => window.history.replaceState(null, "", "/#/"))
  for (const href of [featureHref("store-alpha", "graph", "missing"), featureHref("store-alpha", "graph", undefined, { element: "Field:gone" })]) {
    window.history.replaceState(null, "", href)
    const { container, unmount } = await render(<App pollInterval={60_000} />)
    try {
      assert.match(container.querySelector(".node-panel")?.textContent ?? "", /no longer in this graph/)
      assert.ok(container.querySelector(".node-panel a[href='#/features/store-alpha']"))
    } finally {
      await unmount()
    }
  }
})

test("a trace shows a shortest path to each outstanding failed ancestor", () => {
  const task = (slug: string, status: string, depends_on: string[]): GraphNode =>
    ({ ...GRAPH.nodes[0], slug, status, depends_on }) as GraphNode
  const publish = task("publish", "blocked", ["test", "docs", "past"])
  const tasks = [publish, task("test", "blocked", ["compile"]), task("docs", "failed", ["compile"]),
    task("compile", "failed", []), task("past", "completed", ["retired"]), task("retired", "failed", [])]
  assert.deepEqual(blockingPaths(publish, new Map(tasks.map((n) => [n.slug, n]))), [
    ["publish", "docs"], ["publish", "test", "compile"],
  ])
})
