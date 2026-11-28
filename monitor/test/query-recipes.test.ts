import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { test } from "node:test"
import { discoverStores } from "../src/discover.ts"
import { queryStore } from "../src/query.ts"
import { createSampleWorkspace } from "../src/sample.ts"
import { QUERY_RECIPES } from "../ui/queryRecipes.ts"

const hasRelate = spawnSync("relate", ["--version"], { stdio: "ignore" }).status === 0

test("query recipes distinguish stored status, readiness, review evidence and lineage in the real sample store", {
  skip: !hasRelate,
}, async (t) => {
  const workspace = await createSampleWorkspace()
  t.after(workspace.dispose)
  const [store] = await discoverStores(workspace.config.roots, workspace.config.project)
  assert.ok(store)

  const example = await queryStore(store.db, QUERY_RECIPES.example.cypher)
  assert.deepEqual(example.filter((row) => row.stored_status === "pending"), [
    { node: "check-page-titles", stored_status: "pending" },
    { node: "publish-the-site", stored_status: "pending" },
  ])

  const readiness = await queryStore(store.db, QUERY_RECIPES.readiness.cypher)
  assert.deepEqual(readiness, [
    { task: "check-page-titles", readiness: "ready", waiting_on: [] },
    { task: "publish-the-site", readiness: "waiting", waiting_on: ["check-navigation"] },
  ])

  const failures = await queryStore(store.db, QUERY_RECIPES.latestFailure.cypher)
  assert.deepEqual(failures, [{
    task: "check-navigation",
    attempt: 1,
    failed_criteria: ["Getting started links to an outdated page address."],
    checklist: ["The guide exists but its navigation link returns 404."],
    reviewed_at: "2026-01-01T09:09:00Z",
  }])

  const lineage = await queryStore(store.db, QUERY_RECIPES.lineage.cypher)
  assert.deepEqual(lineage.find((row) => row.task === "check-navigation"), {
    task: "check-navigation",
    input: "pages",
    producer: "draft-the-pages",
    output: "pages",
    value: ["index.md", "getting-started.md"],
  })
})
