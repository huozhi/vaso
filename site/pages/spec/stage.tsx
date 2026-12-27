'use client'

import { useEffect, useState } from 'react'
import { BACKDROPS, type BackdropId, type GlassId, GLASSES, SpecStage } from '../../components/spec-stage'

import '../../styles/globals.css'
import '../../styles/spec.css'

// Nothing but one glass over one backdrop, for screenshots and for validation/spec.mjs:
// /spec/stage?glass=vaso-lens&backdrop=photo
export default function Page() {
  // The build renders pages without a query, so read it in the browser
  const [scene, setScene] = useState<{ glass: string; backdrop: string } | null>(null)
  useEffect(() => {
    const query = new URLSearchParams(location.search)
    setScene({ glass: query.get('glass') ?? GLASSES[0], backdrop: query.get('backdrop') ?? BACKDROPS[0] })
  }, [])
  const known = scene && GLASSES.includes(scene.glass as GlassId) && BACKDROPS.includes(scene.backdrop as BackdropId)
  return (
    <main className="spec-bare">
      <title>Spec stage — Vaso</title>
      <meta name="robots" content="noindex" />
      {scene && known && <SpecStage glass={scene.glass as GlassId} backdrop={scene.backdrop as BackdropId} />}
      {scene && !known && (
        <p>
          Unknown scene. glass: {GLASSES.join(', ')}. backdrop: {BACKDROPS.join(', ')}.
        </p>
      )}
    </main>
  )
}
