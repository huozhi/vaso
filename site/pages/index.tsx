'use client'

import { Analytics } from '@vercel/analytics/react'
import { GlassProvider, GlassScope } from '../contexts/glass-context'
import { ThemeSwitch } from '../components/theme-switch'
import { GlassPanel } from '../components/glass-panel'
import { CopyAgentPrompt, Scene, MergeGlass } from '../components/studio'
import { SegmentedControl } from '../components/segmented-control'
import { Inspector } from '../components/inspector'
import { OutsetGallery } from '../components/outset-gallery'

import { Disclosure } from '../components/disclosure'
import { CodeBlock } from '../components/code-block'
import { SiteFooter } from '../components/site-footer'
import { useEffect, useRef, useState } from 'react'
import { LiquidSearch } from '../lab/sections/merge'
import { LiquidTouch } from '../lab/sections/liquid-touch'
import { RECIPES, type Recipe } from '../lab/recipes'

import '../styles/globals.css'
import '../styles/page.css'
import '../lab/lab.css'
import '../styles/studio.css'
import '../styles/inspector.css'

function DemoCard({
  title,
  caption,
  reserve,
  recipe,
  children,
}: {
  title: string
  caption?: string
  reserve?: number | string
  /** How it's made: a sentence and a snippet, shown under the demo */
  recipe?: Recipe
  children: React.ReactNode
}) {
  // Reserve the stage before mounting filters and animation loops. Keep it mounted
  // after the first visit so scrolling back preserves user edits and gestures.
  const stage = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      setReady(true)
    }, { rootMargin: '480px 0px' })
    observer.observe(stage.current!)
    return () => observer.disconnect()
  }, [])

  return (
    <figure className="flex flex-col gap-4 min-w-0">
      <figcaption className="demo-caption">
        <span className="font-semibold theme-heading">{title}</span>
        {caption && <> {caption}</>}
      </figcaption>
      <div ref={stage} className="demo-stage" style={{ minHeight: reserve }}>
        {ready && children}
      </div>
      {recipe && (
        <div className="demo-how">
          <Disclosure label="Code">
            <p className="theme-label">
              {recipe.how.split('`').map((part, i) => (i % 2 ? <code key={i} className="font-semibold theme-heading">{part}</code> : part))}
            </p>
            <CodeBlock filename={recipe.filename} code={recipe.code} />
          </Disclosure>
        </div>
      )}
    </figure>
  )
}

function MergeExample() {
  const [gap, setGap] = useState(4)
  return (
    <DemoCard reserve={228} title="Merge glass" caption="Adjust the gap to join or separate the lenses." recipe={RECIPES.merge(gap)}>
      <MergeGlass gap={gap} setGap={setGap} />
    </DemoCard>
  )
}

const title = 'Vaso — Liquid glass for the web'
const description =
  'Vaso is a lightweight liquid glass primitive for React. Add it to the components you already use, from a single button to a custom navigation bar.'

function Home() {
  const [theme, setTheme] = useState('light')

  return (
    <>
      <title>{title}</title>
      <meta name="description" content={description} />
      <meta property="og:type" content="website" />
      <meta property="og:site_name" content="Vaso" />
      <meta property="og:url" content="https://vaso-react.vercel.app/" />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta name="twitter:title" content={title} />
      <meta name="twitter:description" content={description} />
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:ital,wght@0,100..800;1,100..800&display=swap"
        precedence="default"
      />

      <div id="top" className="root studio" data-theme={theme}>
        <GlassPanel />
        <div className="shell">
          <main>
            <Scene>
              <GlassScope id="theme" label="Theme switch">
                <ThemeSwitch theme={theme} setTheme={setTheme} />
              </GlassScope>
            </Scene>
            <header className="intro">
              <div>
                <h1>Liquid glass for the web</h1>
                <p>Vaso is a lightweight liquid glass primitive for React. Add it to the components you already use, from a single button to a custom navigation bar.</p>
              </div>
              <CopyAgentPrompt />
            </header>
            <section id="playground" className="studio-section">
              <h2>Glass Inspector</h2>
              <Inspector />
              <div className="gallery parameters">
                <MergeExample />
                <DemoCard reserve={228} title="Outset" caption="Extend the glass on every side without resizing the letter." recipe={RECIPES.outset}>
                  <OutsetGallery />
                </DemoCard>
              </div>
            </section>
            <section id="examples" className="studio-section">
              <h2>In practice</h2>
              <div className="gallery">
                <div className="practice-stack">
                  <DemoCard reserve="var(--touch-height)" title="Liquid touch" caption="Press and drag" recipe={RECIPES.touch}>
                    <div className="lab-frame">
                      <LiquidTouch />
                    </div>
                  </DemoCard>
                  <DemoCard reserve={132} title="Segmented control" caption="Switch tabs to stretch the glass" recipe={RECIPES.segmented}>
                    <GlassScope id="segmented" label="Segmented control">
                      <SegmentedControl />
                    </GlassScope>
                  </DemoCard>
                </div>
                <DemoCard reserve={580} title="Liquid search" caption="Matches light up with glass that flows between them" recipe={RECIPES.search}>
                  <div className="lab-frame">
                    <LiquidSearch />
                  </div>
                </DemoCard>
              </div>
            </section>
            <p className="support">Chromium refracts the live backdrop. Safari and Firefox use a synchronized copy.</p>
          </main>
          <SiteFooter />
        </div>
      </div>
    </>
  )
}

export default function Page() {
  return (
    <>
      <GlassProvider>
        <Home />
      </GlassProvider>
      <Analytics mode={process.env.NODE_ENV === 'production' ? 'production' : 'development'} />
    </>
  )
}
