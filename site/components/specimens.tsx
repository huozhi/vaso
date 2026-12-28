'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { Vaso, VasoGroup } from 'vaso'
import { Spring, useFrame, useIdle } from '../lab/ui'
import { highlight } from './code-block'
import { Selection } from './selection'

const Icon = ({ d }: { d: string }) => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
)
const GRID = 'M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z'
const LIST = 'M5 7h14M5 12h14M5 17h14'
const COLUMNS = 'M5 5h14v14H5zM12 5v14'

/** What every glass here shares. Only the shape and what it's laid over change */
const GLASS = { refraction: 1.8, frost: 0, dispersion: 0.35, specular: 1 } as const

// Each as short as it can be written. What's in them is what a page already has
const SOURCE = {
  Button: `<Vaso asChild pressable ripple radius={999}>
  <button onClick={add}>
    <PlusIcon />
  </button>
</Vaso>`,
  Switch: `<button role="switch" aria-checked={on}>
  <Vaso elastic radius={999} style={at} />
</button>`,
  Slider: `<div className="slider">
  <Vaso elastic radius={999} style={at} />
  <input type="range" />
</div>`,
  Tabs: `<div className="tabs">
  <Vaso elastic radius={999} style={at} />
  <button>Grid</button>
  <button>List</button>
  <button>Columns</button>
</div>`,
  Toolbar: `<VasoGroup smooth={30}>
  <Vaso radius={999}>
    <BackIcon /> <NextIcon />
  </Vaso>
  <Vaso asChild radius={999}>
    <button><SearchIcon /></button>
  </Vaso>
</VasoGroup>`,
  Lens: `<h1>Glass</h1>
<Vaso
  radius={999}
  refraction={1.5}
  style={{ width: 120, height: 120 }}
/>`,
  Selection: `const range = getSelection().getRangeAt(0)
const lines = [...range.getClientRects()]

<VasoGroup smooth={18}>
  {lines.map(({ x, y, width, height }) => (
    <Vaso key={y} radius={20} style={{ left: x, top: y, width, height }} />
  ))}
</VasoGroup>`,
}

/** One cell of the sheet: the thing in the middle, its name and the only prop that makes it different, which opens its code */
function Cell({ name, code, wide, children }: { name: keyof typeof SOURCE; code: string; wide?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <figure className={wide ? 'cell cell-wide' : 'cell'}>
      <div className="cell-view">
        <div className={wide ? 'cell-stage cell-page' : 'cell-stage'} inert={open}>{children}</div>
        <pre id={id} className="cell-source" data-open={open ? '' : undefined} inert={!open} tabIndex={open ? 0 : -1} aria-label={`${name} code`}><code>{highlight(SOURCE[name])}</code></pre>
      </div>
      <figcaption>
        <span>{name}</span>
        <button type="button" aria-expanded={open} aria-controls={id} aria-label={`${code}, ${name} code`} onClick={() => setOpen(!open)}>
          <code>{code}</code>
          <svg aria-hidden width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
      </figcaption>
    </figure>
  )
}

function Button() {
  const [on, setOn] = useState(false)
  return (
    <Vaso asChild pressable ripple radius={999} {...GLASS}>
      <button type="button" className="cell-button" aria-label="Add" aria-pressed={on} onClick={() => setOn(!on)}><Icon d="M12 4v16M4 12h16" /></button>
    </Vaso>
  )
}

function Switch() {
  const [on, setOn] = useState(true)
  return (
    <button type="button" role="switch" aria-label="Switch" aria-checked={on} className="cell-switch" onClick={() => setOn(!on)}>
      <i />
      <Vaso component="span" elastic radius={999} {...GLASS} className="cell-thumb" style={{ position: 'absolute' }} />
    </button>
  )
}

