// Render tests for the query tab: the Cypher console rendering rows as a
// table, node/rel rows also rendering an NVL graph, and server rejections —
// against a mocked fetch.
// Runs in jsdom (no vite needed):  node --import tsx --test monitor/test/query.test.tsx
import assert from "node:assert/strict"
import { beforeEach, describe, test } from "node:test"
import { dom } from "./setup.ts"
import "./fixtures.ts"
import { act, render } from "./helpers.tsx"
import { QUERY_RECIPES } from "../ui/queryRecipes.ts"

const { App } = await import("../ui/App.tsx")
const { QueryTab } = await import("../ui/QueryTab.tsx")

const goto = async (hash: string) => {
  window.history.replaceState(null, "", hash)
  await act(async () => { window.dispatchEvent(new dom.window.Event("hashchange")) })
}

const button = (container: HTMLElement, label: string) => {
  const element = [...container.querySelectorAll("button")].find((candidate) => candidate.textContent?.trim() === label)
  assert.ok(element, "missing button " + label)
  return act(async () => { element.click() })
}

const edit = (container: HTMLElement, draft: string) => {
  const editor = container.querySelector("textarea")
  assert.ok(editor)
  const setValue = Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, "value")?.set
  assert.ok(setValue)
  setValue.call(editor, draft)
  return act(async () => { editor.dispatchEvent(new dom.window.Event("input", { bubbles: true })) })
}

