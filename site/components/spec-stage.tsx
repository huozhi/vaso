'use client'

import { useRef, useState } from 'react'
import { Vaso } from 'vaso'

export const GLASSES = ['vaso-control', 'vaso-lens', 'css-blur'] as const
export const BACKDROPS = ['photo', 'text', 'stripes', 'edge', 'flat', 'ramp', 'blank'] as const
export type GlassId = (typeof GLASSES)[number]
export type BackdropId = (typeof BACKDROPS)[number]

const WIDTH = 240
const HEIGHT = 120

const PATTERNS: Partial<Record<BackdropId, string>> = {
  stripes: 'repeating-linear-gradient(105deg, #1d2b3a 0 3px, #f3efe6 3px 9px)',
  edge: 'linear-gradient(90deg, #111 50%, #fafafa 50%)',
  flat: '#8aa0b5',
  // One gray per position, over the glass and 40 px around it, like the ramp validation/spec.mjs measures with
  ramp: `linear-gradient(90deg, #000 calc(50% - ${WIDTH / 2 + 40}px), #fff calc(50% + ${WIDTH / 2 + 40}px))`,
}

function Backdrop({ id }: { id: BackdropId }) {
  if (id === 'photo') return <img src="/flower.jpg" alt="" draggable={false} />
  if (id === 'text') {
    return (
      <div className="spec-text">
        <p>Light bends where glass is curved and passes straight through where it is flat.</p>
        <p>
          So the middle of a good glass leaves this text in place, and only its rim pulls the letters out of line. If a
          word shows up twice, or the lines jump where the glass begins, something is wrong. Drag the glass across a line
          and follow a single letter: it should slide into the rim, stretch, and settle again on the inside.
        </p>
      </div>
    )
  }
  return PATTERNS[id] ? <div style={{ background: PATTERNS[id] }} /> : null
}

/**
 * One glass over one backdrop, marked up the way validation/spec.mjs expects of any page it tests. The runner replaces
 * the backdrop's children, so nothing here renders into them again
 */
export function SpecStage({ glass, backdrop }: { glass: GlassId; backdrop: BackdropId }) {
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const drag = useRef<{ x: number; y: number } | null>(null)
  const place = {
    position: 'absolute',
    left: `calc(50% - ${WIDTH / 2}px)`,
    top: `calc(50% - ${HEIGHT / 2}px)`,
    width: WIDTH,
    height: HEIGHT,
    borderRadius: 40,
    transform: offset.x || offset.y ? `translate(${offset.x}px, ${offset.y}px)` : undefined,
  } as const
  const props = {
    'data-spec-glass': '',
    className: 'spec-glass',
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId)
      drag.current = { x: event.clientX - offset.x, y: event.clientY - offset.y }
    },
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
      if (drag.current) setOffset({ x: event.clientX - drag.current.x, y: event.clientY - drag.current.y })
    },
    onPointerUp: () => (drag.current = null),
    onPointerCancel: () => (drag.current = null),
  }
  const label = <span data-spec-content="">Now playing</span>
  return (
    <div className="spec-stage">
      <div className="spec-backdrop" data-spec-backdrop="">
        <Backdrop id={backdrop} />
      </div>
      {glass === 'css-blur' ? (
        <div {...props} style={{ ...place, backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', background: 'rgb(255 255 255 / 0.15)', color: '#000' }}>
          {label}
        </div>
      ) : glass === 'vaso-lens' ? (
        <Vaso {...props} key="lens" variant="lens" style={place} />
      ) : (
        <Vaso {...props} key="control" variant="control" tone="dark" style={place}>
          {label}
        </Vaso>
      )}
    </div>
  )
}
