'use client'

import { useState } from 'react'
import { Vaso, VasoGroup } from 'vaso'
import sheet from '../spec/sheet.json'

const boxOf = (id: string) => {
  const [left, top, width, height] = sheet.cases.find((item) => item.id === id)!.box
  return { position: 'absolute', left, top, width, height, borderRadius: 24 } as const
}

/**
 * Every kind of glass over one busy backdrop. validation/sheet.mjs photographs it and drives its motion from outside,
 * by moving, pressing and closing the elements marked with `data-spec-case`, so any implementation can build the same one
 */
export function SpecSheet() {
  const [away, setAway] = useState(false)
  const [open, setOpen] = useState(true)
  const member = { width: 160, height: 60, borderRadius: 30 }
  const dot = { width: 60, height: 60, borderRadius: '50%' }
  return (
    <div className="spec-sheet" data-spec-sheet="" style={{ width: sheet.width, height: sheet.height }}>
      <div style={{ position: 'absolute', inset: 0, background: sheet.backdrop }} />
      <Vaso data-spec-case="control" variant="control" style={boxOf('control')}>control</Vaso>
      <Vaso data-spec-case="panel" variant="panel" style={boxOf('panel')}>panel</Vaso>
      <Vaso data-spec-case="lens-percent" variant="lens" style={{ ...boxOf('lens-percent'), borderRadius: '50%' }} />
      <Vaso data-spec-case="lens-pixels" variant="lens" style={{ ...boxOf('lens-pixels'), borderRadius: 60 }} />
      <Vaso data-spec-case="tint" variant="control" tint="rgb(0 90 255 / 0.35)" style={boxOf('tint')}>tint</Vaso>
      <Vaso data-spec-case="tone-dark" variant="control" tone="dark" style={boxOf('tone-dark')}>tone dark</Vaso>
      <Vaso data-spec-case="tone-light" variant="control" tone="light" style={boxOf('tone-light')}>tone light</Vaso>
      <Vaso data-spec-case="as-child" asChild variant="control" pressable style={boxOf('as-child')}>
        <button type="button">asChild</button>
      </Vaso>
      <Vaso data-spec-case="own-box" variant="control" style={{ ...boxOf('own-box'), background: 'rgb(255 0 0 / 0.4)', border: '3px solid lime' }}>own box</Vaso>
      <Vaso data-spec-case="button" component="button" variant="control" pressable style={boxOf('button')}>button</Vaso>
      <VasoGroup variant="control" tint="rgb(0 90 255 / 0.35)" smooth={30} data-spec-case="group-tint" style={{ ...boxOf('group-tint'), display: 'flex', gap: 8 }}>
        <Vaso data-spec-press="" pressable ripple style={member}>press me</Vaso>
        <Vaso pressable ripple style={dot} />
      </VasoGroup>
      <VasoGroup variant="control" tone="dark" smooth={30} data-spec-case="group-dark" style={{ ...boxOf('group-dark'), display: 'flex', gap: 8 }}>
        <Vaso style={member}>group</Vaso>
        <Vaso style={dot} />
      </VasoGroup>
      <Vaso
        data-spec-case="elastic"
        asChild
        elastic
        variant="control"
        style={{ ...boxOf('elastic'), borderRadius: 26, transform: away ? 'translateX(640px)' : undefined, transition: 'transform 0.6s cubic-bezier(0.3, 0, 0.2, 1)' }}
      >
        <button type="button" onClick={() => setAway(!away)}>move me</button>
      </Vaso>
      <Vaso data-spec-case="appear" asChild appear data-state={open ? 'open' : 'closed'} variant="control" style={boxOf('appear')}>
        <button type="button" onClick={() => setOpen(!open)}>{open ? 'close me' : 'open me'}</button>
      </Vaso>
    </div>
  )
}
