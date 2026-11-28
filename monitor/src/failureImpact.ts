interface WaitingTask {
  node: string
  state: string
  waiting_on: readonly string[]
}

interface FailureRank {
  blocked_count: number
  node: string
  project: string
  feature: string
  store_id: string
}

const compareText = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0

export function compareFailures(a: FailureRank, b: FailureRank): number {
  return b.blocked_count - a.blocked_count ||
    compareText(a.node, b.node) || compareText(a.project, b.project) ||
    compareText(a.feature, b.feature) || compareText(a.store_id, b.store_id)
}

// Return the distinct blocked descendants of each failure, even when paths overlap.
export function blockedByFailure(tasks: readonly WaitingTask[]): Map<string, string[]> {
  const dependents = new Map<string, WaitingTask[]>()
  for (const task of tasks) {
    // A completed, cancelled or already-running task does not pass on a dependency wait.
    if (task.state !== "blocked" && task.state !== "failed") continue
    for (const dependency of task.waiting_on) {
      const waiting = dependents.get(dependency) ?? []
      waiting.push(task)
      dependents.set(dependency, waiting)
    }
  }

  const impact = new Map<string, string[]>()
  for (const task of tasks) {
    if (task.state !== "failed") continue
    const visited = new Set([task.node])
    const pending = [...(dependents.get(task.node) ?? [])]
    const blocked: string[] = []
    while (pending.length) {
      const next = pending.pop()!
      if (visited.has(next.node)) continue
      visited.add(next.node)
      if (next.state === "blocked") blocked.push(next.node)
      for (const dependent of dependents.get(next.node) ?? []) pending.push(dependent)
    }
    impact.set(task.node, blocked.sort(compareText))
  }
  return impact
}

interface GraphTask {
  slug: string
  status: string
  depends_on: readonly string[]
}

export function graphFailureImpact(nodes: readonly GraphTask[]): Map<string, string[]> {
  const states = new Map(nodes.map((node) => [node.slug, node.status]))
  return blockedByFailure(nodes.map((node) => ({
    node: node.slug,
    state: node.status,
    waiting_on: node.depends_on.filter((dependency) => {
      const status = states.get(dependency)
      return status !== "completed" && status !== "cancelled"
    }),
  })))
}

export function dependencyImpact(task: WaitingTask, failure: string) {
  const direct = task.waiting_on.includes(failure)
  const remaining = task.waiting_on.filter((dependency) => dependency !== failure)
  return { direct, remaining, wouldBeReady: task.state === "blocked" && direct && remaining.length === 0 }
}
