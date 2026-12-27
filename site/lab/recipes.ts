// How each example on the home page is made: a sentence, and the smallest snippet that reproduces it.
// Keep these honest: every snippet uses the public API, and previews say what is and isn't in the package yet.

export type Recipe = { how: string; code: string; filename?: string }

export const RECIPES = {
  search: {
    how: 'Each match gets a <Vaso>, and one <VasoGroup> unions them, so neighbours melt together. Positions are plain CSS transforms with a transition; the group follows its members every frame. The bar is two <Vaso> trading widths the same way.',
    filename: 'search.tsx',
    code: `import { Vaso, VasoGroup } from 'vaso'

// One glass per match; the group merges the ones that touch
<VasoGroup smooth={14} refraction={0.9} style={{ position: 'absolute', inset: 0 }}>
  {matches.map((m) => (
    <Vaso
      key={m.key}
      style={{
        position: 'absolute',
        width: m.width,
        height: m.height,
        borderRadius: 999,
        transform: \`translate(\${m.x}px, \${m.y}px)\`,
        transition: 'transform 0.5s, width 0.4s',
      }}
    />
  ))}
</VasoGroup>

// The bar: animate the two widths in CSS, the neck between them is free
<VasoGroup smooth={34} refraction={1.2} light="pointer">
  <Vaso className="toolbar" style={{ position: 'absolute' }} />
  <Vaso className="search" style={{ position: 'absolute' }} />
</VasoGroup>`,
  },
  touch: {
    how: '`pressable` swells the glass and forms a small lens under the finger; `ripple` sends a ring through it from every tap; `light="pointer"` turns the rim towards the cursor. The drag is an ordinary transform on a wrapper.',
    filename: 'player.tsx',
    code: `import { Vaso } from 'vaso'

<div style={{ transform: \`translate(\${dx}px, \${dy}px)\` }}>
  <Vaso pressable ripple light="pointer" radius={44} refraction={1.4} frost={1.2}>
    <Player />
  </Vaso>
</div>`,
  },
  merge: (gap: number): Recipe => ({
    how: 'Wrap both lenses in `VasoGroup`. Move them with CSS and use `smooth` to control how far the glass stretches across the gap.',
    filename: 'merge.tsx',
    code: `import { Vaso, VasoGroup } from 'vaso'

<VasoGroup smooth={36} refraction={1.2} specular={1} dispersion={false} frost={0}
  style={{ display: 'flex', alignItems: 'center' }}>
  <Vaso radius={999} style={{ width: 112, height: 112 }} />
  <Vaso radius={999} style={{ width: 80, height: 80, marginLeft: ${gap} }} />
</VasoGroup>`,
  }),
  segmented: {
    how: 'The pill is one <Vaso> moved by an underdamped spring. While it travels it stretches toward its target and refracts a little harder, then bounces into place.',
    filename: 'segmented.tsx',
    code: `import { Vaso } from 'vaso'

<Vaso
  width={pill.width + stretch}
  height={52 - Math.min(6, stretch * 0.2)}
  radius={26}
  refraction={1.4 + stretch * 0.04}
  frost={0.1}
  style={{ position: 'absolute', left: pillX,
    top: -7 + Math.min(3, stretch * 0.1), pointerEvents: 'none' }}
/>`,
  },
  outset: {
    how: 'Each `i` occupies the same 16 × 48 px box. With `outset={10}`, the glass extends 10 px on each side, so the M lens measures 36 × 68 px. The layout stays the same.',
    filename: 'outset.tsx',
    code: `import { Vaso } from 'vaso'

const sizes = { S: 4, M: 10, L: 16, XL: 24 }

<span style={{ position: 'relative', display: 'inline-block',
  width: 16, font: 'bold 48px/1 Arial', textAlign: 'center' }}>
  <span style={{ position: 'relative', zIndex: 1 }}>i</span>
  <Vaso component="span" outset={sizes.M}
    radius={12} refraction={1.6}
    style={{ position: 'absolute', inset: 0 }}
  />
</span>`,
  },
} satisfies Record<string, Recipe | ((gap: number) => Recipe)>
