// Glass that merges. A group draws one glass for all its members: their rounded rectangles are unioned with a
// smooth minimum, so members that come close grow a liquid neck between them and flow into one shape.
//
// Members keep their own layout and content; the group only reads where they are. It follows them every frame
// while visible, so members moved by CSS transitions, transforms or springs merge and split on their own.
// Chromium refracts the real backdrop. Safari and Firefox refract a copy of it instead, like a single glass does
// (see backdrop-copy.ts): the copy fills the group's layer and the same filter cuts it to the members' shape.

import { attachBackdropCopy, GLASS_LAYER_ATTRIBUTE } from './backdrop-copy'
import { bezelOf, Field, type RoundRect } from './field'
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
import { createElastic, type Elastic } from './elastic'
import { prepareRoot } from './glass'
import { Highlights, type Look } from './highlights'
import { type Light, lightPoint, watchPointer } from './light'
import { fadeStyle, type FigmaNames, parseColor, resolveLook, tintOf, type Tone, type Variant } from './look'
import { cornerRadius, type MapEffect, type Outset, REFRACTION, resolveOutset } from './optics'
import { carriesContent, prefersReducedTransparency, REDUCED_TRANSPARENCY_BLUR } from './preferences'
import { getSvgBackdropSupport, isWebKit, WEBKIT_MIN_BLUR } from './support'
import { createTouch, fluidityOf, pressLens, PRESS_SWELL, type Touch } from './touch'

export type GlassGroupOptions = FigmaNames & {
  /** A starting point for the settings below: `clear`, `frosted` or `lens`. Settings passed alongside win over it */
  variant?: Variant
  /** Width of the liquid neck between members, in px. 0 joins them without blending. Default 24 */
  smooth?: number
  /** @deprecated Use `refraction`. In 2.0 `depth` will be the width of the curved rim, as in Figma */
  depth?: number
  /** @deprecated Use `frost` */
  blur?: number
  /** Spectral dispersion along the refracting edge, 0 to 3, or false. Default 0.5 */
  dispersion?: number | false
  /** Intensity of the specular rim, 0 to 1, or false. Default 0.5 */
  specular?: number | false
  /** Where the light comes from: an angle in degrees (0 above, 90 right) or 'pointer'. Default top left */
  light?: Light
  /** A color laid over the glass. Any CSS color, usually with some transparency */
  tint?: string
  /** Shade the glass so text reads on it over any backdrop: `dark` for light text, `light` for dark text. `tint`
   * replaces the shade */
  tone?: Tone
  /** How opaque the glass is, 0 to 1. Content on the glass isn't affected. Default 1 */
  opacity?: number
  /** How far past the group's box members may reach and still be glass, in px. Default 64 */
  overflow?: number
}

export type GroupMemberOptions = {
  /** How far the member's glass extends beyond its box */
  outset?: Outset
  /** @deprecated Use `outset: { x }` */
  px?: number
  /** @deprecated Use `outset: { y }` */
  py?: number
  /** Corner radius in px. Defaults to the element's computed `border-radius` */
  radius?: number
  /** Swell under a press, with a small lens forming under the finger */
  pressable?: boolean
  /** Send a ripple through the group's glass from every tap on this member */
  ripple?: boolean
  /** Stretch like a drop while the member moves */
  elastic?: boolean
  /** How strongly the glass reacts: how far `pressable` swells, `ripple` runs high and `elastic` stretches. 0 is rigid,
   * 2 the most liquid. Default 1 */
  fluidity?: number
}

export type GroupMember = {
  update(options: GroupMemberOptions): void
  remove(): void
}

export type GlassGroup = {
  readonly id: string
  /** Makes `element` part of the group's glass */
  add(element: HTMLElement, options?: GroupMemberOptions): GroupMember
  /** Merges new options into the current ones */
  update(options: GlassGroupOptions): void
  destroy(): void
}

type MemberSettings = {
  sides: { top: number; right: number; bottom: number; left: number }
  radius?: number
  pressable: boolean
  ripple: boolean
  /** How much it stretches: the fluidity, or 0 when off */
  elastic: number
  fluidity: number
}
type Member = { settings: MemberSettings; touch: Touch; stretch: Elastic; rect: RoundRect | null }

