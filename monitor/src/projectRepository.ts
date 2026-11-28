import { execFile } from "node:child_process"
import { realpath } from "node:fs/promises"
import { isAbsolute } from "node:path"
import { promisify } from "node:util"

const exec = promisify(execFile)

export function githubRepositoryFromRemote(remote: string): string | undefined {
  const value = remote.trim()
  if (/\s/.test(value)) return undefined

  const scp = /^(?:[A-Za-z0-9_.-]+@)?github\.com:(\/?[^:]+)$/i.exec(value)
  let path: string
  if (scp) {
    path = scp[1]!
  } else {
    if (!/^(https|ssh):\/\//i.test(value)) return undefined
    try {
      const url = new URL(value)
      if (url.search || url.hash) return undefined
      const host = url.hostname.toLowerCase()
      if (url.protocol === "https:") {
        if (host !== "github.com" || url.port) return undefined
      } else if (host === "github.com") {
        if (url.port && url.port !== "22") return undefined
      } else if (host !== "ssh.github.com" || url.port !== "443") {
        return undefined
      }
      path = url.pathname
    } catch {
      return undefined
    }
  }

  const segments = /^\/?([A-Za-z0-9][A-Za-z0-9-]*)\/([A-Za-z0-9_.-]+)\/?$/.exec(path)
  if (!segments) return undefined
  const repository = segments[2]!.replace(/\.git$/i, "")
  if (!repository || repository === "." || repository === "..") return undefined
  return `${segments[1]}/${repository}`.toLowerCase()
}

export async function readProjectGithubRepository(project: string): Promise<string | undefined> {
  if (!isAbsolute(project)) return undefined

  const env = { ...process.env }
  // A monitor launched from a Git hook can inherit a different checkout.
  for (const key of ["GIT_DIR", "GIT_COMMON_DIR", "GIT_WORK_TREE", "GIT_CONFIG"]) delete env[key]
  const git = (...args: string[]) => exec("git", ["-C", project, ...args], { env, timeout: 2000, maxBuffer: 16 * 1024 })

  try {
    const [{ stdout: toplevel }, checkout] = await Promise.all([git("rev-parse", "--show-toplevel"), realpath(project)])
    if (await realpath(toplevel.replace(/\r?\n$/, "")) !== checkout) return undefined

    const { stdout } = await git("config", "--local", "--no-includes", "--null", "--get-all", "remote.origin.url")
    const repositories = new Set(stdout.split("\0").slice(0, -1).map(githubRepositoryFromRemote))
    return repositories.size === 1 ? repositories.values().next().value : undefined
  } catch {
    // Older stores and the sample can be inspected without a project checkout or origin.
    return undefined
  }
}
