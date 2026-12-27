'use client'

import { useRef, useState } from 'react'
import { Vaso } from 'vaso'
import { CodeBlock } from '../components/code-block'
import { SiteFooter } from '../components/site-footer'
import source from '../public/spec.mjs' with { type: 'text' }

import '../styles/globals.css'
import '../styles/page.css'
import '../styles/studio.css'
import '../styles/spec.css'

// Written once, in the test itself
const RULES = [...source.matchAll(/id: '(\w+)', rule: '([^']+)'/g)]

const RUN = `curl -O https://vaso-react.vercel.app/spec.mjs
node spec.mjs http://localhost:3000`

const MARK = `<div data-spec-backdrop />
<Glass data-spec-glass>
  <button data-spec-content>Play</button>
</Glass>`

// Marked up like any page the test runs on, so `node spec.mjs <this page>` tests Vaso
function Stage() {
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const drag = useRef<{ x: number; y: number } | null>(null)
  return (
    <div className="spec-stage">
      <div className="spec-backdrop" data-spec-backdrop="">
        <img src="/flower.jpg" alt="" draggable={false} />
      </div>
      <Vaso
        data-spec-glass=""
        className="spec-glass"
        variant="clear"
        tone="dark"
        style={{
          position: 'absolute',
          left: 'round(50% - 120px, 1px)',
          top: 150,
          width: 240,
          height: 120,
          borderRadius: 40,
          transform: offset.x || offset.y ? `translate(${offset.x}px, ${offset.y}px)` : undefined,
        }}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId)
          drag.current = { x: event.clientX - offset.x, y: event.clientY - offset.y }
        }}
        onPointerMove={(event) => {
          if (drag.current) setOffset({ x: event.clientX - drag.current.x, y: event.clientY - drag.current.y })
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        <span data-spec-content="">Drag me</span>
      </Vaso>
    </div>
  )
}

const title = 'Liquid glass spec — Vaso'
const summary = 'What makes glass real, as a test any agent can run.'

export default function Page() {
  return (
    <>
      <title>{title}</title>
      <meta name="description" content={summary} />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={summary} />
      <div className="root studio" data-theme="light">
        <div className="shell">
          <main>
            <header className="intro">
              <div>
                <h1>Liquid glass spec</h1>
                <p>{summary}</p>
              </div>
            </header>
            <Stage />
            <section className="studio-section">
              <h2>Rules</h2>
              <ul className="spec-rules">
                {RULES.map(([, id, rule]) => (
                  <li key={id}>
                    <code>{id}</code>
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </section>
            <section className="studio-section">
              <h2>Test your glass</h2>
              <div className="spec-codes">
                <CodeBlock filename="Mark it" code={MARK} />
                <CodeBlock filename="Run it, with Playwright installed" code={RUN} />
              </div>
            </section>
          </main>
          <SiteFooter />
        </div>
      </div>
    </>
  )
}