function Slider() {
  const [value, setValue] = useState(60)
  return (
    <div className="cell-slider" style={{ '--at': value / 100 } as React.CSSProperties}>
      <i />
      <Vaso aria-hidden elastic radius={999} {...GLASS} className="cell-thumb" style={{ position: 'absolute' }} />
      <input type="range" aria-label="Slider" min={0} max={100} value={value} onChange={(event) => setValue(event.target.valueAsNumber)} />
    </div>
  )
}

function Tabs() {
  const [at, setAt] = useState(0)
  return (
    <div className="cell-tabs" role="group" aria-label="View">
      <Vaso aria-hidden elastic radius={999} {...GLASS} className="cell-thumb" style={{ position: 'absolute', transform: `translateX(${at * 72}px)` }} />
      {[['Grid', GRID], ['List', LIST], ['Columns', COLUMNS]].map(([name, d], i) => (
        <button key={name} type="button" aria-label={name} aria-pressed={i === at} onClick={() => setAt(i)}><Icon d={d} /></button>
      ))}
    </div>
  )
}

function Toolbar() {
  const root = useRef<HTMLDivElement>(null)
  const idle = useIdle(root, 6000)
  const [apart, setApart] = useState(false)
  // Shows by itself that it comes apart, until someone does it
  useEffect(() => {
    const timer = setInterval(() => idle.auto() && !idle.state.current.reduced && setApart((now) => !now), 2400)
    return () => clearInterval(timer)
  }, [])
  return (
    <div ref={root}>
      <VasoGroup className="cell-toolbar" data-apart={apart ? '' : undefined} smooth={30} {...GLASS} refraction={1.4}>
        <Vaso radius={999} className="cell-bar" style={{ position: 'absolute' }}>
          <Icon d="M14 6l-6 6 6 6" /><Icon d="M10 6l6 6-6 6" />
        </Vaso>
        <Vaso asChild radius={999} style={{ position: 'absolute' }}>
          <button type="button" className="cell-split" aria-label="Split" aria-pressed={apart} onClick={() => setApart(!apart)}><Icon d="M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13zM15.500 15.500L20 20" /></button>
        </Vaso>
      </VasoGroup>
    </div>
  )
}

function Lens() {
  const root = useRef<HTMLDivElement>(null)
  const lens = useRef<HTMLElement>(null)
  const idle = useIdle(root, 1500)
  const at = useRef({ x: new Spring(0, 120, 17), y: new Spring(0, 120, 17), last: 0 })
  useFrame(root, (t) => {
    const { x, y } = at.current
    const dt = Math.min(0.032, t - (at.current.last || t))
    at.current.last = t
    if (idle.auto()) {
      x.target = idle.state.current.reduced ? 0 : Math.sin(t * 0.7) * 72
      y.target = 0
    }
    lens.current!.style.transform = `translate(${x.step(dt)}px, ${y.step(dt)}px)`
  })
  const follow = (event: React.PointerEvent) => {
    const box = root.current!.getBoundingClientRect()
    at.current.x.target = event.clientX - box.left - box.width / 2
    at.current.y.target = event.clientY - box.top - box.height / 2
  }
  return (
    <div ref={root} className="cell-lens" onPointerMove={follow} onPointerDown={follow}>
      <span aria-hidden>Glass</span>
      <Vaso ref={lens} aria-hidden radius={999} {...GLASS} refraction={1.5} style={{ position: 'absolute' }} />
    </div>
  )
}

/** Components, all made of the one glass, and then something no library has */
export function Specimens() {
  return (
    <div className="sheet-cells">
      <Cell name="Button" code="pressable"><Button /></Cell>
      <Cell name="Switch" code="elastic"><Switch /></Cell>
      <Cell name="Slider" code="elastic"><Slider /></Cell>
      <Cell name="Tabs" code="elastic"><Tabs /></Cell>
      <Cell name="Toolbar" code="<VasoGroup>"><Toolbar /></Cell>
      <Cell name="Lens" code="refraction"><Lens /></Cell>
      <Cell wide name="Selection" code="smooth"><Selection /></Cell>
    </div>
  )
}
