import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react"
import type NVL from "@neo4j-nvl/base"
import type { GraphDetail, GraphNode } from "../src/graph.ts"
import { fetchKnowledge, fetchStoreGraph } from "./api.ts"
import { ElementPanel } from "./ElementPanel.tsx"
import { FailureEvidence } from "./FailureEvidence.tsx"
import { NodePanel } from "./NodePanel.tsx"
import { RefreshNotice } from "./RefreshNotice.tsx"
import { featureHref, type Investigation } from "./routes.ts"
import { StatusChip } from "./StatusChip.tsx"
import { StoreGraphExplorer } from "./StoreGraphExplorer.tsx"
import { TaskTrace } from "./TaskTrace.tsx"
import { usePoll } from "./usePoll.ts"

type Selection = Investigation & { node?: string }

export function GraphWorkspace({ data, node, context, onNavigate, pollInterval, nvlRef }: {
  data: GraphDetail
  node?: string
  context: Investigation
  onNavigate?: (store: string, node?: string, context?: Investigation) => void
  pollInterval: number
  nvlRef?: RefObject<NVL | null>
}) {
  const storeId = data.store_id
  const { data: graph, error, updatedAt } = usePoll((signal) => fetchStoreGraph(storeId, signal), pollInterval, storeId)
  const knowledge = usePoll(fetchKnowledge, pollInterval, storeId)
  const [local, setLocal] = useState<Selection>({ ...context, node })
  const selection = onNavigate ? { ...context, node } : local
  const origin = useRef<HTMLButtonElement | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const section = useRef<HTMLDivElement>(null)
  const requestedFocus = useRef(false)
  const selected = data.nodes.find((task) => task.slug === selection.node)
  const taskElement = selected && graph?.nodes.find((n) => n.labels.includes("GbuildNode") && n.properties.slug === selected.slug)
  const element = selection.element && (graph?.nodes.find((n) => n.id === selection.element) ?? graph?.rels.find((r) => r.id === selection.element))
  const isOpen = Boolean(selection.element || selection.node)

  function navigate(next: Selection, button?: HTMLButtonElement) {
    if (button && !button.closest(".node-panel")) origin.current = button
    requestedFocus.current = Boolean(next.node || next.element)
    if (onNavigate) onNavigate(storeId, next.node, next)
    else setLocal(next)
  }
  function close() {
    navigate({})
    const target = origin.current?.isConnected ? origin.current : section.current?.querySelector<HTMLInputElement>(".graph-element-list input")
    target?.focus()
  }
  useEffect(() => {
    if (!isOpen) return
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close()
    }
    document.addEventListener("keydown", handleKey)
    return () => document.removeEventListener("keydown", handleKey)
  })
  useLayoutEffect(() => {
    if (requestedFocus.current && heading.current) {
      heading.current.focus()
      requestedFocus.current = false
    }
  })

  function inspect(id: string, button?: HTMLButtonElement) {
    const target = graph?.nodes.find((n) => n.id === id && n.labels.includes("GbuildNode"))
    const next = target ? { node: String(target.properties.slug) } : { element: id }
    navigate({ ...next, trace: selection.trace }, button)
  }

  const status = new Map(data.nodes.map((n) => [n.slug, n.status]))
  const relatedTasks = new Set(selected ? [selected.slug, ...selected.depends_on] : [])
  for (const field of selected?.inputs ?? []) {
    const producer = field.from?.split(".output.", 1)[0]
    if (producer) relatedTasks.add(producer)
  }
  const relevant = (entry: { store_id: string; by_node: string }) => entry.store_id === storeId && relatedTasks.has(entry.by_node)
  const waves = new Map<number, GraphNode[]>()
  for (const task of data.nodes) {
    const group = waves.get(task.wave) ?? []
    group.push(task)
    waves.set(task.wave, group)
  }
  const missing = selection.node && !selected || selection.element && graph && !element
  const back = window.history.state?.previousSelection && onNavigate
    ? <button type="button" onClick={() => window.history.back()}>← Previous selection</button>
    : null
  return (
    <div ref={section}>
      <p className="text-dim">{data.nodes.length ? "Waves group tasks by dependency depth. Select a task to trace its prerequisites or inspect its evidence." : "This feature has no planned tasks."}</p>
      <RefreshNotice error={error} updatedAt={updatedAt} />
      <div className={"investigation-workspace" + (isOpen ? " inspecting" : "")}>
        {graph ? (
          <StoreGraphExplorer graph={graph} statusBySlug={status} selectedId={taskElement?.id ?? selection.element}
            trace={selection.trace === true} onNodeClick={inspect} onRelClick={inspect} onCanvasDoubleClick={close} nvlRef={nvlRef} />
        ) : !error && <p className="state state-loading">Loading graph…</p>}
        {selected && <NodePanel key={selected.slug} node={selected} storeId={storeId}
          notes={(knowledge.data?.notes ?? []).filter(relevant)} symbols={(knowledge.data?.symbols ?? []).filter(relevant)}
          onClose={close} headingRef={heading} back={back} graph={graph} taskId={taskElement?.id}
          inspectField={(id) => navigate({ element: id, trace: true })}>
          {selected.status === "failed" && <FailureEvidence data={data} node={selected} />}
          <TaskTrace data={data} task={selected} tracing={Boolean(selection.trace)}
            onTraceTask={(slug, button) => navigate({ node: slug, trace: true }, button)} />
          <RefreshNotice error={knowledge.error} updatedAt={knowledge.updatedAt} />
        </NodePanel>}
        {element && graph && <ElementPanel key={element.id} element={element} graph={graph} headingRef={heading} back={back}
          onClose={close} onInspectRelationship={inspect} onInspectEndpoint={inspect} />}
        {missing && <aside className="node-panel" role="status">This selection is no longer in this graph. <a href={featureHref(storeId)}>Return to the graph</a></aside>}
      </div>
      {[...waves.entries()].sort(([a], [b]) => a - b).map(([wave, tasks]) => (
        <section key={wave}><h2>wave {wave}</h2><ul className="wave-list">
          {tasks.map((task) => <li key={task.slug}><button type="button" onClick={(event) => navigate({ node: task.slug }, event.currentTarget)}>
            <span className="mono">{task.slug}</span> <StatusChip status={task.status} />
          </button></li>)}
        </ul></section>
      ))}
    </div>
  )
}
