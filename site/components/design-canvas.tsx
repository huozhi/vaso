'use client'

import { useEffect, useRef, useState } from 'react'
import { Vaso } from 'vaso'
import { clamp, normalize, type Material } from './material'

type Props = {
  material: Material
  begin: () => void
  change: (patch: Partial<Material>) => void
  resize: (start: Material, width: number, height: number) => Pick<Material, 'width' | 'height' | 'radius'>
  mode: string
  dark: boolean
  setMode: (next: string) => void
}

function useBackdrop() {
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const request = useRef(0)
  async function load(file?: File) {
    if (!file) return
    const id = ++request.current
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Choose a PNG, JPEG or WebP image.')
      return
    }
    const next = URL.createObjectURL(file)
    const image = new Image()
    image.src = next
    try {
      await image.decode()
      if (request.current !== id) return URL.revokeObjectURL(next)
      setUrl(next)
      setError('')
      document.getElementById('playground')?.scrollIntoView()
    } catch {
      URL.revokeObjectURL(next)
      if (request.current === id) setError('Could not open this image. Try another export.')
    }
  }
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input, textarea, [contenteditable]')) return
      const image = Array.from(e.clipboardData?.files ?? []).find(f => f.type.startsWith('image/'))
      if (image) { e.preventDefault(); load(image) }
    }
    window.addEventListener('paste', paste)
    return () => { request.current++; window.removeEventListener('paste', paste) }
  }, [])
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  return { url, load, error, clear: () => { request.current++; setUrl(''); setError('') } }
}

// Estimate from the image beneath the lens. The filtered browser backdrop isn't readable from canvas.
function useContrast(image: HTMLImageElement | null, local: boolean, w: number, h: number, x: number, y: number, width: number, height: number) {
  const [hint, setHint] = useState({ light: true, ratio: 0 })
  useEffect(() => {
    if (!image?.naturalWidth || !w || !h) return
    const timer = setTimeout(() => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 16
      const ctx = canvas.getContext('2d')!
      const scale = (local ? Math.min : Math.max)(w / image.naturalWidth, h / image.naturalHeight)
      const iw = image.naturalWidth * scale, ih = image.naturalHeight * scale
      ctx.fillStyle = '#e9e9e6'
      ctx.fillRect(0, 0, 16, 16)
      ctx.scale(16 / width, 16 / height)
      ctx.drawImage(image, (w - iw) / 2 - x, (h - ih) / 2 - y, iw, ih)
      const pixels = ctx.getImageData(0, 0, 16, 16).data
      const linear = (v: number) => v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4
      const levels: number[] = []
      for (let i = 0; i < pixels.length; i += 4) {
        levels.push(0.2126 * linear(pixels[i]) + 0.7152 * linear(pixels[i + 1]) + 0.0722 * linear(pixels[i + 2]))
      }
      levels.sort((a, b) => a - b)
      // Compare the harder tenth of the sampled background for each ink color.
      const white = 1.05 / (levels[230] + 0.05)
      const black = (levels[25] + 0.05) / 0.05
      setHint({ light: white > black, ratio: Math.max(black, white) })
    }, 100)
    return () => clearTimeout(timer)
  }, [image, local, w, h, x, y, width, height])
  return hint
}

