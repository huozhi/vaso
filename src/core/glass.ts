// A glass on any element, without a framework. `createGlass` owns everything the effect needs inside the element:
// the glass layer, its SVG filter, measuring, displacement maps, and the backdrop copy for Safari and Firefox.

import { attachBackdropCopy, GLASS_LAYER_ATTRIBUTE, GLASS_ROOT_ATTRIBUTE } from './backdrop-copy'
import {
  createCopyLayer,
  createFilter,
  createMapLoader,
  dispersionBands,
  filterRegion,
  patchFilter,
  type Primitive,
  refractionPrimitives,
  setAttributes,
} from './filter'
import { createElastic, type Edges, elasticAmount, watchScroll } from './elastic'
import { tintOf, type Tone, type Variant, withVariant } from './look'
import {
  BEZEL_RATIO,
  cornerRadius,
  createSpecularShadow,
  drawLiveMap,
  getDisplacementMap,
  type Outset,
  REFRACTION,
  resolveOutset,
  RESIZE_SETTLE_MS,
} from './optics'
import {
  carriesContent,
  prefersReducedMotion,
  prefersReducedTransparency,
  REDUCED_TRANSPARENCY_BLUR,
  watchReducedTransparency,
} from './preferences'
import { stepSpring } from './spring'
import { getSvgBackdropSupport, isWebKit, WEBKIT_MIN_BLUR } from './support'
import { createTouch, pressLens, PRESS_SWELL } from './touch'
import { type Light, lightAngle, watchPointer } from './light'

export type GlassOptions = {
  /** A starting point for the settings below: `control`, `panel` or `lens`. Settings passed alongside win over it */
  variant?: Variant
  /** Explicit width of the glass in pixels. Defaults to the element's width */
  width?: number
  /** Explicit height of the glass in pixels. Defaults to the element's height */
  height?: number
  /** How far the glass extends beyond the element, without affecting layout */
  outset?: Outset
  /** @deprecated Use `outset: { x }` */
  px?: number
  /** @deprecated Use `outset: { y }` */
  py?: number
  /** Corner radius in pixels. Defaults to the element's computed `border-radius` */
  radius?: number
  /** Refraction strength at the bezel, -5 to 5. Negative values make a concave glass. Default 0 */
  depth?: number
  /** Backdrop blur in pixels. Default 0.1 */
  blur?: number
  /** Spectral dispersion along the refracting edge, 0 to 3, or false. Default 0.5 */
  dispersion?: number | false
  /** Intensity of the specular rim, 0 to 1, or false. Default 0.5 */
  specular?: number | false
  /** Where the light comes from: an angle in degrees (0 above, 90 right) or 'pointer' to follow the cursor.
   * Default top left */
  light?: Light
  /** A color laid over the glass. Any CSS color, usually with some transparency */
  tint?: string
  /** Shade the glass so text reads on it over any backdrop: `dark` for light text, `light` for dark text. `tint`
   * replaces the shade. It doesn't set the text color, see `toneStyle` */
  tone?: Tone
  /** Swell under a press, with a small lens forming under the finger. Settles without overshoot when the visitor prefers reduced motion */
  pressable?: boolean
  /** Send a ripple through the glass from every tap. Off when the visitor prefers reduced motion */
  ripple?: boolean
  /** Stretch like a drop while the glass moves, whatever moves it. A number scales the effect, 1 being `true`. Off
   * when the visitor prefers reduced motion */
  elastic?: boolean | number
  /** Grow the glass in when it's created, and dissolve it while the element has `data-state="closed"` or
   * `data-closed`. Only fades when the visitor prefers reduced motion */
  appear?: boolean
}

export type Glass = {
  /** The id of the glass's SVG filter, also on the glass layer as `data-vaso` */
  readonly id: string
  /** Merges new options into the current ones; a key set to `undefined` goes back to its default. Only what
   * changed is touched, so it can run on every animation frame */
  update(options: GlassOptions): void
  /** Removes everything the glass added */
  destroy(): void
}

type Geometry = {
  width: number
  height: number
  radius: number
  href: string
  /** The map was drawn for another size and is stretched to this one until the resize settles */
  stale: boolean
}

