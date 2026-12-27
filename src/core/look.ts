// How a glass looks before anything is measured: names, presets, tone and tint

/** A starting point for the glass's settings. Any setting passed alongside wins over the variant's */
export type Variant = 'clear' | 'frosted' | 'lens'

/** The glass's own shade. `dark` is smoky glass for light text, `light` is milky glass for dark text */
export type Tone = 'light' | 'dark'

type Optics = { depth?: number; blur?: number; dispersion?: number | false; specular?: number | false }

/** Settings that go by Figma's names. The values are the same as under the old names */
export type FigmaNames = {
  /** How strongly the backdrop bends at the rim, -5 to 5. Negative values make a concave glass. Default 0, or 1 on a
   * group */
  refraction?: number
  /** Backdrop blur in pixels. Default 0.1 */
  frost?: number
}

declare const process: { env: { NODE_ENV?: string } }

const RENAMED = { depth: 'refraction', blur: 'frost' } as const
const warned = new Set<string>()

function warnRenamed(name: keyof typeof RENAMED) {
  if (warned.has(name)) return
  warned.add(name)
  // Bundlers replace this exact expression. Without one there's no `process`, and no way to tell development from
  // production, so nothing is logged
  try {
    if (process.env.NODE_ENV === 'production') return
  } catch {
    return
  }
  console.warn(`vaso: \`${name}\` is now called \`${RENAMED[name]}\`, with the same values. The old name works until 2.0.`)
}

// The engine keeps its own names. Given both, the new one wins
function withOldNames<T extends Optics & FigmaNames>(options: T): T {
  const result = { ...options }
  for (const old of Object.keys(RENAMED) as (keyof typeof RENAMED)[]) {
    if (options[old] !== undefined) warnRenamed(old)
    const value = options[RENAMED[old]]
    if (value !== undefined) (result as Record<string, unknown>)[old] = value
  }
  return result
}

const VARIANTS: Record<Variant, Optics> = {
  // Buttons, pills, toolbars: a clear bend at the rim, content behind stays recognizable
  clear: { depth: 1.2, blur: 0.5 },
  // Cards, menus, dialogs: frosted enough to read on, with a bright rim
  frosted: { depth: 0.4, blur: 6, dispersion: 0.3, specular: 0.8 },
  // Magnifiers: strong refraction, nothing softened
  lens: { depth: 2.5, blur: 0, dispersion: 0.8 },
}

// Just enough shade that the matching ink keeps a contrast of 4.5:1 or more even over pure white or pure black
const TONES: Record<Tone, { tint: string; ink: string }> = {
  light: { tint: 'rgba(255, 255, 255, 0.52)', ink: '#000' },
  dark: { tint: 'rgba(0, 0, 0, 0.56)', ink: '#fff' },
}

/** The settings to draw with: the variant's, with the ones passed explicitly on top, under the engine's names */
export function resolveLook<T extends Optics & FigmaNames & { variant?: Variant }>(given: T): T {
  const options = withOldNames(given)
  // Plain JavaScript can pass anything here, and an unknown name shouldn't throw
  const preset = options.variant && VARIANTS[options.variant]
  if (!preset) return options
  return {
    ...options,
    depth: options.depth ?? preset.depth,
    blur: options.blur ?? preset.blur,
    dispersion: options.dispersion ?? preset.dispersion,
    specular: options.specular ?? preset.specular,
  }
}

/** The color laid over the glass: `tint`, or the tone's */
export const tintOf = (options: { tint?: string; tone?: Tone }) => options.tint ?? (options.tone && TONES[options.tone]?.tint)

/** Styles for content on glass of this tone. Apply them to the glass's root */
export function toneStyle(tone: Tone | undefined) {
  return tone && TONES[tone] ? { color: TONES[tone].ink, colorScheme: tone } : undefined
}

// Resolved colors, by computed value. WebGL needs numbers, and CSS has many ways to write a color
const colors = new Map<string, [number, number, number, number]>()
let pixel: CanvasRenderingContext2D | null | undefined

/** A computed CSS color as red, green, blue (0-255) and alpha (0-1) */
export function parseColor(computed: string): [number, number, number, number] {
  let color = colors.get(computed)
  if (color) return color
  if (pixel === undefined) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    pixel = canvas.getContext('2d', { willReadFrequently: true })
  }
  color = [0, 0, 0, 0]
  if (pixel) {
    pixel.clearRect(0, 0, 1, 1)
    pixel.fillStyle = 'rgba(0, 0, 0, 0)'
    pixel.fillStyle = computed
    pixel.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = pixel.getImageData(0, 0, 1, 1).data
    color = [r, g, b, a / 255]
  }
  // A tint in transition computes to a new color every frame
  if (colors.size >= 64) colors.clear()
  colors.set(computed, color)
  return color
}

/** CSS for glass at an opacity, 0 to 1. Fully transparent glass is hidden, so it costs nothing to draw */
export const fadeStyle = (opacity = 1) => ({
  opacity: String(Math.min(1, Math.max(0, opacity))),
  visibility: opacity > 0 ? '' : 'hidden',
})
