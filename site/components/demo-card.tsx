'use client'

import { useEffect, useRef, useState } from 'react'
import type { Recipe } from '../lab/recipes'
import { CodeBlock } from './code-block'
import { Disclosure } from './disclosure'

/** A demo with its name above it and its code below */
export function DemoCard({
  id,
  title,
  caption,
  reserve,
  recipe,
  children,
}: {
  /** Where links to it point */
  id: string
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
    <figure id={id} className="flex flex-col gap-4 min-w-0">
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
