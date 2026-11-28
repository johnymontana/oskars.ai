export function recordedTime(value: string | null | undefined): number | null {
  if (!value) return null
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) ? timestamp : null
}

export function EvidenceTime({ value }: { value: string | null | undefined }) {
  const timestamp = recordedTime(value)
  if (timestamp === null) return <span className="text-dim">time unavailable</span>
  const iso = value?.endsWith("Z") ? value : new Date(timestamp).toISOString()
  return <time dateTime={iso} className="mono">{iso.replace("T", " ").replace(/Z$/, " UTC")}</time>
}
