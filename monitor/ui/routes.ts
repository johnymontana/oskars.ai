export type FeatureTab = "overview" | "graph" | "timeline" | "acceptance" | "repairs" | "query"

export interface Investigation {
  element?: string
  attempt?: number
  criterion?: string
  trace?: boolean
}

export function featureHref(storeRef: string, tab: FeatureTab = "graph", node?: string, context: Investigation = {}) {
  const path = "#/features/" + encodeURIComponent(storeRef) + (tab === "graph" ? "" : "/" + tab)
  const query = new URLSearchParams()
  if (node) query.set("node", node)
  if (context.element) query.set("element", context.element)
  if (context.attempt !== undefined) query.set("attempt", String(context.attempt))
  if (context.criterion) query.set("criterion", context.criterion)
  if (context.trace) query.set("trace", "1")
  return query.size ? path + "?" + query.toString() : path
}

export const inSampleWorkspace = () =>
  window.location.pathname === "/sample" || window.location.pathname.startsWith("/sample/")
