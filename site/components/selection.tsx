'use client'

import { useEffect, useRef } from 'react'
import { Vaso, VasoGroup } from 'vaso'
import { Spring, useFrame, useIdle } from '../lab/ui'

const TEXT = 'Bring two drops of water close and the surface between them thins, bends and gives way.'
const PHRASES = ['two drops of water', 'close and the surface between them', 'bends and gives way']
/** Seconds from one word to the next, and for a whole phrase */
const WORD = 0.16
const STAY = 3.6
/** More than the text has lines on the narrowest phone */
const LINES = 8
const KEYS = ['x', 'y', 'w', 'h'] as const

/** What the text plays by itself: each phrase selected word by word, like someone dragging over it */
function played(phrase: number, since: number): [number, number] {
  const start = TEXT.indexOf(PHRASES[phrase])
  const words = PHRASES[phrase].split(' ')
  return [start, start + words.slice(0, 1 + Math.floor(since / WORD)).join(' ').length]
}

/** The page's own text selection, in glass: one piece for each line, and the group makes them one */
export function Selection() {
  const root = useRef<HTMLDivElement>(null)
  const text = useRef<HTMLParagraphElement>(null)
  const group = useRef<HTMLElement>(null)
  const pieces = useRef<(HTMLElement | null)[]>([])
  const idle = useIdle(root, 5000)
  const state = useRef({
    selected: null as [number, number] | null,
    phrase: 0,
    began: 0,
    last: 0,
    lines: Array.from({ length: LINES }, () => ({ on: false, x: new Spring(0, 260, 28), y: new Spring(0, 260, 28), w: new Spring(0, 260, 28), h: new Spring(0, 260, 28) })),
  })

  useEffect(() => {
    const read = () => {
      const node = text.current!.firstChild!
      const selection = getSelection()
      const range = selection?.rangeCount && !selection.isCollapsed ? selection.getRangeAt(0) : null
      if (range?.intersectsNode(node)) {
        const from = range.startContainer === node ? range.startOffset : 0
        const to = range.endContainer === node ? range.endOffset : TEXT.length
        if (to > from) state.current.selected = [from, to]
      } else if (state.current.selected) {
        state.current.selected = null
        idle.touch()
      }
    }
    document.addEventListener('selectionchange', read)
    return () => document.removeEventListener('selectionchange', read)
  }, [])

  const range = useRef<[number, number]>([0, 0])
  useFrame(root, (t) => {
    const s = state.current
    const still = idle.state.current.reduced
    const dt = Math.min(0.032, t - (s.last || t))
    s.last = t
    s.began ||= t
    if (s.selected) range.current = s.selected
    else if (still) range.current = played(0, Infinity)
    else if (idle.auto()) {
      if (t - s.began > STAY) {
        s.phrase = (s.phrase + 1) % PHRASES.length
        s.began = t
      }
      range.current = played(s.phrase, t - s.began)
    }

    const base = group.current!.getBoundingClientRect()
    const box = text.current!.getBoundingClientRect()
    const pitch = parseFloat(getComputedStyle(text.current!).lineHeight)
    const found = document.createRange()
    found.setStart(text.current!.firstChild!, range.current[0])
    found.setEnd(text.current!.firstChild!, range.current[1])
    const targets: ({ x: number; y: number; w: number; h: number } | undefined)[] = []
    for (const rect of found.getClientRects()) {
      const line = Math.floor((rect.top + rect.height / 2 - box.top) / pitch)
      if (rect.width > 1) targets[line] ??= { x: rect.left - base.left - 10, y: box.top - base.top + line * pitch + 1, w: rect.width + 20, h: pitch - 2 }
    }

    s.lines.forEach((line, i) => {
      const target = targets[i]
      if (target && !line.on) {
        // A new line grows from the side the selection comes from
        const fromEnd = !!targets[i + 1] && s.lines[i + 1]?.on
        line.x.value = fromEnd ? target.x + target.w : target.x
        line.y.value = target.y
        line.w.value = 0
        line.h.value = target.h
      }
      if (target) for (const key of KEYS) line[key].target = target[key]
      else if (line.on) {
        line.x.target = line.x.value + line.w.value / 2
        line.y.target = line.y.value + line.h.value / 2
        line.w.target = line.h.target = 0
      }
      line.on = !!target
      for (const key of KEYS) {
        if (still) line[key].value = line[key].target
        else line[key].step(dt)
      }
      const piece = pieces.current[i]
      if (!piece) return
      const gone = line.w.value < 1 || line.h.value < 1
      const next = {
        display: gone ? 'none' : '',
        width: `${Math.max(0, line.w.value).toFixed(1)}px`,
        height: `${Math.max(0, line.h.value).toFixed(1)}px`,
        transform: `translate(${line.x.value.toFixed(1)}px, ${line.y.value.toFixed(1)}px)`,
      }
      for (const key in next) if (piece.style[key] !== next[key]) piece.style[key] = next[key]
    })
  })

  return (
    <div ref={root} className="cell-selection">
      <p ref={text}>{TEXT}</p>
      {/* A group draws up to 64px around itself. Kept inside the cell, Safari and Firefox only copy the cell */}
      <VasoGroup ref={group} aria-hidden smooth={18} refraction={1.1} frost={0} dispersion={0.35} specular={1} style={{ position: 'absolute', inset: 64, pointerEvents: 'none' }}>
        {Array.from({ length: LINES }, (_, i) => (
          <Vaso key={i} ref={(piece: HTMLElement | null) => { pieces.current[i] = piece }} radius={20} style={{ position: 'absolute', left: 0, top: 0, display: 'none' }} />
        ))}
      </VasoGroup>
    </div>
  )
}
