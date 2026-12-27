import type { Material } from './material'

export function MaterialAnalysis({ material, isShared, onCopy, copied }: {
  material: Material
  isShared: boolean
  onCopy: () => void
  copied: boolean
}) {
  const { width, height, radius, light, intensity, depth, dispersion, blur, shape } = material
  return (
    <details className="material-analysis" open={isShared || undefined}>
      <summary>Analyze material</summary>
      <p>{shape} · {width} × {height} px · {radius} px corner radius</p>
      <dl>
        <dt>Light</dt>
        <dd>{light}° clockwise from the top, at {intensity}% highlight intensity.</dd>
        <dt>Refraction</dt>
        <dd><code>refraction={depth}</code> · {depth < 0 ? 'Concave bend' : depth === 0 ? 'No bend' : 'Convex bend'} at the rim.</dd>
        <dt>Dispersion</dt>
        <dd><code>dispersion={dispersion}</code> · {dispersion ? 'Color separation at the rim.' : 'No color separation.'}</dd>
        <dt>Frost</dt>
        <dd><code>frost={blur}</code> · {blur ? `${blur} px of backdrop blur.` : 'No backdrop blur.'}</dd>
      </dl>
      <p>Figma controls edge width with Depth and light spread with Splay. Vaso has neither yet: its rim is always 60% of half the shorter side. To compare the two, use the same backdrop, layer size and corner radius, then compare at 100% zoom.</p>
      <button type="button" className="analysis-copy" onClick={onCopy}>{copied ? 'Copied' : 'Copy review prompt'}</button>
    </details>
  )
}
