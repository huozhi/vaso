'use client'

import { useState } from 'react'
import { Analytics } from '@vercel/analytics/react'
import { GlassProvider, GlassScope } from '../contexts/glass-context'
import { DemoCard } from '../components/demo-card'
import { GlassPanel } from '../components/glass-panel'
import { OutsetGallery } from '../components/outset-gallery'
import { SegmentedControl } from '../components/segmented-control'
import { SiteFooter } from '../components/site-footer'
import { MergeGlass } from '../components/studio'
import { RECIPES } from '../lab/recipes'
import { LiquidTouch } from '../lab/sections/liquid-touch'
import { LiquidSearch } from '../lab/sections/merge'

import '../styles/globals.css'
import '../styles/page.css'
import '../lab/lab.css'
import '../styles/studio.css'
import '../styles/sheet.css'

function MergeExample() {
  const [gap, setGap] = useState(4)
  return (
    <DemoCard id="merge" reserve={228} title="Merge glass" caption="Adjust the gap to join or separate the lenses." recipe={RECIPES.merge(gap)}>
      <MergeGlass gap={gap} setGap={setGap} />
    </DemoCard>
  )
}

export default function Examples() {
  return (
    <GlassProvider>
      <title>Examples — Vaso</title>
      <div id="top" className="root studio" data-theme="light">
        <GlassPanel />
        <div className="shell">
          <main className="examples">
            <header className="intro">
              <div>
                <p><a href="/">Vaso</a></p>
                <h1>Examples</h1>
              </div>
            </header>
            <div className="sheet">
              <div className="gallery">
                <div className="practice-stack">
                  <DemoCard id="touch" reserve="var(--touch-height)" title="Liquid touch" caption="Press and drag" recipe={RECIPES.touch}>
                    <div className="lab-frame">
                      <LiquidTouch />
                    </div>
                  </DemoCard>
                  <DemoCard id="segmented" reserve={132} title="Segmented control" caption="Switch tabs to stretch the glass" recipe={RECIPES.segmented}>
                    <GlassScope id="segmented" label="Segmented control">
                      <SegmentedControl />
                    </GlassScope>
                  </DemoCard>
                </div>
                <DemoCard id="search" reserve={580} title="Liquid search" caption="Matches light up with glass that flows between them" recipe={RECIPES.search}>
                  <div className="lab-frame">
                    <LiquidSearch />
                  </div>
                </DemoCard>
              </div>
              <div className="gallery">
                <MergeExample />
                <DemoCard reserve={228} id="outset" title="Outset" caption="Extend the glass on every side without resizing the letter." recipe={RECIPES.outset}>
                  <OutsetGallery />
                </DemoCard>
              </div>
            </div>
          </main>
          <SiteFooter />
        </div>
      </div>
      <Analytics mode={process.env.NODE_ENV === 'production' ? 'production' : 'development'} />
    </GlassProvider>
  )
}