type Settings = {
  width?: number
  height?: number
  radius?: number
  top: number
  right: number
  bottom: number
  left: number
  depth: number
  blur: number
  dispersion: number | false
  specular: number | false
  light?: Light
  tint?: string
  pressable: boolean
  ripple: boolean
  elastic: number
  appear: boolean
}

let glassCount = 0

function settle(given: GlassOptions): Settings {
  const options = withVariant(given)
  return {
    width: options.width,
    height: options.height,
    radius: options.radius,
    ...resolveOutset(options.outset, options.px, options.py),
    depth: options.depth ?? 0,
    blur: options.blur ?? 0.1,
    dispersion: options.dispersion ?? 0.5,
    specular: options.specular ?? 0.5,
    light: options.light,
    tint: tintOf(options),
    pressable: options.pressable ?? false,
    ripple: options.ripple ?? false,
    elastic: elasticAmount(options.elastic),
    appear: options.appear ?? false,
  }
}

/** Closed, as Radix (`data-state`) and Base UI (`data-closed`) mark the parts of a closing dialog or menu */
const isClosed = (root: Element) => root.getAttribute('data-state') === 'closed' || root.hasAttribute('data-closed')

const NO_EDGES: Edges = { top: 0, right: 0, bottom: 0, left: 0 }

/** What the glass needs from its root: something to position the layer by, and a stacking context that keeps the layer
 * under the root's content. Framework bindings render this on the server */
export const GLASS_ROOT_STYLE = { position: 'relative', isolation: 'isolate' } as const

/** The glass's look before it has measured itself: frosted, with its rim. Framework bindings can render this on the
 * server so the first paint already shows the glass */
export function initialGlassStyle(options: GlassOptions) {
  const s = settle(options)
  const frost = `blur(${s.blur}px) saturate(1.2)`
  return {
    // Behind the content, whether or not it's positioned. The root is a stacking context of its own (see
    // GLASS_ROOT_STYLE), so the layer stays in front of everything behind the root
    zIndex: -1,
    position: 'absolute',
    top: `${-s.top}px`,
    left: `${-s.left}px`,
    width: `calc(100% + ${s.left + s.right}px)`,
    height: `calc(100% + ${s.top + s.bottom}px)`,
    overflow: 'hidden',
    backdropFilter: frost,
    WebkitBackdropFilter: frost,
    // Left out rather than empty: React 18 reports an empty value as a server/client mismatch
    ...(s.tint ? { backgroundColor: s.tint } : undefined),
    boxShadow: createSpecularShadow(s.specular),
    opacity: s.appear ? 0 : 1,
    // Inherit so CSS radius changes (late stylesheets, toggled classes) apply without re-measuring
    borderRadius: s.radius != null ? `${s.radius}px` : 'inherit',
    cursor: 'default',
    userSelect: 'none',
    // Clicks pass through to the content
    pointerEvents: 'none',
  } as const
}

/** Applies GLASS_ROOT_STYLE where the element's own CSS doesn't already do the job */
export function prepareRoot(root: HTMLElement) {
  const style = getComputedStyle(root)
  if (style.position === 'static') root.style.position = GLASS_ROOT_STYLE.position
  if (style.isolation !== 'isolate') root.style.isolation = GLASS_ROOT_STYLE.isolation
}

/**
 * Turns `root` into glass: whatever is painted behind it is refracted through a lens shaped like the element.
 * Content inside `root` sits on top of the glass. A direct child marked `data-vaso` (rendered on the server, say)
 * is adopted as the glass layer; otherwise one is created.
 */
