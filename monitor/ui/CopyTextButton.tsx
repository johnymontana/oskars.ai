import { useState } from "react"

export function CopyTextButton({
  label,
  text,
  accessibleLabel,
}: {
  label: string
  text: () => string
  accessibleLabel?: string
}) {
  const [copied, setCopied] = useState<boolean | null>(null)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text())
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <>
      <button type="button" className="monitor-action" aria-label={accessibleLabel} onClick={() => void copy()}>
        {label}
      </button>
      {copied !== null && <span role="status" className="text-dim">{copied ? "Copied" : "Clipboard unavailable"}</span>}
    </>
  )
}
