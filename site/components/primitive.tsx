'use client'

import { useRef, useState } from 'react'
import { Vaso } from 'vaso'
import { Spring, useFrame, useIdle } from '../lab/ui'

type Shape = { w: number; h: number; r: number }

// All on an 8px grid
const SHAPES: (Shape & { name: string })[] = [
  { name: 'Circle', w: 192, h: 192, r: 96 },
  { name: 'Square', w: 192, h: 192, r: 48 },
  { name: 'Capsule', w: 384, h: 128, r: 64 },
  { name: 'Bar', w: 576, h: 64, r: 24 },
  { name: 'Card', w: 320, h: 256, r: 48 },
]
const KEYS = ['w', 'h', 'r'] as const
const STAY = 2.6
const SMALLEST = 48

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))

/** The glass on its own, drawn like a specification: three numbers, and every shape there is */
export function Primitive() {
  const board = useRef<HTMLDivElement>(null)
  const idle = useIdle(board, 7000)
  const [shape, setShape] = useState<Shape>(SHAPES[0])
  const [chosen, setChosen] = useState(0)
  const state = useRef({
    target: SHAPES[0] as Shape,
    springs: { w: new Spring(192, 170, 20), h: new Spring(192, 170, 20), r: new Spring(96, 170, 24) },
    drag: null as null | 'size' | 'radius',
    last: 0,
    next: 0,
    chosen: 0,
  })

  const choose = (index: number) => {
    state.current.chosen = index
    state.current.target = SHAPES[index]
    setChosen(index)
  }

  useFrame(board, (t) => {
    const s = state.current
    const dt = Math.min(0.032, t - (s.last || t))
    s.last = t
    const still = idle.state.current.reduced
    if (idle.auto() && !s.drag && !still && !board.current!.contains(document.activeElement) && t > s.next) {
      if (s.next) choose((Math.max(0, s.chosen) + 1) % SHAPES.length)
      s.next = t + STAY
    }
    const room = board.current!.clientWidth - 48
    const w = Math.min(s.target.w, room)
    const target = { w, h: s.target.h, r: Math.min(s.target.r, w / 2, s.target.h / 2) }
    let moving = false
    for (const key of KEYS) {
      const spring = s.springs[key]
      spring.target = target[key]
      if (still || s.drag) {
        spring.value = spring.target
        spring.velocity = 0
      } else spring.step(dt)
      if (Math.abs(spring.value - spring.target) < 0.1 && Math.abs(spring.velocity) < 1) {
        spring.value = spring.target
        spring.velocity = 0
      }
      moving ||= spring.value !== shape[key]
    }
    if (moving) setShape({ w: s.springs.w.value, h: s.springs.h.value, r: s.springs.r.value })
  })

  const handle = (kind: 'size' | 'radius') => ({
    onPointerDown: (event: React.PointerEvent) => {
      event.currentTarget.setPointerCapture(event.pointerId)
      state.current.drag = kind
    },
    onPointerMove: (event: React.PointerEvent) => {
      const s = state.current
      if (s.drag !== kind) return
      const box = board.current!.getBoundingClientRect()
      // From the middle, which stays where it is
      const x = Math.abs(event.clientX - box.left - box.width / 2)
      const y = Math.abs(event.clientY - box.top - box.height / 2)
      const { w, h, r } = s.target
      if (kind === 'size') {
        const next = {
          w: clamp(Math.round(x / 4) * 8, SMALLEST, Math.floor((box.width - 48) / 8) * 8),
          h: clamp(Math.round(y / 4) * 8, SMALLEST, 320),
        }
        s.target = { ...next, r: Math.min(r, next.w / 2, next.h / 2) }
      } else s.target = { w, h, r: clamp(Math.round(w / 2 - x), 0, Math.min(w, h) / 2) }
      s.chosen = -1
      setChosen(-1)
    },
    onPointerUp: () => { state.current.drag = null },
    onPointerCancel: () => { state.current.drag = null },
  })

  const w = Math.max(1, shape.w)
  const h = Math.max(1, shape.h)
  const r = clamp(shape.r, 0, Math.min(w, h) / 2)
  const n = Math.round

  return (
    <div ref={board} className="sheet-board">
      <div className="sheet-line" aria-hidden />
      <Vaso aria-hidden width={w} height={h} radius={r} refraction={1.8} frost={0} dispersion={0.35} specular={1}
        style={{ position: 'absolute', left: '50%', top: '50%', width: w, height: h, marginLeft: -w / 2, marginTop: -h / 2 }} />
      {/* The construction: edges, axes and corners. 0, 0 is the middle of the glass */}
      <svg className="sheet-guides" aria-hidden>
        <g>
          <path className="axis" d="M-2000 0H2000M0 -2000V2000" />
          <path className="edge" d={`M-2000 ${-h / 2}H2000M-2000 ${h / 2}H2000M${-w / 2} -2000V2000M${w / 2} -2000V2000`} />
          {[-1, 1].flatMap((x) => [-1, 1].map((y) => <circle key={`${x}${y}`} cx={x * (w / 2 - r)} cy={y * (h / 2 - r)} r={r} />))}
        </g>
      </svg>
      <button type="button" tabIndex={-1} aria-hidden className="sheet-handle" style={{ transform: `translate(${w / 2}px, ${h / 2}px)`, cursor: 'nwse-resize' }} {...handle('size')} />
      <button type="button" tabIndex={-1} aria-hidden className="sheet-handle round" style={{ transform: `translate(${-w / 2 + r}px, ${-h / 2}px)`, cursor: 'ew-resize' }} {...handle('radius')} />
      <div className="sheet-shapes" role="group" aria-label="Shape">
        {SHAPES.map(({ name, w, h, r }, i) => (
          <button key={name} type="button" aria-label={name} aria-pressed={i === chosen} onClick={() => choose(i)}>
            <svg width="40" height="24" viewBox="-20 -12 40 24" aria-hidden>
              <rect x={-w / 32} y={-h / 32} width={w / 16} height={h / 16} rx={r / 16} />
            </svg>
          </button>
        ))}
      </div>
      <code className="sheet-code">
        {'<Vaso width={'}<b>{n(w)}</b>{'} height={'}<b>{n(h)}</b>{'} radius={'}<b>{n(r)}</b>{'} />'}
      </code>
    </div>
  )
}
