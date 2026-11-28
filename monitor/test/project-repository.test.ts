import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import { mkdir, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { discoverStores } from "../src/discover.ts"
import { graphDetail } from "../src/graph.ts"
import { githubRepositoryFromRemote, readProjectGithubRepository } from "../src/projectRepository.ts"
import { createSampleWorkspace } from "../src/sample.ts"

test("recognizes ordinary GitHub origins and discards userinfo", () => {
  for (const value of [
    "https://GitHub.com/Org/Repo.git",
    "https://fixture-user:fixture-token@github.com/Org/Repo.git",
    "ssh://git@GITHUB.COM:22/Org/Repo.git",
    "ssh://git@ssh.github.com:443/Org/Repo.git",
    "git@github.com:Org/Repo.git",
    "github.com:Org/Repo",
  ]) {
    assert.equal(githubRepositoryFromRemote(value), "org/repo")
  }
  for (const value of [
    "https://github.com.example.net/Org/Repo.git",
    "https://github.com@elsewhere.example/Org/Repo.git",
    "https://github.com:8080/Org/Repo.git",
    "https://github.com/Org/Repo/issues/1",
    "git@bitbucket.org:Org/Repo.git",
    "/local/path/repo.git",
    "git@github.com:Org/Repo.git\nhttps://github.com/Other/Repo.git",
  ]) {
    assert.equal(githubRepositoryFromRemote(value), undefined)
  }
})

test("reads only an identified checkout's unambiguous local origin", async (t) => {
  const project = await mkdtemp(join(tmpdir(), "monitor-project-origin-"))
  t.after(() => rm(project, { recursive: true, force: true }))
  const git = (...args: string[]) => execFileSync("git", ["-C", project, ...args])
  git("init", "--quiet")
  assert.equal(await readProjectGithubRepository(project), undefined)
  git("config", "--local", "remote.origin.url", "https://fixture-user:fixture-token@github.com/Actual/Checkout.git")
  assert.equal(await readProjectGithubRepository(project), "actual/checkout")
  const nested = join(project, "not-a-checkout")
  await mkdir(nested)
  assert.equal(await readProjectGithubRepository(nested), undefined)
  git("config", "--local", "--add", "remote.origin.url", "git@github.com:Other/Checkout.git")
  assert.equal(await readProjectGithubRepository(project), undefined)
  assert.equal(await readProjectGithubRepository("Sample workspace"), undefined)
})

test("graph detail carries the repository slug without the recorded remote", {
  skip: spawnSync("relate", ["--version"]).status !== 0,
}, async (t) => {
  const project = await mkdtemp(join(tmpdir(), "monitor-graph-origin-"))
  t.after(() => rm(project, { recursive: true, force: true }))
  const git = (...args: string[]) => execFileSync("git", ["-C", project, ...args])
  git("init", "--quiet")
  git("config", "--local", "remote.origin.url", "https://fixture-user:fixture-token@github.com/Actual/Checkout.git")

  const sample = await createSampleWorkspace()
  t.after(sample.dispose)
  const [store] = await discoverStores(sample.config.roots, sample.config.project)
  assert.ok(store)
  const detail = await graphDetail({ ...store, project })
  assert.equal(detail.github_repository, "actual/checkout")
  assert.doesNotMatch(JSON.stringify(detail), /fixture-token|fixture-user/)
  assert.equal((await graphDetail(store)).github_repository, undefined)
})