describe("query tab", () => {
  beforeEach(() => {
    window.sessionStorage.clear()
    window.history.replaceState(null, "", "/")
  })

  test("Cypher console renders rows as a table, node/rel rows also render an NVL graph, rejections show the error", async () => {
    const { container, unmount } = await render(<App pollInterval={60_000} />)
    const goto = async (hash: string) => {
      window.location.hash = hash
      await act(async () => {
        window.dispatchEvent(new dom.window.Event("hashchange"))
      })
    }
    await goto("#/features/alpha/query")
    const tabBar = container.querySelector(".tab-bar")
    assert.ok(tabBar?.querySelector("a[href='#/features/store-alpha/query']"), "tab bar links to the query tab")
    assert.equal(container.querySelector(".tab-bar a[aria-current='page']")?.textContent, "Query")
    assert.ok(!container.querySelector("#NVL_interactive-wrapper"), "query tab does not mount the dependency graph")

    const form = container.querySelector(".query-console form")
    const editor = container.querySelector("textarea[aria-label='Cypher']")
    assert.ok(form && editor, "query tab renders a Cypher editor form")
    const setValue = Object.getOwnPropertyDescriptor((dom.window as any).HTMLTextAreaElement.prototype, "value")!.set!
    const submit = async (cypher: string) => {
      setValue.call(editor, cypher)
      await act(async () => {
        editor.dispatchEvent(new dom.window.Event("input", { bubbles: true }))
        form.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true }))
      })
      // flush the fetch and the state update it resolves into
      await act(async () => {})
    }

    // Scalar rows render as a table with the row keys as columns.
    await submit("RETURN nodes")
    const table = container.querySelector("table.query-results")
    assert.ok(table, "returned rows render as a table")
    assert.deepEqual(
      [...table.querySelectorAll("th")].map((h) => h.textContent),
      ["slug", "status"],
      "table columns come from the row keys",
    )
    const tableText = table.textContent ?? ""
    for (const expected of ["a-impl", "completed", "b-use", "frontier"]) {
      assert.ok(tableText.includes(expected), `results table should contain ${JSON.stringify(expected)}`)
    }
    assert.ok(!container.querySelector("#NVL_interactive-wrapper"), "scalar-only rows do not render a graph")

    // Rows with node/rel values render the table and an NVL graph.
    await submit("MATCH (n)-[r]->(m) RETURN n, r, m")
    const graphTable = container.querySelector("table.query-results")
    assert.ok(graphTable?.textContent?.includes("DEPENDS_ON"), "node/rel rows still render in the table")
    assert.ok(container.querySelector("#NVL_interactive-wrapper"), "node/rel rows also render an NVL graph")
    assert.ok(container.querySelector("canvas"), "the result graph draws into a canvas")

    // A rejected statement renders the server's error message.
    await submit("BROKEN CYPHER")
    const alert = container.querySelector("[role='alert']")
    assert.ok(alert, "a rejected statement renders an alert")
    assert.ok(
      alert.textContent?.includes("Variable `nope` not defined"),
      "the alert carries the server's error message",
    )
    assert.ok(!container.querySelector("table.query-results"), "a failed query clears the previous results")
    await unmount()
    window.location.hash = ""
  })

  test("loads the starter query, names the store and distinguishes exact and truncated results", async () => {
    const initialFetch = globalThis.fetch
    let truncated = false
    let cypher = ""
    globalThis.fetch = async (path, init) => {
      assert.equal(path, "/api/features/store-alpha/query")
      cypher = JSON.parse(String(init?.body)).cypher
      const rows = Array.from({ length: 500 }, (_, node) => ({ node }))
      return Response.json({ rows, truncated, limit: 500 })
    }
    const { container, unmount } = await render(<QueryTab storeId="store-alpha" project="/repo/project-one" feature="alpha" />)
    try {
      assert.match(container.textContent ?? "", /Read-only Cypher for alpha in \/repo\/project-one/)
      const example = container.querySelector<HTMLButtonElement>("button[type=button]")
      const run = container.querySelector<HTMLButtonElement>("button[type=submit]")
      assert.ok(example && run)
      assert.ok(run.disabled, "the editor requires a query")
      await act(async () => example.click())
      assert.match(container.querySelector("textarea")?.value ?? "", /MATCH \(n:GbuildNode\).*LIMIT 20/)
      await act(async () => run.click())
      assert.match(cypher, /GbuildNode/)
      assert.equal(container.querySelector("[role=status]")?.textContent, "500 rows")

      truncated = true
      await act(async () => run.click())
      assert.equal(container.querySelector("[role=status]")?.textContent, "Showing the first 500 rows")
    } finally {
      await unmount()
      globalThis.fetch = initialFetch
    }
  })

  test("sample query investigation survives Timeline and retains the draft, executed query and result timestamp", async (t) => {
    window.history.replaceState(null, "", "/sample#/features/store-alpha/query")
    const fetch = globalThis.fetch
    const submissions: string[] = []
    t.mock.method(globalThis, "fetch", async (path: RequestInfo | URL, init?: RequestInit) => {
      if (path === "/sample/api/features/store-alpha/query") {
        submissions.push(JSON.parse(String(init?.body)).cypher)
        return Response.json({ rows: [{ task: "check-navigation", checklist: ["Navigation returns 404."] }], truncated: false, limit: 500 })
      }
      return fetch(String(path).replace(/^\/sample/, ""), init)
    })
    const { container, unmount } = await render(<App pollInterval={60_000} />)
    t.after(unmount)

    await button(container, "Latest failure")
    assert.equal(submissions.length, 0, "loading a recipe only changes the draft")
    assert.equal(container.querySelector("textarea")?.value, QUERY_RECIPES.latestFailure.cypher)
    await button(container, "run query")
    const queryTime = container.querySelector<HTMLTimeElement>(".query-last-run time")?.dateTime
    assert.ok(queryTime)
    await edit(container, "RETURN 'unfinished draft'")

    await goto("#/features/store-alpha/timeline")
    assert.equal(container.querySelector("textarea"), null)
    await goto("#/features/store-alpha/query")
    assert.equal(container.querySelector("textarea")?.value, "RETURN 'unfinished draft'")
    assert.equal(container.querySelector(".query-last-run pre")?.textContent, QUERY_RECIPES.latestFailure.cypher)
    assert.equal(container.querySelector<HTMLTimeElement>(".query-last-run time")?.dateTime, queryTime)
    assert.match(container.querySelector(".query-results")?.textContent ?? "", /check-navigation.*404/)
    assert.deepEqual(submissions, [QUERY_RECIPES.latestFailure.cypher])
  })

  test("sample and projects keep separate drafts and executions even with the same store ID", async (t) => {
    const submissions: string[] = []
    t.mock.method(globalThis, "fetch", async (path: RequestInfo | URL) => {
      submissions.push(String(path))
      return Response.json({ rows: [], truncated: false, limit: 500 })
    })
    const open = () => render(<QueryTab storeId="same-id" project="Example" feature="Example" />)
    window.history.replaceState(null, "", "/sample#/features/same-id/query")
    const sample = await open()
    try {
      await edit(sample.container, "RETURN 'sample draft'")
      await button(sample.container, "run query")
      assert.match(sample.container.textContent ?? "", /no rows returned/)
    } finally {
      await sample.unmount()
    }

    window.history.replaceState(null, "", "/#/features/same-id/query")
    const project = await open()
    try {
      assert.equal(project.container.querySelector("textarea")?.value, "")
      assert.equal(project.container.querySelector(".query-last-run"), null)
      await edit(project.container, "RETURN 'project draft'")
    } finally {
      await project.unmount()
    }

    window.history.replaceState(null, "", "/sample#/features/same-id/query")
    const back = await open()
    t.after(back.unmount)
    assert.equal(back.container.querySelector("textarea")?.value, "RETURN 'sample draft'")
    assert.match(back.container.textContent ?? "", /no rows returned/)
    assert.deepEqual(submissions, ["/sample/api/features/same-id/query"])
  })

  test("copies only the returned results as table or JSON", async (t) => {
    const rows = [{ task: "a\tb", evidence: "line\n2" }, { task: "c", evidence: null }]
    t.mock.method(globalThis, "fetch", async () => Response.json({ rows, truncated: false, limit: 500 }))
    const copies: string[] = []
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (value: string) => { copies.push(value) } },
    })
    t.after(() => { Reflect.deleteProperty(navigator, "clipboard") })
    const { container, unmount } = await render(<QueryTab storeId="store-alpha" project="Example" feature="Example" />)
    t.after(unmount)
    await button(container, "Load example")
    await button(container, "run query")
    await button(container, "Copy table")
    await button(container, "Copy JSON")
    assert.equal(copies[0], 'task\tevidence\n"a\tb"\t"line\n2"\nc\tnull')
    assert.deepEqual(JSON.parse(copies[1] as string), rows)
  })

})
