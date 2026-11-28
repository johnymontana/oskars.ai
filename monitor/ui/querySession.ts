import type { QueryResult } from "./api.ts"
import { inSampleWorkspace } from "./routes.ts"

export type QueryRun = { cypher: string; finishedAt: string } & (
  { result: QueryResult; error?: never } |
  { result?: never; error: string }
)

export const querySessionKey = (storeId: string) =>
  `gbuild-monitor/query/${inSampleWorkspace() ? "sample" : "projects"}/${encodeURIComponent(storeId)}`

// Keep a small fallback for tabs where the browser denies session storage
// or its quota is full. Results retain the server's row and byte limits.
const fallback = new Map<string, string>()
const read = (key: string) => {
  try {
    return fallback.get(key) ?? window.sessionStorage.getItem(key)
  } catch {
    return fallback.get(key) ?? null
  }
}
const write = (key: string, value: string) => {
  try {
    window.sessionStorage.setItem(key, value)
    fallback.delete(key)
  } catch {
    fallback.delete(key)
    fallback.set(key, value)
    if (fallback.size > 8) {
      const oldest = fallback.keys().next().value
      if (oldest !== undefined) fallback.delete(oldest)
    }
  }
}

export const readQueryDraft = (key: string) => read(`${key}/draft`) ?? ""
export const saveQueryDraft = (key: string, draft: string) => write(`${key}/draft`, draft)

export function readQueryRun(key: string): QueryRun | null {
  const saved = read(`${key}/run`)
  if (!saved) return null
  try {
    const run = JSON.parse(saved) as QueryRun | null
    if (!run || typeof run.cypher !== "string" || typeof run.finishedAt !== "string" ||
      !Number.isFinite(Date.parse(run.finishedAt))) return null
    return (Array.isArray(run.result?.rows) || typeof run.error === "string") ? run : null
  } catch {
    return null
  }
}
export const saveQueryRun = (key: string, run: QueryRun) => write(`${key}/run`, JSON.stringify(run))
