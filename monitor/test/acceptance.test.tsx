import assert from "node:assert/strict"
import { test } from "node:test"
import { GRAPH } from "./fixtures.ts"
import { act, render } from "./helpers.tsx"
import { dom } from "./setup.ts"
import { AcceptanceTab } from "../ui/AcceptanceTab.tsx"
import { RepairsTab } from "../ui/RepairsTab.tsx"

test("acceptance reports status, latest verdict and evidence separately for each covering task", async () => {
  const [implemented, waiting] = GRAPH.nodes
  assert.ok(implemented && waiting)
  const nodes = [
    { ...implemented, reviews: [...implemented.reviews].reverse() },
    waiting,
    { ...waiting, slug: "failed-task", status: "failed" },
  ]
  const acceptance = [
    { id: "a-4", text: "Validate the output", covered_by: [implemented.slug, waiting.slug, "failed-task"] },
    { id: "a-5", text: "Verify the metadata", covered_by: [] },
  ]
  const { container, unmount } = await render(
    <AcceptanceTab nodes={nodes} acceptance={acceptance} storeId={GRAPH.store_id} criterion="a-4" />,
  )
  assert.match(container.textContent ?? "", /Covered criteria 1 of 2 · Outstanding tasks 1 · Failed tasks 1/)
  assert.match(container.textContent ?? "", /uncovered/)
  const criterion = container.querySelector('[data-current="true"]')
  assert.ok(criterion?.querySelector('[data-status="completed"]'))
  assert.ok(criterion?.querySelector('[data-status="frontier"]'))
  const review = criterion?.querySelector<HTMLAnchorElement>('a[href*="/repairs"]')
  assert.equal(review?.textContent?.trim(), "Latest review · pass · attempt 2")
  assert.equal(review?.getAttribute("href"), "#/features/store-alpha/repairs?node=a-impl&attempt=2")
  assert.match(criterion?.textContent ?? "", /No review recorded/)
  assert.match(criterion?.querySelector("details")?.textContent ?? "", /build green/)
  assert.match(criterion?.querySelector("details")?.textContent ?? "", /Recorded outputs.*21/)
  await unmount()
})

test("returning to a criterion restores focus to the evidence link", async () => {
  const base = "#/features/store-alpha/acceptance"
  const props = { nodes: GRAPH.nodes, acceptance: GRAPH.acceptance, storeId: GRAPH.store_id }
  window.history.replaceState(null, "", base)
  const first = await render(<AcceptanceTab {...props} />)
  try {
    const link = first.container.querySelector<HTMLAnchorElement>('a[href*="/repairs"]')
    assert.ok(link)
    await act(async () => {
      // Prevent default after the component handler has saved its origin.
      document.addEventListener("click", (event) => event.preventDefault(), { once: true })
      link.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true }))
    })
    assert.equal(window.location.hash, base + "?criterion=a1")
    const previous = window.history.state
    window.history.pushState(null, "", link.href)
    await new Promise<void>((resolve) => {
      window.addEventListener("popstate", () => resolve(), { once: true })
      window.history.back()
    })
    assert.equal(window.location.hash, base + "?criterion=a1")
    assert.deepEqual(window.history.state, previous)
    const returned = await render(<AcceptanceTab {...props} criterion="a1" />)
    try {
      assert.equal(document.activeElement, returned.container.querySelector('a[href*="/repairs"]'))
    } finally {
      await returned.unmount()
    }
  } finally {
    await first.unmount()
    window.history.replaceState(null, "", "/")
  }
})

test("review history selects the exact attempt and recovers from missing evidence", async () => {
  const exact = await render(<RepairsTab nodes={GRAPH.nodes} storeId={GRAPH.store_id} task="a-impl" attempt={1} />)
  assert.match(exact.container.textContent ?? "", /build red/)
  assert.doesNotMatch(exact.container.textContent ?? "", /build green/)
  assert.match(exact.container.querySelector("time")?.getAttribute("datetime") ?? "", /2026-01-01T00:11/)
  await exact.unmount()

  const missing = await render(<RepairsTab nodes={GRAPH.nodes} storeId={GRAPH.store_id} task="a-impl" attempt={8} />)
  assert.equal(missing.container.querySelector("a")?.getAttribute("href"), "#/features/store-alpha/repairs?node=a-impl")
  assert.match(missing.container.textContent ?? "", /This review attempt is no longer available/)
  assert.equal(document.activeElement, missing.container.querySelector("a"))
  await missing.unmount()
})
