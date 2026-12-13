'use client'

import { useEffect, useRef, useState } from 'react'
import { Vaso, VasoGroup } from 'vaso'
import { supportsBackdropRefraction } from 'vaso/core'

const integrationPrompt = `Apply Vaso liquid glass to the existing component I name or select. Inspect the project and its layout first. If I haven't specified a target, suggest up to three components where the live backdrop would make glass useful, then ask which one to change.

Use the project's package manager to add vaso if needed (npm install vaso). Follow the API reference at https://vaso-react.vercel.app/llms.txt. Use Vaso as the surface for the selected component. Preserve its layout, content, event handlers, focus behavior, and accessibility semantics.

Keep text and icons sharp above the glass and retain the backdrop underneath. If I provide a shared material link, use its parameters as a starting point and adapt the size to the existing component. Verify readability and interaction at desktop and mobile sizes, including light and dark themes where supported.`

export function CopyAgentPrompt() {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1800)
    return () => clearTimeout(timer)
  }, [copied])

  async function copy() {
    try {
      await navigator.clipboard.writeText(integrationPrompt)
      setCopied(true)
    } catch {
      window.prompt('Copy agent prompt', integrationPrompt)
    }
  }
  return (
    <button className="install" onClick={copy}>
      Copy agent prompt
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
        <rect x="8" y="8" width="13" height="13" rx="3"/><path d="M15 5V4a2 2 0 0 0-2-2H5a3 3 0 0 0-3 3v8a2 2 0 0 0 2 2h1"/>
      </svg>
      <small role="status">{copied && 'Copied'}</small>
    </button>
  )
}

export function Scene({ children }: { children: React.ReactNode }) {
  const group = useRef<HTMLElement>(null)

  useEffect(() => {
    // Rebuilding and filtering the backdrop copy on every geometry change
    // is too costly for an ambient full-width animation.
    if (!supportsBackdropRefraction()) return

    const root = group.current!
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const lenses = Array.from(root.querySelectorAll<HTMLElement>('.lens'))
    let animations: Animation[] = []
    let visible = false

    function drift() {
      // Both paths meet near the wordmark, then drift to opposite sides.
      const offset = () => Math.random() * 8 - 4
      const path = [[35, 58, 49, 42], [29, 42, 67, 55], [47, 40, 56, 49],
        [66, 54, 30, 44], [57, 48, 44, 44], [35, 58, 49, 42]]
      const duration = 18000 + Math.random() * 4000
      animations = lenses.map((lens, index) => lens.animate(path.map((pair, i) => {
        const jitter = () => i && i < path.length - 1 ? offset() : 0
        const x = pair[index * 2] + jitter()
        const y = pair[index * 2 + 1] + jitter()
        return { transform: `translate(calc(${x}cqw - 50%), calc(${y}cqh - 50%))`, easing: 'ease-in-out' }
      }), { duration }))
      animations[0].onfinish = () => { if (visible && !motion.matches) drift() }
    }

    function sync() {
      if (motion.matches) {
        animations.forEach(a => a.cancel())
        animations = []
      } else if (!visible) animations.forEach(a => a.pause())
      else if (!animations.length) drift()
      else animations.forEach(a => a.play())
    }
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync() })
    observer.observe(root)
    motion.addEventListener('change', sync)
    return () => {
      observer.disconnect()
      motion.removeEventListener('change', sync)
      animations.forEach(a => a.cancel())
    }
  }, [])

  return (
    <div className="scene">
      <img className="landscape" src="/alpine.jpg" fetchPriority="high" alt="" draggable={false} />
      <div className="word" aria-hidden>vaso</div>
      <VasoGroup ref={group} className="lenses" aria-hidden smooth={42} depth={0.75} specular={1} dispersion={false} blur={0} overflow={0}>
        <Vaso style={{ position: 'absolute' }} className="lens" radius={999} />
        <Vaso style={{ position: 'absolute' }} className="lens" radius={999} />
      </VasoGroup>
      <div className="scene-theme">{children}</div>
    </div>
  )
}

export function MergeGlass({ gap, setGap }: { gap: number; setGap: (gap: number) => void }) {
  return (
    <div className="merge-demo">
      <div className="merge-pattern" aria-hidden />
      <VasoGroup smooth={36} depth={1.2} specular={1} dispersion={false} blur={0}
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
