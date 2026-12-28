'use client'

import { useEffect, useRef, useState } from 'react'
import { DesignCanvas } from './design-canvas'
import { CodeBlock } from './code-block'
import { Disclosure } from './disclosure'
import { MaterialAnalysis } from './material-analysis'
import { clamp, finishes, geometry, initial, materialLink, optics, shapes, useMaterial, type Field, type Material, type Shape } from './material'

function Control({ material, field, value, reset, change, begin }: {
  material: Material; field: Field; value: number; reset: number; change: (n: number, start?: Material) => void; begin: () => void
}) {
  const { key, name, min, max, step, unit } = field
  const [draft, setDraft] = useState<string | null>(null)
  const drag = useRef({ x: 0, value, material })
  const dial = (e: React.PointerEvent) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const angle = Math.atan2(e.clientX - rect.left - rect.width / 2, rect.top + rect.height / 2 - e.clientY)
    change((Math.round(angle * 180 / Math.PI) + 360) % 360)
  }
  return (
    <div className="control" data-field={key}>
      <span className="scrub" title="Drag to adjust · Double-click to reset" onDoubleClick={() => change(reset)}
        onPointerDown={e => {
          begin()
          drag.current = { x: e.clientX, value, material }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={e => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
          change(drag.current.value + Math.round(e.clientX - drag.current.x) * step * (e.shiftKey ? 10 : 1), drag.current.material)
        }}>{key === 'light' ? 'Light' : name}</span>
      {key === 'light' && <span className="angle-dial" aria-hidden="true"
        style={{ transform: 'rotate(' + value + 'deg)' }}
        onPointerDown={e => { begin(); e.currentTarget.setPointerCapture(e.pointerId); dial(e) }}
        onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) dial(e) }} />}
      {key in finishes.Clear && key !== 'light' && <input type="range" min={min} max={max} step={step} value={value}
        aria-label={name} aria-valuetext={value + unit} onPointerDown={begin}
        onChange={e => change(e.target.valueAsNumber)}
        onKeyDown={e => {
          if (e.shiftKey && e.key.startsWith('Arrow')) {
            e.preventDefault()
            change(value + (['ArrowRight', 'ArrowUp'].includes(e.key) ? 10 : -10) * step)
          }
        }} />}
      <label className="numeric">
        <input aria-label={name + ' value'} type="number" min={min} max={max} step={step} value={draft ?? value}
          onFocus={e => e.currentTarget.select()}
          onChange={e => setDraft(e.target.value)}
          onBlur={() => {
            if (draft && Number.isFinite(Number(draft))) change(Number(draft))
            setDraft(null)
          }}
          onKeyDown={e => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') setDraft(null)
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault()
              const next = Number(draft || value) + step * (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1)
              setDraft(null)
              change(next)
            }
          }} />
        {unit}
      </label>
    </div>
  )
}

