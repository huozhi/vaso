'use client'

import { Vaso } from 'vaso'
import { useGlassContext, useGlassTuning } from '../contexts/glass-context'

const sizes = [
  { label: 'S', outset: 4 },
  { label: 'M', outset: 10 },
  { label: 'L', outset: 16 },
  { label: 'XL', outset: 24 },
]

export function OutsetGallery() {
  const { settings } = useGlassContext()
  const tuning = useGlassTuning()

  return (
    <div className="outset-gallery">
      {sizes.map(({ label, outset }) => (
        <figure key={outset}>
          <div className="outset-letter">
            <span className="theme-title">i</span>
            <Vaso
              component="span"
              outset={outset}
              radius={Math.max(0, 12 + tuning.radius)}
              refraction={1.6 + tuning.depth}
              frost={Math.max(0, 0.1 + tuning.blur)}
              dispersion={settings.dispersion + 0.3}
              style={{ position: 'absolute', inset: 0 }}
            />
          </div>
          <figcaption>
            <strong>{label}</strong>
            <code>{outset}px</code>
          </figcaption>
        </figure>
      ))}
    </div>
  )
}
