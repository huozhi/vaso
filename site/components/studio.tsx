'use client'

import { useEffect, useState } from 'react'
import { Vaso, VasoGroup } from 'vaso'

const integrationPrompt = `Apply Vaso liquid glass to the existing component I name or select. Inspect the project and its layout first. If I haven't specified a target, suggest up to three components where the live backdrop would make glass useful, then ask which one to change.

Use the project's package manager to add vaso if needed (npm install vaso). Follow the API reference at https://vaso-react.vercel.app/llms.txt. Use Vaso as the surface for the selected component. Preserve its layout, content, event handlers, focus behavior, and accessibility semantics.

Keep text and icons sharp above the glass and retain the backdrop underneath. If I provide a shared material link, use its parameters as a starting point and adapt the size to the existing component. Verify readability and interaction at desktop and mobile sizes, including light and dark themes where supported.`

function CopyPill({ text, className = '', children }: { text: string; className?: string; children: React.ReactNode }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1800)
    return () => clearTimeout(timer)
  }, [copied])

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      window.prompt('Copy', text)
    }
  }
  return (
    <button className={`install ${className}`} onClick={copy}>
      {children}
      <svg aria-hidden width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
        <rect x="8" y="8" width="13" height="13" rx="3"/><path d="M15 5V4a2 2 0 0 0-2-2H5a3 3 0 0 0-3 3v8a2 2 0 0 0 2 2h1"/>
      </svg>
      <small role="status">{copied && 'Copied'}</small>
    </button>
  )
}

/** The two ways to start: by hand, or with an agent */
export function GetVaso() {
  return (
    <div className="get-vaso">
      <CopyPill className="install-line" text="npm install vaso"><code>npm install vaso</code></CopyPill>
      <CopyPill text={integrationPrompt}>Copy agent prompt</CopyPill>
    </div>
  )
}

export function MergeGlass({ gap, setGap }: { gap: number; setGap: (gap: number) => void }) {
  return (
    <div className="merge-demo">
      <div className="merge-pattern" aria-hidden />
      <VasoGroup smooth={36} refraction={1.2} specular={1} dispersion={false} frost={0}
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 166 }}>
        <Vaso radius={999} style={{ width: 112, height: 112 }} />
        <Vaso radius={999} style={{ width: 80, height: 80, marginLeft: gap }} />
      </VasoGroup>
      <label>Gap
        <input type="range" min={-48} max={76} value={gap} onChange={e => setGap(e.target.valueAsNumber)} />
        <output>{gap} px</output>
      </label>
    </div>
  )
}