export function createGlass(root: HTMLElement, options: GlassOptions = {}): Glass {
  let current: GlassOptions = { ...options }
  let settings = settle(current)
  root.setAttribute(GLASS_ROOT_ATTRIBUTE, '')
  prepareRoot(root)

  let container = Array.from(root.children).find((child) => child.hasAttribute(GLASS_LAYER_ATTRIBUTE)) as
    | HTMLElement
    | undefined
  const ownsContainer = !container
  if (!container) {
    container = document.createElement('span')
    root.insertBefore(container, root.firstChild)
  }
  const glassLayer = container
  const id = glassLayer.getAttribute(GLASS_LAYER_ATTRIBUTE) || `vaso-g${++glassCount}`
  glassLayer.setAttribute(GLASS_LAYER_ATTRIBUTE, id)
  Object.assign(glassLayer.style, initialGlassStyle(options))

  // Without backdrop refraction (Safari, Firefox), refract a clone of what's behind the glass instead
  const svgSupported = getSvgBackdropSupport()
  const copyMode = !svgSupported

  let geometry: Geometry | null = null
  let lastChange = 0
  let settleTimer: ReturnType<typeof setTimeout> | undefined
  let svg: SVGSVGElement | null = null
  let filter: SVGFilterElement | null = null
  let filterPrimitives: Primitive[] = []
  let copyWrap: HTMLElement | null = null
  let copyLayer: HTMLElement | null = null
  let detachCopy: ReturnType<typeof attachBackdropCopy> | null = null
  let destroyed = false

  // The tint over a backdrop copy, which covers the layer's own background
  let tintLayer: HTMLElement | null = null
  let liveHref: string | null = null
  // The copy's CSS filter: the SVG filter, then the frost
  let copyBlur = 0
  const copyFilter = () => `url(#${id}) blur(${copyBlur}px) saturate(${maps.saturation()})`
  // Show a map only once it has loaded, including in Chromium (see createMapLoader)
  const maps = createMapLoader(() => render())
  let frame = 0
  let lastFrame = 0
  // While pressed or rippling, the map is redrawn every frame with the press and ripples in it
  const touch = createTouch(root, () => settings, (x, y) => toGlass(x, y), () => animate())
  // How much of the glass is there, 0 to 1, on its way to `target` (see `appear`)
  const presence = { value: settings.appear ? 0 : 1, velocity: 0, target: 1 }
  const elastic = createElastic()
  // How far each side reaches past the glass at rest while it moves
  let stretch = NO_EDGES

  const settleLater = () => {
    clearTimeout(settleTimer)
    settleTimer = setTimeout(() => measure(true), RESIZE_SETTLE_MS)
  }

  // The outset, plus the stretch of a moving glass
  const sides = (): Edges => ({
    top: settings.top + stretch.top,
    right: settings.right + stretch.right,
    bottom: settings.bottom + stretch.bottom,
    left: settings.left + stretch.left,
  })

  // `settled`: the size has stopped changing. `changing`: it's known to be in motion
  const measure = (settled = false, changing = false) => {
    if (destroyed) return
    const { top, right, bottom, left } = sides()
    // offsetWidth/Height ignore CSS transforms, matching the filter's local coordinates
    const width = Math.max(1, (settings.width ?? root.offsetWidth) + left + right)
    const height = Math.max(1, (settings.height ?? root.offsetHeight) + top + bottom)
    // The layer either has the explicit radius or inherits the element's CSS radius
    const radius = cornerRadius(getComputedStyle(glassLayer), width, height)

    const prev = geometry
    if (prev && !(settled && prev.stale) && prev.width === width && prev.height === height && prev.radius === radius) {
      // A stretch can move the glass without resizing it
      if (changing) render()
      return
    }
    const bezel = (Math.min(width, height) / 2) * BEZEL_RATIO

    // A change right after another one is part of a continuous resize (dragging, animating). Drawing and
    // encoding a map for every intermediate size is wasted work, so stretch the last one until it settles
    const now = performance.now()
    const resizing = !settled && !!prev && (changing || now - lastChange < RESIZE_SETTLE_MS)
    lastChange = now
    clearTimeout(settleTimer)

    let href: string
    let stale = false
    if (resizing) {
      const cached = getDisplacementMap(width, height, radius, bezel, true)
      href = cached ?? prev.href
      stale = !cached
      if (stale) settleLater()
    } else {
      href = getDisplacementMap(width, height, radius, bezel) ?? ''
    }

    geometry = { width, height, radius, href, stale }
    render()
  }

  const render = () => {
    if (destroyed) return
    const { top, right, bottom, left } = sides()
    const { specular, tint } = settings
    const frosted = prefersReducedTransparency() && carriesContent(root, [glassLayer, svg])
    const depth = frosted ? 0 : settings.depth
    const dispersion = frosted ? false : settings.dispersion
    const present = Math.min(1, Math.max(0, presence.value))
    // Glass grows in as a lens that gains strength; with reduced motion it only fades
    const strength = prefersReducedMotion() ? 1 : presence.value
    const blur = (frosted ? Math.max(settings.blur, REDUCED_TRANSPARENCY_BLUR) : settings.blur) * Math.max(0, strength)
    const useSvgFilter = svgSupported && !!geometry?.href
    const useCopyFilter = copyMode && !!geometry?.href

    const bezel = geometry ? (Math.min(geometry.width, geometry.height) / 2) * BEZEL_RATIO : 0
    // The map stores unit vectors in [-0.5, 0.5], so double the scale to reach full offset
    // A press deepens the lens as the glass swells
    const scale = 2 * depth * bezel * REFRACTION * (1 + 0.3 * touch.value()) * strength
    // The bands are chosen for the glass at full strength, so growing in doesn't rebuild the filter on the way
    const bands = dispersionBands({
      bezel,
      depth,
      dispersion,
      shorterSide: geometry ? Math.min(geometry.width, geometry.height) : Infinity,
      copy: copyMode,
    })
    const spread = bands.spread * Math.max(0, strength)
    const { spectrum } = bands

    // WebKit sizes the copy's filter by a frame around the whole copy instead of by the glass, so the filter is
    // written in fractions of that frame, which backdrop-copy.ts measures. Pixel values go in data attributes for it
    const framed = useCopyFilter && isWebKit()
    const visibleBlur = framed && blur < WEBKIT_MIN_BLUR ? 0 : blur
    // Avoid brightness/contrast boosts here: they clip light backdrops to flat white
    const frost = `blur(${visibleBlur}px) saturate(1.2)`
    // Without backdrop refraction (Safari, Firefox), keep the same blur as Chromium. The backdrop copy
    // covers what it can; the specular rim and shadow still outline the glass elsewhere
    const backdropFilter = useSvgFilter ? `url(#${id}) ${frost}` : frost

    const style = glassLayer.style
    style.top = `${-top}px`
    style.left = `${-left}px`
    style.width = geometry ? `${geometry.width}px` : `calc(100% + ${left + right}px)`
    style.height = geometry ? `${geometry.height}px` : `calc(100% + ${top + bottom}px)`
    style.backdropFilter = backdropFilter
    style.setProperty('-webkit-backdrop-filter', backdropFilter)
    style.boxShadow = createSpecularShadow(specular, settings.light === undefined ? undefined : lightAngle(settings.light, root.getBoundingClientRect()))
    const size = 1 + PRESS_SWELL * touch.value() - 0.06 * (1 - strength)
    style.transform = Math.abs(size - 1) > 0.0001 ? `scale(${size})` : ''
    style.opacity = String(present)
    // Gone glass costs nothing
    style.visibility = present ? '' : 'hidden'
    style.backgroundColor = useCopyFilter ? '' : tint ?? ''
    style.borderRadius = settings.radius != null ? `${settings.radius}px` : 'inherit'

    if (useCopyFilter && geometry) {
      if (!copyWrap || !copyLayer) {
        ;({ wrap: copyWrap, layer: copyLayer } = createCopyLayer())
        glassLayer.appendChild(copyWrap)
      }
      if (tint) {
        if (!tintLayer) {
          tintLayer = document.createElement('span')
          Object.assign(tintLayer.style, { position: 'absolute', inset: '0', borderRadius: 'inherit' })
          glassLayer.appendChild(tintLayer)
        }
        tintLayer.style.backgroundColor = tint
      } else {
        tintLayer?.remove()
        tintLayer = null
      }
      const layerStyle = copyLayer.style
      layerStyle.width = `${geometry.width}px`
      layerStyle.height = `${geometry.height}px`
      // Clip the copy so the element's bounding box, used by objectBoundingBox filters, is the glass. Except
      // in WebKit, which counts positioned descendants regardless; it measures a frame around the copy instead,
      // and leaving overflow visible makes every WebKit version measure that same frame. Not rounded:
      // refraction samples next to the rim, where a rounded edge is transparent and leaves a colored fringe in
      // the bands that bend least. clip-path rounds the filtered output instead
      layerStyle.overflow = framed ? 'visible' : 'hidden'
      copyBlur = visibleBlur
      layerStyle.filter = copyFilter()
    }

    if ((useSvgFilter || useCopyFilter) && geometry) {
      writeFilter(geometry, scale, spread, spectrum, framed)
    }

    // Clone what's behind the glass into it and keep the clone aligned (see backdrop-copy.ts)
    if (useCopyFilter && !detachCopy && copyLayer) {
      detachCopy = attachBackdropCopy({
        wrapper: root,
        container: glassLayer,
        layer: copyLayer,
        filter: isWebKit() ? filter : null,
      })
    }
  }

  const writeFilter = (geometry: Geometry, scale: number, spread: number, spectrum: string[] | null, framed: boolean) => {
    if (!svg || !filter) {
      ;({ svg, filter } = createFilter(id))
      // Right after the layer, ahead of the content; backdrop-copy.ts recognizes it as the glass's own <svg>
      glassLayer.after(svg)
    }
    // Framed filters keep the whole frame as their region: WebKit misplaces the source for a smaller one.
    // Each primitive is limited to the glass instead, which also keeps the work to the glass's size
    setAttributes(filter, filterRegion(framed, { x: 0, y: 0, width: geometry.width, height: geometry.height }))
    // Keep the loaded map while a press, ripple or resize draws the next one. Chromium also
    // drops refraction if an unloaded map is put straight into the filter.
    // `||`, not `??`: drawLiveMap returns '' when it can't get a 2D context, and then the static map should show
    maps.request(liveHref || geometry.href)
    const href = maps.shown()
    const map: Record<string, string | number> = href ? { href } : {}
    filterPrimitives = patchFilter(
      filter,
      refractionPrimitives({
        framed,
        map: framed ? map : { ...map, x: 0, y: 0, width: geometry.width, height: geometry.height },
        scale,
        spread,
        spectrum,
      }),
      filterPrimitives,
    )
  }

  // Everything that animates: presses, ripples, growing in and out, stretching. It stops when nothing does, except
  // that elastic glass has to keep watching where it is
  let visible = true
  const live = (now: number) => {
    frame = 0
    if (destroyed || !geometry) return
    const t = now / 1000
    const elapsed = lastFrame ? t - lastFrame : 0
    const dt = Math.min(0.05, elapsed)
    lastFrame = t
    let changed = false

    if (touch.active()) {
      touch.step(t, dt)
      const { width, height, radius } = geometry
      const bezel = (Math.min(width, height) / 2) * BEZEL_RATIO
      liveHref = touch.active() ? drawLiveMap(width, height, radius, bezel, touch.effect(t, pressLens(width, height))) : null
      changed = true
    }

    if (presence.value !== presence.target || presence.velocity) {
      // Critically damped, and quicker out than in
      const stiffness = presence.target ? 260 : 520
      stepSpring(presence, presence.target, stiffness, 2 * Math.sqrt(stiffness), dt)
      if (Math.abs(presence.target - presence.value) < 0.004 && Math.abs(presence.velocity) < 0.1) {
        presence.value = presence.target
        presence.velocity = 0
      }
      changed = true
    }

    if (settings.elastic && visible) {
      elastic.step(root.getBoundingClientRect(), settings.elastic, elapsed)
      const next = elastic.moving() ? elastic.edges(root.offsetWidth, root.offsetHeight) : NO_EDGES
      if (next.top !== stretch.top || next.right !== stretch.right || next.bottom !== stretch.bottom || next.left !== stretch.left) {
        stretch = next
        measure(false, true)
        // Measuring has rendered, and the copy has to follow the glass within the same frame
        detachCopy?.refresh()
        changed = false
      }
    }

    if (changed) render()
    if (touch.active() || presence.value !== presence.target || (settings.elastic && visible)) animate()
    else lastFrame = 0
  }
  const animate = () => {
    if (!frame) frame = requestAnimationFrame(live)
  }

  // Viewport coordinates in the glass's own pixels (it may be scaled by a CSS transform)
  const toGlass = (x: number, y: number) => {
    const box = root.getBoundingClientRect()
    const sx = box.width ? root.offsetWidth / box.width : 1
    const sy = box.height ? root.offsetHeight / box.height : 1
    const { top, left } = sides()
    return { x: (x - box.left) * sx + left, y: (y - box.top) * sy + top }
  }

  // Elastic glass watches its position every frame, but only while it's on screen
  let stopWatching: (() => void) | null = null
  const watchElastic = () => {
    if (!settings.elastic === !stopWatching) return
    if (stopWatching) {
      stopWatching()
      stopWatching = null
      visible = true
      elastic.reset()
      if (stretch !== NO_EDGES) {
        stretch = NO_EDGES
        measure()
      }
      return
    }
    const unwatchScroll = watchScroll()
    const visibility =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting
            elastic.reset()
            if (visible) animate()
          }, { rootMargin: '100px' })
    visibility?.observe(root)
    stopWatching = () => {
      unwatchScroll()
      visibility?.disconnect()
    }
    animate()
  }

  // Closing marks the root, and the glass dissolves with it
  const stateObserver = typeof MutationObserver === 'undefined' ? null : new MutationObserver(() => syncPresence())
  let observingState = false
  const syncPresence = () => {
    if (settings.appear !== observingState) {
      observingState = settings.appear
      if (observingState) stateObserver?.observe(root, { attributes: true, attributeFilter: ['data-state', 'data-closed'] })
      else stateObserver?.disconnect()
    }
    presence.target = settings.appear && isClosed(root) ? 0 : 1
    if (presence.value !== presence.target) animate()
  }

  // Reduced transparency changes how the glass is drawn, not its settings
  const unwatchTransparency = watchReducedTransparency(() => render())

  // A pointer light only changes the rim, so it skips everything else
  const shade = () => {
    if (!destroyed && settings.light === 'pointer') {
      glassLayer.style.boxShadow = createSpecularShadow(settings.specular, lightAngle('pointer', root.getBoundingClientRect()))
    }
  }
  let unwatch = settings.light === 'pointer' ? watchPointer(shade) : null

  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => measure())
  observer?.observe(root)
  measure()
  if (!geometry) render()
  watchElastic()
  syncPresence()

  return {
    id,
    update(options) {
      if (destroyed) return
      current = { ...current, ...options }
      const next = settle(current)
      const prev = settings
      const changed = (Object.keys(next) as (keyof Settings)[]).some((key) => next[key] !== prev[key])
      if (!changed) return
      settings = next
      const sized = (['width', 'height', 'radius', 'top', 'right', 'bottom', 'left'] as const).some(
        (key) => next[key] !== prev[key],
      )
      if (sized) {
        // The radius is read back from the layer's computed style, so apply it before measuring
        glassLayer.style.borderRadius = next.radius != null ? `${next.radius}px` : 'inherit'
        measure()
        // An earlier redraw may have been waiting for the size to settle; a new size cancels it, so ask again
        if (geometry?.stale) settleLater()
      }
      if (next.light === 'pointer' && !unwatch) unwatch = watchPointer(shade)
      if (next.light !== 'pointer' && unwatch) {
        unwatch()
        unwatch = null
      }
      watchElastic()
      syncPresence()
      render()
    },
    destroy() {
      destroyed = true
      cancelAnimationFrame(frame)
      unwatch?.()
      unwatchTransparency()
      touch.destroy()
      stopWatching?.()
      stateObserver?.disconnect()
      observer?.disconnect()
      clearTimeout(settleTimer)
      detachCopy?.()
      svg?.remove()
      copyWrap?.remove()
      tintLayer?.remove()
      if (ownsContainer) glassLayer.remove()
    },
  }
}