// Filter regions snap to this grid so moving members don't rewrite the filter every frame
const REGION_STEP = 32
let groupCount = 0

const memberSettings = (options: GroupMemberOptions = {}): MemberSettings => ({
  sides: resolveOutset(options.outset, options.px, options.py),
  radius: options.radius,
  pressable: options.pressable ?? false,
  ripple: options.ripple ?? false,
  elastic: options.elastic ? fluidityOf(options.fluidity) : 0,
  fluidity: fluidityOf(options.fluidity),
})

export function createGlassGroup(root: HTMLElement, options: GlassGroupOptions = {}): GlassGroup {
  let given: GlassGroupOptions = { ...options }
  let current = resolveLook(given)
  const id = `vaso-group-${++groupCount}`
  root.setAttribute('data-vaso-group', id)
  prepareRoot(root)

  const overflow = () => current.overflow ?? 64

  // The glass: one layer refracting the backdrop, cut to the members' shape by the filter
  const layer = document.createElement('span')
  layer.setAttribute('aria-hidden', 'true')
  layer.setAttribute('data-vaso-group-layer', '')
  // Behind the content like a single glass's layer, with the rim canvas on top of it (see GLASS_ROOT_STYLE)
  Object.assign(layer.style, { position: 'absolute', zIndex: '-1', pointerEvents: 'none', userSelect: 'none' })
  // Rim, sheen and shadow, shaded on the GPU from the same field
  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  Object.assign(canvas.style, { position: 'absolute', zIndex: '-1', pointerEvents: 'none' })

  const fade = () => {
    for (const { style } of [layer, canvas]) Object.assign(style, fadeStyle(current.opacity))
  }
  fade()

  const { svg, filter } = createFilter(id)
  setAttributes(filter, { filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' })
  let primitives: Primitive[] = []

  // Without backdrop refraction (Safari, Firefox) the layer holds a copy of the backdrop, filtered with `filter`.
  // WebKit sizes that filter by a frame around the whole copy, so it's written in fractions of the frame, which
  // backdrop-copy.ts measures and fills in
  const copyMode = !getSvgBackdropSupport()
  const framed = copyMode && isWebKit()
  let copyLayer: HTMLElement | null = null
  let detachCopy: ReturnType<typeof attachBackdropCopy> | null = null
  let copyBlur = 0
  // The copy's CSS filter: the SVG filter, then the frost
  const applyCopyFilter = () => {
    if (copyLayer && !destroyed) copyLayer.style.filter = `url(#${id}) blur(${copyBlur}px) saturate(${maps.saturation()})`
  }
  // Maps load before they're shown (see createMapLoader). Chromium too draws the filter without a map while a new
  // <feImage> href loads, so moving members made the glass flash on every frame. Each map is shown once it has loaded,
  // together with the part of the layer it was drawn for: WebKit's crop area, or the filter region elsewhere
  const areas = new Map<string, typeof area>()
  const regions = new Map<string, string>()
  const maps = createMapLoader((href) => {
    if (destroyed) return
    if (framed) area = areas.get(href) ?? area
    else applyRegion(regions.get(href))
    filter.querySelector('feImage')?.setAttribute('href', href)
    // The map and the area it covers change in the same frame
    detachCopy?.refresh()
    applyCopyFilter()
  })
  const shownMap = () => maps.shown()
  // The part of the layer WebKit filters, in layer pixels, matching the cropped map
  let area = { x: 0, y: 0, width: 1, height: 1 }

  root.insertBefore(layer, root.firstChild)
  if (copyMode) {
    // Marked as glass, so this copy and the copies of other glasses leave the layer, rim canvas and filter out
    for (const el of [layer, canvas, svg]) el.setAttribute(GLASS_LAYER_ATTRIBUTE, el === layer ? id : '')
    const copy = createCopyLayer()
    copyLayer = copy.layer
    // Overflow visible in WebKit, which measures a frame around the copy anyway (see glass.ts)
    copyLayer.style.overflow = framed ? 'visible' : 'hidden'
    layer.append(copy.wrap)
    layer.after(canvas, svg)
  } else {
    layer.after(canvas, svg)
    layer.style.backdropFilter = `url(#${id}) saturate(1.2)`
  }

  const members = new Map<HTMLElement, Member>()
  const field = new Field()
  let packed: Float32Array = new Float32Array(0)
  let size = { width: 0, height: 0 }
  let ratio = 1
  let shapeKey = ''
  let shadeKey = ''
  let filterKey = ''
  let region = ''
  let rects: RoundRect[] = []
  let shaded: { x: number; y: number; width: number; height: number } | null = null
  // The widest of the members'
  let bezel = 0
  let visible = true
  let raf = 0
  let destroyed = false
  const urls: string[] = []
  const releaseMap = (url: string) => {
    const index = urls.indexOf(url)
    if (index < 0) return
    urls.splice(index, 1)
    areas.delete(url)
    regions.delete(url)
    URL.revokeObjectURL(url)
  }

  // The filter region, written only with the map it was drawn for (see maps)
  const applyRegion = (next?: string) => {
    if (!next || next === region) return
    region = next
    const [x, y, w, h] = next.split(',')
    filter.setAttribute('x', x)
    filter.setAttribute('y', y)
    filter.setAttribute('width', w)
    filter.setAttribute('height', h)
  }

  const place = () => {
    const pad = `${-overflow()}px`
    for (const el of [layer, canvas]) Object.assign(el.style, { top: pad, left: pad })
    layer.style.right = layer.style.bottom = pad
  }
  place()

  const resize = () => {
    const width = layer.offsetWidth
    const height = layer.offsetHeight
    const nextRatio = Math.min(window.devicePixelRatio || 1, 2)
    if (width === size.width && height === size.height && nextRatio === ratio) return
    size = { width, height }
    ratio = nextRatio
    field.resize(width, height)
    canvas.width = Math.max(1, Math.round(width * ratio))
    canvas.height = Math.max(1, Math.round(height * ratio))
    canvas.style.width = `${width}px`
    canvas.style.height = `${height}px`
    if (copyLayer) {
      copyLayer.style.width = `${width}px`
      copyLayer.style.height = `${height}px`
    }
    shapeKey = shadeKey = filterKey = region = ''
    shaded = null
  }

  const measure = (origin: DOMRect, elapsed: number) => {
    const next: RoundRect[] = []
    for (const [el, member] of members) {
      const { settings, stretch, touch } = member
      const box = el.getBoundingClientRect()
      member.rect = null
      if (!box.width && !box.height) {
        stretch.reset()
        continue
      }
      let { top, right, bottom, left } = settings.sides
      if (settings.elastic) {
        // Positions within the group, so scrolling the page or moving the whole group stretches nothing
        const at = { left: box.left - origin.left, top: box.top - origin.top, right: box.right - origin.left, bottom: box.bottom - origin.top }
        stretch.step(at, settings.elastic, elapsed)
        if (stretch.moving()) {
          const tail = stretch.edges(box.width, box.height)
          top += tail.top
          right += tail.right
          bottom += tail.bottom
          left += tail.left
        }
      }
      const width = box.width + left + right
      const height = box.height + top + bottom
      const limit = Math.min(width, height) / 2
      const swell = 1 + PRESS_SWELL * touch.value()
      const rect = {
        x: box.left - origin.left - left + width / 2,
        y: box.top - origin.top - top + height / 2,
        width: width * swell,
        height: height * swell,
        radius: Math.min(settings.radius ?? cornerRadius(getComputedStyle(el), width, height), limit) * swell,
      }
      member.rect = rect
      next.push(rect)
    }
    return next
  }

  // With reduced transparency, a group whose members carry content frosts over (see REDUCED_TRANSPARENCY_BLUR)
  const isFrosted = () => prefersReducedTransparency() && [...members.keys()].some((el) => carriesContent(el, [el.querySelector(`:scope > [${GLASS_LAYER_ATTRIBUTE}]`)]))

  const writeFilter = () => {
    const frosted = isFrosted()
    const depth = frosted ? 0 : current.depth ?? 1
    const blur = frosted ? Math.max(current.blur ?? 0, REDUCED_TRANSPARENCY_BLUR) : current.blur ?? 0.1
    // The map stores unit vectors, so double the scale to reach the full offset (as a single glass does)
    const scale = 2 * depth * bezel * REFRACTION
    const { spread, spectrum } = dispersionBands({
      bezel,
      depth,
      dispersion: frosted ? false : current.dispersion ?? 0.5,
      shorterSide: Math.max(0, ...rects.map((r) => Math.min(r.width, r.height))),
      copy: copyMode,
    })

    const key = `${scale.toFixed(2)}|${spread.toFixed(2)}|${spectrum?.length ?? 0}|${blur}|${size.width}x${size.height}`
    if (key === filterKey) return
    filterKey = key
    // The whole frame is the region when framed: WebKit misplaces the source for a smaller one. Otherwise the region
    // follows the members (see tick)
    if (framed) setAttributes(filter, filterRegion(true, { x: 0, y: 0, width: 1, height: 1 }))
    primitives = patchFilter(
      filter,
      refractionPrimitives({
        framed,
        // The href is set as the members move, in tick
        map: framed ? {} : { x: 0, y: 0, width: size.width, height: size.height },
        scale,
        spread,
        spectrum,
        // The real backdrop is blurred inside the filter; a copy is blurred by CSS after it
        blur: copyMode ? undefined : blur,
        mask: field.sharpness,
      }),
      primitives,
    )
    // A rebuilt filter lost its map; put back the current one, which may have been drawn before the filter existed
    const image = filter.querySelector('feImage')
    const map = shownMap()
    if (image && !image.getAttribute('href') && map) image.setAttribute('href', map)
    if (copyLayer) {
      copyBlur = framed && blur < WEBKIT_MIN_BLUR ? 0 : blur
      applyCopyFilter()
    }

    // Copy what's behind the group into the layer and keep it aligned
    if (copyLayer && !detachCopy) {
      detachCopy = attachBackdropCopy({
        wrapper: root,
        container: layer,
        layer: copyLayer,
        filter: framed ? filter : null,
        ownBox: false,
        bounds: membersBounds,
        area: framed ? () => area : undefined,
      })
    }
  }

  // Where the members are, in viewport pixels: the part of the backdrop the copy has to cover
  const membersBounds = () => {
    const origin = layer.getBoundingClientRect()
    if (!rects.length) return new DOMRect(origin.left + origin.width / 2, origin.top + origin.height / 2, 0, 0)
    const reach = bezel * Math.abs(current.depth ?? 1) + 8
    const x0 = Math.min(...rects.map((r) => r.x - r.width / 2)) - reach
    const y0 = Math.min(...rects.map((r) => r.y - r.height / 2)) - reach
    const x1 = Math.max(...rects.map((r) => r.x + r.width / 2)) + reach
    const y1 = Math.max(...rects.map((r) => r.y + r.height / 2)) + reach
    return new DOMRect(origin.left + x0, origin.top + y0, x1 - x0, y1 - y0)
  }

  // The tint as numbers for WebGL. The browser resolves it on the canvas, so variables, `currentColor` and theme
  // changes work like anywhere else in CSS
  const resolveTint = () => {
    const tint = tintOf(current)
    if (canvas.style.color !== (tint ?? '')) canvas.style.color = tint ?? ''
    return canvas.style.color ? getComputedStyle(canvas).color : ''
  }

  const look = (tint: string): Look => {
    const color = tint ? parseColor(tint) : null
    const specular = current.specular ?? 0.5
    const s = specular === false ? 0 : Math.min(Math.max(specular, 0), 1)
    return { tint: color ? color[3] : 0.06, tintColor: color ? [color[0], color[1], color[2]] : undefined, rim: 0.35 + s * 1.1, glow: 0.4 * s, shadow: 0.2, sheen: 0.25 * s, rimWidth: 1.4 }
  }

  let lastTick = 0
  const tick = (now: number) => {
    raf = requestAnimationFrame(tick)
    if (destroyed) return
    if (!visible) {
      lastTick = 0
      return
    }
    const t = now / 1000
    const elapsed = lastTick ? t - lastTick : 0
    if (!lastTick) for (const { stretch } of members.values()) stretch.reset()
    lastTick = t
    resize()
    if (!size.width || !size.height) return
    const origin = layer.getBoundingClientRect()
    let touched = false
    for (const { touch } of members.values()) {
      if (!touch.active()) continue
      touch.step(t, Math.min(0.05, elapsed))
      // Once more after it settles, to draw the glass at rest
      touched = true
    }
    rects = measure(origin, elapsed)

    const nextShape = rects.map((r) => `${r.x.toFixed(1)},${r.y.toFixed(1)},${r.width.toFixed(1)},${r.height.toFixed(1)},${r.radius.toFixed(1)}`).join(';') + `|${current.smooth ?? 24}`
    const light = lightPoint(current.light, origin, size.width, size.height)
    const specular = current.specular
    // The light as direction and distance from the glass, coarsely: a pointer moving a pixel shouldn't re-shade
    const lx = light.x - size.width / 2
    const ly = light.y - size.height / 2
    const lightKey = `${Math.round((Math.atan2(ly, lx) * 180) / Math.PI / 2)},${Math.round(Math.log2(Math.hypot(lx, ly) + 1) * 3)}`
    const tint = resolveTint()
    const nextShade = `${nextShape}|${lightKey}|${specular}|${tint}`

    if (nextShape !== shapeKey || touched) {
      // When decoding falls behind, leave the shape dirty and draw the latest position
      // once a slot opens. Keep the displayed map alive until a newer one loads.
      if (urls.length - urls.indexOf(shownMap()) - 1 >= 3) {
        shapeKey = ''
        return
      }
      shapeKey = nextShape
      bezel = Math.max(1, ...rects.map(bezelOf))
      field.sample(rects, current.smooth ?? 24)

      // Only the area around the members is filtered; the rest of the layer costs nothing on the GPU
      let crop: [number, number, number, number] | undefined
      let nextArea = area
      let nextRegion = region
      if (rects.length) {
        const reach = bezel * Math.abs(current.depth ?? 1) + 24
        const x0 = Math.max(0, Math.floor((Math.min(...rects.map((r) => r.x - r.width / 2)) - reach) / REGION_STEP) * REGION_STEP)
        const y0 = Math.max(0, Math.floor((Math.min(...rects.map((r) => r.y - r.height / 2)) - reach) / REGION_STEP) * REGION_STEP)
        const x1 = Math.min(size.width, Math.ceil((Math.max(...rects.map((r) => r.x + r.width / 2)) + reach) / REGION_STEP) * REGION_STEP)
        const y1 = Math.min(size.height, Math.ceil((Math.max(...rects.map((r) => r.y + r.height / 2)) + reach) / REGION_STEP) * REGION_STEP)
        if (framed) {
          // WebKit filters on the CPU and its filter region has to be the whole frame, so the primitives are cut
          // down to the members instead, with the map cropped to the same cells
          const cw = size.width / field.cols
          const ch = size.height / field.rows
          crop = [Math.floor(x0 / cw), Math.floor(y0 / ch), Math.ceil(x1 / cw), Math.ceil(y1 / ch)]
          crop[2] = Math.max(crop[0] + 1, Math.min(field.cols, crop[2]))
          crop[3] = Math.max(crop[1] + 1, Math.min(field.rows, crop[3]))
          nextArea = { x: crop[0] * cw, y: crop[1] * ch, width: (crop[2] - crop[0]) * cw, height: (crop[3] - crop[1]) * ch }
        } else {
          nextRegion = `${x0},${y0},${Math.max(1, x1 - x0)},${Math.max(1, y1 - y0)}`
        }
      } else if (framed) {
        crop = [0, 0, 1, 1]
        nextArea = { x: 0, y: 0, width: size.width / field.cols, height: size.height / field.rows }
      }

      // Presses and ripples bend the glass the group draws, so a ripple runs on into the members it has merged with
      const effects: MapEffect[] = []
      for (const { touch, rect } of members.values()) {
        if (!touch.active() || !rect) continue
        const effect = touch.effect(t, pressLens(rect.width, rect.height))
        // As strong as the member it's on
        const strength = bezelOf(rect) / bezel
        const own = { x: 0, y: 0 }
        effects.push((x, y, depth, out) => {
          own.x = own.y = 0
          effect(x, y, depth, own)
          out.x += own.x * strength
          out.y += own.y * strength
        })
      }
      const url = field.draw(bezel, crop, effects)
      urls.push(url)
      // The filter gets the map once it has loaded, together with what it covers (see maps)
      if (framed) areas.set(url, nextArea)
      else regions.set(url, nextRegion)
      maps.request(url, releaseMap)
      // Keep the map on screen, and the ones after it that may still be loading
      while (urls.length > 3 && urls[0] !== shownMap()) releaseMap(urls[0])
    }
    writeFilter()

    if (nextShade !== shadeKey) {
      shadeKey = nextShade
      const gl = Highlights.shared()
      if (gl) {
        const grid = field.pack(packed)
        packed = grid.data
        // The sampled part of the grid already covers the members plus their shadow; shade only that
        const [c0, r0, c1, r1] = field.region
        const toCanvas = ratio / field.scale
        const x = Math.max(0, Math.floor(c0 * toCanvas))
        const y = Math.max(0, Math.floor(r0 * toCanvas))
        const area = {
          x,
          y,
          width: Math.max(0, Math.min(canvas.width, Math.ceil((c1 + 1) * toCanvas)) - x),
          height: Math.max(0, Math.min(canvas.height, Math.ceil((r1 + 1) * toCanvas)) - y),
        }
        // Clear where the glass was last frame too, so nothing is left behind as it moves
        const clear = shaded
          ? {
              x: Math.min(shaded.x, area.x),
              y: Math.min(shaded.y, area.y),
              width: Math.max(shaded.x + shaded.width, area.x + area.width) - Math.min(shaded.x, area.x),
              height: Math.max(shaded.y + shaded.height, area.y + area.height) - Math.min(shaded.y, area.y),
            }
          : { x: 0, y: 0, width: canvas.width, height: canvas.height }
        gl.draw({ look: look(tint), light }, grid, field.scale, ratio, canvas, area, clear)
        shaded = area
      }
    }
  }

  const observer = new IntersectionObserver(([entry]) => (visible = entry.isIntersecting), { rootMargin: '100px' })
  observer.observe(root)
  // The group re-checks the light every frame anyway; subscribing only keeps the shared pointer listener running
  const followPointer = () => {}
  let unwatch = current.light === 'pointer' ? watchPointer(followPointer) : null
  raf = requestAnimationFrame(tick)

  return {
    id,
    add(element, options) {
      members.get(element)?.touch.destroy()
      const member: Member = {
        settings: memberSettings(options),
        // The group draws every frame anyway, so a press has nothing to wake
        touch: createTouch(
          element,
          () => member.settings,
          (x, y) => {
            const origin = layer.getBoundingClientRect()
            return { x: x - origin.left, y: y - origin.top }
          },
          () => {},
        ),
        stretch: createElastic(true),
        rect: null,
      }
      members.set(element, member)
      shapeKey = ''
      return {
        update(next) {
          if (members.get(element) !== member) return
          member.settings = memberSettings(next)
          if (!member.settings.elastic) member.stretch.reset()
          shapeKey = ''
        },
        remove() {
          member.touch.destroy()
          if (members.get(element) !== member) return
          members.delete(element)
          shapeKey = ''
        },
      }
    },
    update(options) {
      const next = { ...given, ...options }
      if ((Object.keys(next) as (keyof GlassGroupOptions)[]).every((key) => next[key] === given[key])) return
      const wasPointer = current.light === 'pointer'
      given = next
      current = resolveLook(given)
      fade()
      if (current.light === 'pointer' && !wasPointer) unwatch = watchPointer(followPointer)
      if (current.light !== 'pointer' && wasPointer) {
        unwatch?.()
        unwatch = null
      }
      place()
      shapeKey = shadeKey = ''
    },
    destroy() {
      destroyed = true
      cancelAnimationFrame(raf)
      observer.disconnect()
      unwatch?.()
      for (const { touch } of members.values()) touch.destroy()
      detachCopy?.()
      layer.remove()
      canvas.remove()
      svg.remove()
      while (urls.length) releaseMap(urls[0])
      root.removeAttribute('data-vaso-group')
    },
  }
}