export function Inspector({ dark = false }: { dark?: boolean }) {
  const { value: m, past, future, change, begin, dispatch, isShared } = useMaterial()
  const [mode, setMode] = useState('Vaso')
  const [locked, setLocked] = useState(false)
  const [copied, setCopied] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const { width, height, radius, light, intensity, depth, dispersion, blur, shape } = m
  const active = Object.entries(finishes).find(([, f]) => optics.every(({ key }) => m[key] === f[key]))?.[0]
  const code = `import { Vaso } from 'vaso'

<Vaso radius={${radius}}
  style={{ width: ${width}, height: ${height} }}
  light={${light}} specular={${intensity / 100}}
  refraction={${depth}} dispersion={${dispersion}}
  frost={${blur}}
/>`

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(''), 1800)
    return () => clearTimeout(timer)
  }, [copied])

  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z' || e.altKey) return
      if ((e.target as HTMLElement).closest('input[type=number],input[type=text],textarea,[contenteditable]')) return
      const rect = root.current?.getBoundingClientRect()
      if (!rect || rect.bottom < 0 || rect.top > innerHeight) return
      e.preventDefault()
      dispatch(e.shiftKey ? 'redo' : 'undo')
      setMode('Vaso')
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])

  async function copy(action: 'agent' | 'link' | 'review') {
    const link = materialLink(m)
    const prompt = `Apply this ${shape.toLowerCase()} material to my React UI using Vaso (npm install vaso). Keep the existing content, interaction handlers and accessibility semantics. Use this preview as the reference for size and light direction. Match the Figma layer's layout if it differs.

${code}

Place the foreground above the glass and preserve the live backdrop behind it. Check legibility and the rim at actual size. Vaso depth controls refraction strength and differs from Figma depth. The material link excludes local images.
${link}`
    const review = `Review this liquid glass material for my design. Start from the Vaso parameters below. If I supply a screenshot or Figma reference, compare at the same size and against the same backdrop. Use any supplied Figma values as reference and distinguish observed differences from estimates.

${code}

Explain how the light, edge distortion, dispersion and frost affect this design. Check whether text and icons stay legible on the intended backdrop. Suggest which parameter to change first and in which direction, with a reason. Account for Figma's separate Depth and Splay controls when discussing differences.

Editable preview (the shared link includes parameters and position): ${link}`
    const text = { agent: prompt, link, review }[action]
    try {
      await navigator.clipboard.writeText(text)
      setCopied(action)
    } catch { window.prompt('Copy to clipboard', text) }
  }

  function dimensions({ width, height, radius }: Material, w: number, h: number) {
    if (locked) {
      const ratio = Math.abs(w - width) > Math.abs(h - height) ? w / width : h / height
      const factor = clamp(ratio, 32 / Math.min(width, height), 1200 / Math.max(width, height))
      w = width * factor
      h = height * factor
    }
    const round = radius >= Math.min(width, height) / 2
    return { width: w, height: h, radius: round ? Math.ceil(Math.min(w, h) / 2) : radius }
  }
  function control(field: Field) {
    const k = field.key
    return <Control material={m} key={k} field={field} value={m[k]} begin={begin}
      reset={k in shapes[shape] ? shapes[shape][k] : initial[k]}
      change={(n, start = m) => {
        if (k === 'width') change(dimensions(start, n, start.height))
        else if (k === 'height') change(dimensions(start, start.width, n))
        else change({ [k]: n })
        if (mode === 'Original' || (k in finishes.Clear && k !== 'blur')) setMode('Vaso')
      }} />
  }

  return (
    <div className="bench sheet" ref={root}>
      <DesignCanvas material={m} change={change} begin={begin} resize={dimensions} mode={mode} dark={dark} setMode={setMode} />
      <div className="tuning">
        <div className="inspector-head">
          <strong>Glass</strong>
          {(['undo', 'redo'] as const).map(action => (
            <button key={action} aria-label={action} title={action} disabled={!(action === 'undo' ? past : future).length}
              onClick={() => { dispatch(action); setMode('Vaso') }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" style={{ transform: action === 'redo' ? 'scaleX(-1)' : '' }}>
                <path d="M8 5 3 10l5 5M3 10h11a6 6 0 0 1 6 6v2" />
              </svg>
            </button>
          ))}
          <button onClick={() => { change(initial); setMode('Vaso'); setLocked(false) }}>Reset</button>
          <div className="preset">
            <select aria-label="Material preset" value={active ?? ''} onChange={e => { change(finishes[e.target.value]); setMode('Vaso') }}>
              {!active && <option value="" disabled>Custom</option>}
              {Object.keys(finishes).map(name => <option key={name}>{name}</option>)}
            </select>
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </div>
        </div>
        <div className="optics">
          <div className="lighting">{control(optics[0])}{control(optics[1])}</div>
          {optics.slice(2).map(control)}
        </div>
        <Disclosure label="Shape">
          <div className="shape-list">
            {(Object.keys(shapes) as Shape[]).map(name =>
              <button key={name} aria-pressed={name === shape} onClick={() => {
                change({ ...shapes[name], shape: name, x: 50, y: 50 })
                setMode('Vaso')
              }}>{name}</button>)}
          </div>
          <div className="dimensions">
            {control(geometry[0])}
            <button className="lock" aria-pressed={locked} aria-label="Lock aspect ratio" title="Lock aspect ratio" onClick={() => setLocked(!locked)}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <rect x="5" y="10" width="14" height="11" rx="3"/><path d={locked ? 'M8 10V7a4 4 0 0 1 8 0v3' : 'M8 10V7a4 4 0 0 1 8 0'}/>
              </svg>
            </button>
            {control(geometry[1])}
            {control(geometry[2])}
          </div>
        </Disclosure>
        <div className="exports">
          <button onClick={() => copy('agent')}>{copied === 'agent' ? 'Copied' : 'Copy for agent'}</button>
          <button onClick={() => copy('link')}>{copied === 'link' ? 'Link copied' : 'Share material'}</button>
        </div>
        <Disclosure label="React code"><CodeBlock filename="glass.tsx" code={code} /></Disclosure>
      </div>
      <MaterialAnalysis material={m} isShared={isShared} onCopy={() => copy('review')} copied={copied === 'review'} />
    </div>
  )
}
