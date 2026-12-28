'use client'

import { Analytics } from '@vercel/analytics/react'
import { GlassProvider, GlassScope } from '../contexts/glass-context'
import { ThemeSwitch } from '../components/theme-switch'
import { GlassPanel } from '../components/glass-panel'
import { GetVaso } from '../components/studio'
import { LiveHero } from '../components/live-hero'
import { Inspector } from '../components/inspector'
import { Primitive } from '../components/primitive'
import { Specimens } from '../components/specimens'

import { SiteFooter } from '../components/site-footer'
import { useState } from 'react'

import '../styles/globals.css'
import '../styles/page.css'
import '../styles/studio.css'
import '../styles/inspector.css'
import '../styles/sheet.css'

// Pictures of them here, the real ones on their own page
const EXAMPLES = [
  { id: 'search', name: 'Liquid search' },
  { id: 'touch', name: 'Liquid touch' },
  { id: 'segmented', name: 'Segmented control' },
  { id: 'merge', name: 'Merge glass' },
  { id: 'outset', name: 'Outset' },
]

const title = 'Vaso — Liquid glass for the web'
// Link previews show one line
const summary = 'Figma style liquid glass for React'

function Home() {
  const [theme, setTheme] = useState('light')

  return (
    <>
      <title>{title}</title>
      <meta name="description" content={summary} />
      <meta property="og:type" content="website" />
      <meta property="og:site_name" content="Vaso" />
      <meta property="og:url" content="https://vaso-react.vercel.app/" />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={summary} />
      <meta name="twitter:title" content={title} />
      <meta name="twitter:description" content={summary} />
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
            <LiveHero>
              <GlassScope id="theme" label="Theme switch">
                <ThemeSwitch theme={theme} setTheme={setTheme} />
              </GlassScope>
            </LiveHero>
            <header className="intro">
              <div>
                <h1>Liquid glass for the web</h1>
                <p>Vaso is a lightweight liquid glass primitive for React. Add it to the components you already use, from a single button to a custom navigation bar.</p>
              </div>
              <GetVaso />
            </header>
            <div className="sheet">
              <Primitive />
              <Specimens />
            </div>
            <section id="playground" className="studio-section">
              <h2>Glass Inspector</h2>
              <Inspector dark={theme === 'dark'} />
            </section>
            <section id="examples" className="studio-section">
              <h2>Examples</h2>
              <div className="sheet examples-row">
                {EXAMPLES.map(({ id, name }) => (
                  <a key={id} href={`/examples#${id}`}>
                    <img src={`/examples/${id}.jpg`} alt="" loading="lazy" />
                    <span>{name}</span>
                  </a>
                ))}
              </div>
            </section>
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