export function DesignCanvas({ material: m, begin, change, resize, mode, dark, setMode }: Props) {
  const backdrop = useBackdrop()
  const board = dark ? '/board-dark.svg' : '/board.svg'
  const file = useRef<HTMLInputElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const [image, setImage] = useState<HTMLImageElement | null>(null)
  const [over, setOver] = useState(false)
  const [{ w, h }, size] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const observer = new ResizeObserver(([{ contentRect }]) => size({ w: contentRect.width, h: contentRect.height }))
    observer.observe(stage.current!)
    return () => observer.disconnect()
  }, [])
  const scale = w && h ? Math.min(1, (w - 32) / m.width, (h - 32) / m.height) : 1
  const width = m.width * scale, height = m.height * scale
  const left = (w - width) * m.x / 100, top = (h - height) * m.y / 100
  const radius = m.radius * scale
  const hint = useContrast(image, !!backdrop.url, w, h, left, top, width, height)
  const drag = useRef({ x: 0, y: 0, left, top, width, height, scale, start: m, resizing: false })
  const label = { Lens: '', Panel: '', Button: 'Continue', 'Tab bar': 'Home    Search    Library', Toolbar: '−     100%     +' }[m.shape]

  return (
    <div className="design-canvas">
      <div className="sample" ref={stage} data-over={over || undefined}
        onDragOver={e => { e.preventDefault(); setOver(true) }}
        onDragLeave={e => { if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) setOver(false) }}
        onDrop={e => { e.preventDefault(); setOver(false); backdrop.load(e.dataTransfer.files[0]) }}>
        <img key={backdrop.url || board} src={backdrop.url || board} alt="" draggable={false}
          className={backdrop.url ? 'local-image' : ''} onLoad={e => setImage(e.currentTarget)} />
        {mode !== 'Original' && (
          <div className="movable" tabIndex={0} role="group" aria-label="Glass preview. Drag or use arrow keys to move."
            style={{ left, top, width, height, borderRadius: radius }}
            onPointerDown={e => {
              if (!e.isPrimary || e.button !== 0) return
              begin()
              e.currentTarget.setPointerCapture(e.pointerId)
              drag.current = { x: e.clientX, y: e.clientY, left, top, width, height, scale, start: m, resizing: (e.target as HTMLElement).closest('.resize-grip') !== null }
            }}
            onPointerMove={e => {
              if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
              const d = drag.current
              const dx = e.clientX - d.x, dy = e.clientY - d.y
              if (d.resizing) {
                const next = normalize({ ...d.start, ...resize(d.start, (d.width + dx) / d.scale, (d.height + dy) / d.scale) })
                const zoom = Math.min(1, (w - 32) / next.width, (h - 32) / next.height)
                change({ ...next, x: d.left * 100 / (w - next.width * zoom), y: d.top * 100 / (h - next.height * zoom) })
              } else {
                change({ x: (d.left + dx) * 100 / (w - width), y: (d.top + dy) * 100 / (h - height) })
              }
            }}
            onKeyDown={e => {
              const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
              if (!dir) return
              e.preventDefault()
              const step = e.shiftKey ? 10 : 1
              change({ x: m.x + dir[0] * step, y: m.y + dir[1] * step })
            }}>
            {mode === 'Vaso'
              ? <Vaso style={{ width, height }} radius={radius} light={m.light} specular={m.intensity / 100}
                  refraction={m.depth} dispersion={m.dispersion} frost={m.blur} />
              : <div className="css-blur" style={{ borderRadius: radius, backdropFilter: 'blur(' + m.blur + 'px)' }} />}
            {label && <span className="sample-text" style={{ color: hint.light ? 'white' : 'black', fontSize: clamp(width / label.length * 1.4, 8, 16) }}>{label}</span>}
            <span className="resize-grip" title="Drag to resize" />
          </div>
        )}
        {over && <div className="drop-note">Drop your design here</div>}
      </div>
      <div className="canvas-actions">
        <input ref={file} hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={e => {
          backdrop.load(e.target.files?.[0])
          e.target.value = ''
        }} />
        <button className="image-open" onClick={() => file.current?.click()}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.5"/><path d="m4 18 5-4 3 2 5-6 4 5"/>
          </svg>
          {backdrop.url ? 'Replace image' : 'Choose image'}
        </button>
        {backdrop.url && <button onClick={backdrop.clear}>Remove</button>}
        <div className="compare">
          {['Original', 'CSS blur', 'Vaso'].map(name =>
            <button key={name} aria-pressed={name === mode} onClick={() => setMode(name)}>{name}</button>)}
        </div>
      </div>
      <div className="canvas-hint" role="status">{backdrop.error || (backdrop.url
        ? 'Local preview only. Shared links exclude your image.'
        : 'Drop or paste a design here. Images stay on this device.')}</div>
      {backdrop.url && mode !== 'Original' && hint.ratio > 0 && <div className="canvas-hint">
        {scale < 1 && 'Preview at ' + Math.round(scale * 100) + '% · '}
        Background estimate · {hint.light ? 'White' : 'Black'} text {hint.ratio.toFixed(1)}:1
        {hint.ratio < 4.5 && ' · Try a more uniform area'}
      </div>}
    </div>
  )
}
