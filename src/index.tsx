'use client'

import React, { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import {
  createGlass,
  createGlassGroup,
  glassRootStyle,
  initialGlassStyle,
  type Glass,
  type GlassGroup,
  type GlassGroupOptions,
  type GlassOptions,
  type GroupMember,
  type Light,
  type Outset,
  type Tone,
  toneStyle,
  type Variant,
} from './core'

export type { Light, Outset, Tone, Variant } from './core'

// Our own ref plus the caller's, so `ref` on <Vaso> and <VasoGroup> reaches the root element
function useMergedRef(own: React.MutableRefObject<HTMLElement | null>, forwarded: React.ForwardedRef<HTMLElement>) {
  const forwardedRef = useRef(forwarded)
  forwardedRef.current = forwarded
  const [merged] = useState(() => (node: HTMLElement | null) => {
    own.current = node
    const target = forwardedRef.current
    if (typeof target === 'function') target(node)
    else if (target) target.current = node
  })
  return merged
}

// The group a <Vaso> belongs to, if it sits inside a <VasoGroup>
const GroupContext = createContext<GlassGroup | null>(null)

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

export type VasoProps<Element extends HTMLElement = HTMLDivElement> = React.HTMLAttributes<Element> & {
  /** The HTML element or React component to render as the glass container
   * @default 'div'
   */
  component?: string | React.ComponentType<React.HTMLAttributes<Element>>

  /** Content on top of the glass */
  children?: React.ReactNode

  /** A starting point for `depth`, `blur`, `dispersion` and `specular`: `clear` for buttons and toolbars, `frosted`
   * for cards, menus and dialogs, `lens` for magnifiers. Any of those props wins over the variant's
   */
  variant?: Variant

  /** A color laid over the glass. Any CSS color, usually with some transparency, e.g. `rgb(0 90 255 / 0.25)` */
  tint?: string

  /** Shade the glass and set the text color to match, so text reads over any backdrop: `dark` is smoky glass with white
   * text, `light` is milky glass with black text. `tint` replaces the shade, `style.color` the text color
   */
  tone?: Tone

  /** Explicit width of the glass element in pixels
   * @default auto-calculated from content
   */
  width?: number

  /** Explicit height of the glass element in pixels
   * @default auto-calculated from content
   */
  height?: number

  /** How far the glass extends beyond the element, in pixels, without affecting layout. A number applies to
   * every side; an object sets the axes (`x`, `y`) or single sides (`top`, `right`, `bottom`, `left`), with
   * sides taking precedence over axes
   * @default 0
   */
  outset?: Outset

  /** @deprecated Use `outset={{ x }}`. Extends the glass horizontally beyond the element */
  px?: number

  /** @deprecated Use `outset={{ y }}`. Extends the glass vertically beyond the element */
  py?: number

  /** Border radius of the glass container in pixels
   * @default inherited from the element's computed border-radius
   * @range 0-Infinity
   */
  radius?: number

  /** Depth factor for the refraction. Negative values create a concave (compressing) glass
   * @default 0
   * @range -5.0 to 5.0
   */
  depth?: number

  /** Blur amount applied to the backdrop filter in pixels
   * @default 0.1
   * @range 0-10
   */
  blur?: number

  /** Spectral dispersion along the refracting edge, splitting light into a rainbow like a prism
   * @default 0.5
   * @range 0-3.0 or false to disable
   */
  dispersion?: number | false

  /** Intensity of the specular rim highlight
   * @default 0.5
   * @range 0-1.0 or false to disable
   */
  specular?: number | false

  /** Where the light comes from: an angle in degrees (0 above, 90 right), or `'pointer'` to follow the cursor
   * @default top left
   */
  light?: Light

  /** Swell under a press, with a small lens forming under the finger. Settles without overshoot when the visitor prefers reduced motion */
  pressable?: boolean

  /** Send a ripple through the glass from every tap. Off when the visitor prefers reduced motion */
  ripple?: boolean
}

// A group draws its members' glass with its own settings, so these props do nothing on a member
const GROUP_OWNED = ['variant', 'width', 'height', 'depth', 'blur', 'dispersion', 'specular', 'light', 'tint', 'tone', 'pressable', 'ripple'] as const
const warned = new Set<string>()
function warnGroupOwned(props: VasoProps) {
  const env = (globalThis as { process?: { env?: { NODE_ENV?: string } } }).process?.env?.NODE_ENV
  if (env === 'production') return
  for (const key of GROUP_OWNED) {
    if (props[key] === undefined || warned.has(key)) continue
    warned.add(key)
    console.warn(
      `vaso: \`${key}\` on a <Vaso> inside a <VasoGroup> is ignored; the group draws its members' glass. ` +
        (key === 'pressable' || key === 'ripple' || key === 'width' || key === 'height'
          ? 'Groups don\'t support it yet.'
          : `Set it on the <VasoGroup> instead.`),
    )
  }
}

const Vaso = React.forwardRef<HTMLElement, VasoProps>(function Vaso(props, ref) {
  const {
    component: WrapComponent = 'div',
    children,
    variant,
    width,
    height,
    outset,
    px,
    py,
    radius,
    depth,
    blur,
    dispersion,
    specular,
    light,
    tint,
    tone,
    pressable,
    ripple,
    style,
    ...htmlProps
  } = props
  const id = `vaso-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const rootRef = useRef<HTMLElement>(null)
  const glassRef = useRef<Glass | null>(null)
  const memberRef = useRef<GroupMember | null>(null)
  const group = useContext(GroupContext)
  // Defaults live in core, where a variant can come before them
  const options: GlassOptions = {
    variant,
    width,
    height,
    outset,
    px,
    py,
    radius,
    depth,
    blur,
    dispersion,
    specular,
    light,
    tint,
    tone,
    pressable,
    ripple,
  }
  // Whether the caller placed the glass with an inline style, which is left alone
  const positioned = style?.position !== undefined

  // What the server renders and the first paint shows: frosted glass with its rim. After mount the glass layer
  // belongs to vaso/core, so this style object never changes and React never writes to it again
  const [layerStyle] = useState(() => initialGlassStyle(options) as React.CSSProperties)

  useIsomorphicLayoutEffect(() => {
    const root = rootRef.current!
    // The inline position is for the server's HTML, where nobody can tell what the page's CSS says. Here we can: a class
    // that positions the glass (`fixed`, `absolute`) wins, and only a static root needs ours
    if (!positioned) {
      root.style.position = ''
      if (getComputedStyle(root).position === 'static') root.style.position = glassRootStyle.position
    }
    if (group) {
      warnGroupOwned(props)
      // Inside a group the group draws the glass; this element only lends it its shape
      const layer = root.querySelector<HTMLElement>(':scope > [data-vaso]')
      if (layer) layer.style.display = 'none'
      const member = group.add(root, { outset, px, py, radius })
      memberRef.current = member
      return () => {
        member.remove()
        memberRef.current = null
        if (layer) layer.style.display = ''
      }
    }
    const glass = createGlass(root, options)
    glassRef.current = glass
    return () => {
      glass.destroy()
      glassRef.current = null
    }
  }, [group])

  // Every render: update() compares and only touches what changed
  useIsomorphicLayoutEffect(() => {
    glassRef.current?.update(options)
    memberRef.current?.update({ outset, px, py, radius })
  })

  return (
    <WrapComponent
      {...htmlProps}
      data-vaso-root=""
      style={{ ...glassRootStyle, ...toneStyle(tone), ...style }}
      // @ts-expect-error: dynamic ref assignment, improve this ref type later
      ref={useMergedRef(rootRef, ref)}
    >
      {/* Always a <span>, whatever the root is: a copy of the root's own element would nest a button in a button */}
      <span aria-hidden="true" data-vaso={id} style={layerStyle} />
      {children}
    </WrapComponent>
  )
})

export type VasoGroupProps<Element extends HTMLElement = HTMLDivElement> = React.HTMLAttributes<Element> &
  GlassGroupOptions & {
    /** The HTML element or React component to render as the group's root
     * @default 'div'
     */
    component?: string | React.ComponentType<React.HTMLAttributes<Element>>
    children?: React.ReactNode
  }

/**
 * Glass that merges: every `<Vaso>` inside becomes part of one glass, and members that come close flow into each
 * other like drops of water. Move members with CSS or any animation library; the group follows them.
 * Safari and Firefox refract a copy of the backdrop, as a single <Vaso> does there.
 */
const VasoGroup = React.forwardRef<HTMLElement, VasoGroupProps>(function VasoGroup({
  component: WrapComponent = 'div',
  children,
  smooth,
  variant,
  depth,
  blur,
  dispersion,
  specular,
  light,
  tint,
  tone,
  overflow,
  style,
  ...htmlProps
}, ref) {
  const rootRef = useRef<HTMLElement>(null)
  const [group, setGroup] = useState<GlassGroup | null>(null)
  const options: GlassGroupOptions = { smooth, variant, depth, blur, dispersion, specular, light, tint, tone, overflow }

  useIsomorphicLayoutEffect(() => {
    const created = createGlassGroup(rootRef.current!, options)
    setGroup(created)
    return () => {
      created.destroy()
      setGroup(null)
    }
  }, [])

  useIsomorphicLayoutEffect(() => {
    group?.update(options)
  })

  return (
    <WrapComponent
      {...htmlProps}
      // No inline position: core makes the root relative only if CSS left it static, so classes still work
      style={{ isolation: glassRootStyle.isolation, ...toneStyle(tone), ...style }}
      // @ts-expect-error: dynamic ref assignment, improve this ref type later
      ref={useMergedRef(rootRef, ref)}
    >
      <GroupContext.Provider value={group}>{children}</GroupContext.Provider>
    </WrapComponent>
  )
})

export { Vaso, VasoGroup }
