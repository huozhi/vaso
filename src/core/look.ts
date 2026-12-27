// Presets: starting points for the glass's settings

/** A starting point for the glass's settings. Any setting passed alongside wins over the variant's */
export type Variant = 'control' | 'panel' | 'lens'

type Optics = { depth?: number; blur?: number; dispersion?: number | false; specular?: number | false }

const VARIANTS: Record<Variant, Optics> = {
  // Buttons, pills, toolbars: a clear bend at the rim, content behind stays recognizable
  control: { depth: 1.2, blur: 0.5 },
  // Cards, menus, dialogs: frosted enough to read on, with a bright rim
  panel: { depth: 0.4, blur: 6, dispersion: 0.3, specular: 0.8 },
  // Magnifiers: strong refraction, nothing softened
  lens: { depth: 2.5, blur: 0, dispersion: 0.8 },
}

/** The variant's settings with the ones passed explicitly on top */
export function withVariant<T extends Optics & { variant?: Variant }>(options: T): T {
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
