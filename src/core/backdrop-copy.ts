// Backdrop copies for browsers that can't refract the real backdrop (Safari, Firefox).
//
// Those browsers ignore SVG filters in `backdrop-filter`, but do apply them through `filter`. So each
// glass clones the content behind it into itself, keeps the clone aligned every frame, and refracts it.

import { ID_ATTRIBUTE, PSEUDO_ATTRIBUTE, refreshStyles, removeStyles, repeatStyles, replaceId } from './copy-styles'
import { cornerRadius } from './optics'
import { isWebKit } from './support'

/** Marks a glass's root element */
export const GLASS_ROOT_ATTRIBUTE = 'data-vaso-root'
/** Marks a glass's layer (the element carrying the filter), which clones leave out */
export const GLASS_LAYER_ATTRIBUTE = 'data-vaso'
/** Marks the WebKit copy filter's primitives, which are placed at the glass inside the frame */
export const FRAME_ATTRIBUTE = 'data-vaso-frame'
/** A displacement scale in pixels, for WebKit's copy filter to convert to the frame's units */
export const FRAME_SCALE_ATTRIBUTE = 'data-vaso-scale'
/** Marks the color matrix that rescales the displacement map's axes to the frame */
export const FRAME_AXES_ATTRIBUTE = 'data-vaso-axes'

// Cloning a large subtree on every change costs more than the effect is worth; those glasses stay frosted.
// Only elements behind the glass count: the rest of the source is copied as empty boxes
const MAX_SOURCE_ELEMENTS = 400
// Finding what's behind the glass reads every element's rect, so sources larger than this aren't scanned
const MAX_SCANNED_ELEMENTS = 5000
// How far around the glass its copy reaches, as a multiple of the glass's longer side. Glass that moves past it
// (a dragged lens) is cloned again around its new place
const REGION_MARGIN = 1
// Glass passing its own bounds (a group) can span a whole demo; reaching that far again around it would copy the page
const MAX_BOUNDS_MARGIN = 160
// How far inside the glass's edge its copy ends, leaving the rim to the specular highlight
const RIM_INSET = 1.5
// Room the frame leaves around the measured copy, for what paints outside boxes (shadows, outlines), and the grid it
// snaps to, so a moving glass only rewrites the filter now and then
const FRAME_PADDING = 32
const FRAME_STEP = 64
// WebKit runs the copy's SVG filter on the CPU, over the whole frame, every time anything in it changes. A large copy
// that changes every frame (a drifting or dragged lens over a photo) can't keep up at device resolution, so while it
// moves it's filtered at a lower one: at most this many device pixels, at no less than the lowest of these
// resolutions, back to full resolution once it rests
const MOVING_PIXEL_BUDGET = 1_000_000
const MOVING_RESOLUTIONS = [1, 0.75, 0.5]
// Changes this close together are motion, and this long without one is rest, in ms
const MOTION_GAP = 100
const REST_DELAY = 250
// Minimum time between re-clones while the source keeps changing (transitions, typing, ...)
const RECLONE_INTERVAL = 100
// Video mirrors are drawn at device resolution, capped to keep large glasses cheap
const MAX_MIRROR_PIXEL_RATIO = 2
// Longest a replacement clone waits for its images and videos before it's shown anyway
const MAX_READY_WAIT = 1000
// Visibility is reported a frame late, so glass this close to the viewport keeps updating and is already
// aligned when it scrolls into view
const VISIBILITY_MARGIN = '100px'
// How often a resting copy checks the styles it copied (theme changes), and for how long after a transition starts
// it checks every frame instead, in ms
const SIGNATURE_INTERVAL = 250
const TRANSITION_WINDOW = 1000

// How far a glass may overhang an ancestor that still counts as its backdrop, in px
const COVER_TOLERANCE = 2

const FOCUSABLE = 'a[href], area[href], button, input, select, textarea, iframe, summary, [tabindex], [contenteditable]'

// Inherited text styles, copied onto the clone root so it renders like the source in its new place
const INHERITED_PROPERTIES = [
  'color',
  'font-family',
  'font-size',
  'font-style',
  'font-weight',
  'font-variant',
  'line-height',
  'letter-spacing',
  'word-spacing',
  'text-align',
  'text-transform',
  'text-indent',
  'white-space',
  'direction',
] as const

type MediaPair =
  | { type: 'video'; source: HTMLVideoElement; clone: HTMLCanvasElement; drawnTime?: number }
  /** `seen`: something has been read from it. Until then it may show what can't be read (see isBlind) */
  | { type: 'canvas'; source: HTMLCanvasElement; clone: HTMLCanvasElement; seen?: boolean }

type Glass = {
  wrapper: HTMLElement
  container: HTMLElement
  layer: HTMLElement
  /** WebKit's copy filter, written relative to a frame around the copy */
  filter?: SVGFilterElement | null
  /** Whether the wrapper's own background and border are refracted too. Default true */
  ownBox?: boolean
  /** The area the copy has to cover, in viewport pixels. Defaults to the container's box; a group passes its members' */
  bounds?: () => DOMRect
  /** The part of the container the filter works on, in its pixels. Defaults to all of it. WebKit filters on the CPU,
   * so a group whose members cover a corner of its layer only pays for that corner */
  area?: () => { x: number; y: number; width: number; height: number }
}

const isTransparent = (color: string) =>
  color === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(color) || /\/\s*0\)$/.test(color)

// Glass layers hold the copies, and glass filters change with every setting; neither is backdrop content
const isGlassInternal = (node: Node) =>
  !!(node instanceof Element ? node : node.parentElement)?.closest(
    `[${GLASS_LAYER_ATTRIBUTE}], [${GLASS_ROOT_ATTRIBUTE}] > svg`,
  )

// Solid color behind an element, so transparent parts of the clone don't reveal the real content
function backgroundBehind(element: HTMLElement) {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const color = getComputedStyle(node).backgroundColor
    if (!isTransparent(color)) return color
  }
  return 'white'
}

/** An area relative to a source element's border box */
type Region = { left: number; top: number; right: number; bottom: number }

// The area a copy covers: the glass, and as far around it as the glass may move before it's cloned again
const boundsOf = (glass: Glass) => glass.bounds?.() ?? glass.container.getBoundingClientRect()

function regionAround(glass: Glass, sourceRect: DOMRect): Region {
  const rect = boundsOf(glass)
  const margin = Math.min(Math.max(rect.width, rect.height) * REGION_MARGIN, glass.bounds ? MAX_BOUNDS_MARGIN : Infinity)
  return {
    left: rect.left - sourceRect.left - margin,
    top: rect.top - sourceRect.top - margin,
    right: rect.right - sourceRect.left + margin,
    bottom: rect.bottom - sourceRect.top + margin,
  }
}

const intersects = (a: DOMRect, b: DOMRect) => a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom

const overlaps = (rect: DOMRect, region: Region, sourceRect: DOMRect) =>
  rect.right - sourceRect.left > region.left &&
  rect.left - sourceRect.left < region.right &&
  rect.bottom - sourceRect.top > region.top &&
  rect.top - sourceRect.top < region.bottom

const contains = (rect: DOMRect, region: Region, sourceRect: DOMRect) =>
  rect.left - sourceRect.left >= region.left &&
  rect.right - sourceRect.left <= region.right &&
  rect.top - sourceRect.top >= region.top &&
  rect.bottom - sourceRect.top <= region.bottom

// Replaced elements would load (or play) again if cloned, so their placeholders are plain boxes
const REPLACED = /^(IMG|VIDEO|AUDIO|IFRAME|OBJECT|EMBED|PICTURE|CANVAS)$/

// Other documents. They can't be drawn into the copy, and cloning one would load its page again
const SEALED = /^(IFRAME|OBJECT|EMBED)$/

// Stands in for a subtree that isn't behind the glass: an empty, invisible box of the same size, so the
// content that is behind the glass keeps its place
function placeholderFor(element: Element) {
  if (!(element instanceof HTMLElement)) return element.cloneNode(false) as Element
  const style = getComputedStyle(element)
  const replaced = REPLACED.test(element.tagName)
  const placeholder = replaced ? document.createElement('span') : (element.cloneNode(false) as HTMLElement)
  if (replaced) {
    for (const name of ['class', 'style']) {
      const value = element.getAttribute(name)
      if (value !== null) placeholder.setAttribute(name, value)
    }
  }
  Object.assign(placeholder.style, {
    display: style.display === 'inline' ? 'inline-block' : style.display,
    boxSizing: 'border-box',
    width: `${element.offsetWidth}px`,
    height: `${element.offsetHeight}px`,
    minWidth: '0',
    minHeight: '0',
    maxWidth: 'none',
    maxHeight: 'none',
    flex: 'none',
    visibility: 'hidden',
  })
  replaceId(placeholder, element.id)
  detachControl(placeholder)
  // Not a glass anymore, so empty glass cleanup keeps it
  placeholder.removeAttribute(GLASS_ROOT_ATTRIBUTE)
  return placeholder
}

// Holds the place of something left out among its siblings, for rules that count them (`:nth-child()`)
function standInFor(element: Element) {
  const standIn = document.createElement(REPLACED.test(element.tagName) || element.tagName.includes('-') ? 'span' : element.tagName)
  if (element.classList.length) standIn.className = element.classList.value
  standIn.style.setProperty('display', 'none', 'important')
  detachControl(standIn)
  return standIn
}

// An element that's stacked by its z-index among the others in the same stacking context
type Layer = { element: Element; z: number }

const isPositioned = (style: CSSStyleDeclaration) => style.position !== 'static'

// Whether everything in an element is stacked together, as one layer of what's around it
function isolates(element: Element, style: CSSStyleDeclaration) {
  if (/^(fixed|sticky)$/.test(style.position) || style.opacity !== '1') return true
  if (style.zIndex !== 'auto' && (isPositioned(style) || (element.parentElement && /flex|grid/.test(getComputedStyle(element.parentElement).display)))) return true
  const effects = ['transform', 'translate', 'rotate', 'scale', 'filter', 'backdrop-filter', 'perspective', 'clip-path', 'mask-image', 'mix-blend-mode', 'isolation']
  return (
    effects.some((name) => !/^(none|normal|auto|)$/.test(style.getPropertyValue(name))) ||
    /paint|layout|strict|content/.test(style.contain) ||
    /transform|opacity|filter|perspective/.test(style.willChange)
  )
}

// The layers an element is in, from the outside in. The last one may be positioned without isolating what's in it
function layersOf(element: Element | null, known: Map<Element, Layer[]>): Layer[] {
  if (!element) return []
  const found = known.get(element)
  if (found) return found
  const outer = layersOf(element.parentElement, known)
  const style = getComputedStyle(element)
  const isolating = isolates(element, style)
  let layers = outer
  if (isolating || isPositioned(style)) {
    const last = outer[outer.length - 1]
    // What isolates is stacked next to a positioned element around it that doesn't, instead of in it
    const around = last && !isolates(last.element, getComputedStyle(last.element)) ? outer.slice(0, -1) : outer
    layers = [...around, { element, z: isolating && style.zIndex !== 'auto' ? parseInt(style.zIndex, 10) || 0 : 0 }]
  }
  known.set(element, layers)
  return layers
}

// Whether one element is painted over another that has layers `below`
function isOver(layers: Layer[], below: Layer[]) {
  const i = below.findIndex((layer, i) => layer.element !== layers[i]?.element)
  if (i < 0) return layers.length > below.length
  const [a, b] = [layers[i], below[i]]
  if (!a) return b.z < 0
  if (a.z !== b.z) return a.z > b.z
  return !!(b.element.compareDocumentPosition(a.element) & Node.DOCUMENT_POSITION_FOLLOWING)
}

// Copies what's in an element's shadow root, which cloning leaves out. Custom elements are left alone, since their
// clones render themselves. `roots` collects the originals, to watch them
function copyShadow(element: Element, clone: Element, roots: ShadowRoot[]) {
  const from = element.shadowRoot
  if (!from || clone.shadowRoot || customElements.get(clone.localName)) return
  const originals = [...from.querySelectorAll('*')]
  if (originals.length > MAX_SOURCE_ELEMENTS) return
  const to = clone.attachShadow({ mode: 'open' })
  to.append(...[...from.childNodes].map((child) => child.cloneNode(true)))
  // Constructed style sheets aren't among the nodes
  if (from.adoptedStyleSheets?.length) to.adoptedStyleSheets = from.adoptedStyleSheets
  roots.push(from)
  const copies = [...to.querySelectorAll('*')]
  originals.forEach((original, i) => copyShadow(original, copies[i], roots))
  for (const script of to.querySelectorAll('script')) script.remove()
}

function hasVisibleContent(element: Element, style: CSSStyleDeclaration) {
  if (element.shadowRoot?.childElementCount) return true
  if (/^(IMG|VIDEO|CANVAS|SVG|PICTURE)$/i.test(element.tagName)) return true
  if (!isTransparent(style.backgroundColor) || style.backgroundImage !== 'none') return true
  for (const child of element.childNodes) {
    if (child.nodeType === Node.TEXT_NODE && child.textContent!.trim()) return true
  }
  return false
}

const TOO_LARGE = 'too-large'

// The copy's root, without children. <body> (or <html>) can be the backdrop when nothing nearer paints behind the
// glass, but its copy can't be another <body> placed in the page: a nested one is invalid, and browsers refuse
// aria-hidden on a <body>, so the copy and its controls stayed exposed to assistive technology (see detachClone).
// It becomes a <div> with the same attributes instead, and since rules written for the tag (`body { ... }`) no
// longer match, it carries the source's computed styles inline. detachClone and the copy's placement override
// whatever of those doesn't belong on a copy (position, offsets, size)
function cloneRoot(source: HTMLElement) {
  if (source !== document.body && source !== document.documentElement) return source.cloneNode(false) as HTMLElement
  const root = document.createElement('div')
  for (const { name, value } of source.attributes) root.setAttribute(name, value)
  writeStyle(root, getComputedStyle(source))
  return root
}

function writeStyle(element: HTMLElement, style: CSSStyleDeclaration) {
  for (const property of style) {
    // Computed colors are never `currentcolor`, and written out, <body>'s would paint the text of everything in it
    const value = style.getPropertyValue(property)
    element.style.setProperty(property, property.includes('color') && property !== 'color' && value === style.color ? 'currentcolor' : value)
  }
}

// A page's background is often a `body::before` that's placed by the page or the window. Only an element can be put in
// its place by hand (see isLoose), so it becomes one
function clonePseudo(source: HTMLElement, root: HTMLElement, pseudo: 'before' | 'after'): Loose | null {
  const style = getComputedStyle(source, `::${pseudo}`)
  const position = style.position as Loose['position']
  if (source !== document.body || style.content === 'none' || !/^(absolute|fixed)$/.test(position)) return null
  if (position === 'absolute' && holds(getComputedStyle(source), false)) return null
  const clone = document.createElement('span')
  writeStyle(clone, style)
  clone.textContent = style.content.match(/^"((?:\\.|[^"\\])*)"$/)?.[1] ?? ''
  if (pseudo === 'before') root.prepend(clone)
  else root.append(clone)
  root.setAttribute(PSEUDO_ATTRIBUTE, `${root.getAttribute(PSEUDO_ATTRIBUTE) ?? ''} ${pseudo}`.trim())
  const px = (...values: string[]) => values.reduce((sum, value) => sum + (parseFloat(value) || 0), 0)
  // Its box without its transform, in the window
  const rect = () => {
    const s = getComputedStyle(source, `::${pseudo}`)
    const inner = s.boxSizing === 'border-box'
    const width = px(s.width, ...(inner ? [] : [s.paddingLeft, s.paddingRight, s.borderLeftWidth, s.borderRightWidth]))
    const height = px(s.height, ...(inner ? [] : [s.paddingTop, s.paddingBottom, s.borderTopWidth, s.borderBottomWidth]))
    const page = position === 'fixed' ? { x: 0, y: 0 } : { x: window.scrollX, y: window.scrollY }
    return new DOMRect(px(s.left, s.marginLeft) - page.x, px(s.top, s.marginTop) - page.y, width, height)
  }
  return { rect, style: () => getComputedStyle(source, `::${pseudo}`), clone, position, transform: style.transform, left: 0, top: 0, x: 0, y: 0, size: '' }
}

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement

// A copied control must not take part in the page: its form would send it too, and wait for it to be filled in, and a
// copied radio button or <details> would switch off the original of the same name
function detachControl(clone: Element) {
  if (/^(INPUT|TEXTAREA|SELECT|BUTTON|OUTPUT|FIELDSET|DETAILS|FORM)$/.test(clone.tagName)) {
    clone.removeAttribute('name')
    // No form has an empty id, so it belongs to none
    if (!/^(DETAILS|FORM)$/.test(clone.tagName)) clone.setAttribute('form', '')
  }
  clone.removeAttribute('autofocus')
  clone.removeAttribute('autoplay')
}

// What somebody typed or chose isn't in the attributes, and changes without a mutation
function syncField([source, clone]: [Field, Field]) {
  if (source instanceof HTMLSelectElement) {
    const select = clone as HTMLSelectElement
    if (select.selectedIndex !== source.selectedIndex) select.selectedIndex = source.selectedIndex
    return
  }
  // A file can only be chosen by hand
  if (source.type !== 'file' && clone.value !== source.value) clone.value = source.value
  if (source instanceof HTMLInputElement) {
    const input = clone as HTMLInputElement
    if (input.checked !== source.checked) input.checked = source.checked
    if (input.indeterminate !== source.indeterminate) input.indeterminate = source.indeterminate
  }
}

/** A copied element that isn't placed by anything in the copy (see isLoose), and where it was last put */
type Loose = {
  /** Where the original is, and its style */
  rect: () => DOMRect
  style: () => CSSStyleDeclaration
  clone: HTMLElement
  position: 'absolute' | 'fixed' | 'sticky'
  /** The original's transform, if `rect` leaves it out */
  transform?: string
  left: number
  top: number
  x: number
  y: number
  size: string
}

// Whether positioned content inside an element is placed by it
const holds = (style: CSSStyleDeclaration, fixed: boolean) =>
  (!fixed && style.position !== 'static') || [style.transform, style.filter, style.perspective].some((value) => value !== 'none')

// Positioned content may be placed by something further up than the source: the page, or the window. In the copy that
// would be the copy's root, which is always positioned, or the glass itself, so it's put in its place by hand
function isLoose(element: Element, source: Element, position: string) {
  // It sticks to a part of the page that scrolls, which the copy doesn't
  if (position === 'sticky') return true
  const fixed = position === 'fixed'
  for (let node = element.parentElement; node && node !== source; node = node.parentElement) {
    if (holds(getComputedStyle(node), fixed)) return false
  }
  return fixed || !holds(getComputedStyle(source), false)
}

// The margin above the first thing in a box moves the box itself down, unless something keeps it in. The copy's root
// always keeps it in, and already is where the source ended up, so that margin would count twice
function dropEscapedMargin(source: HTMLElement, clones: Map<Element, Element>) {
  for (let node: HTMLElement | null = source; node; ) {
    let first: HTMLElement | undefined
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE && child.textContent!.trim()) return
      if (!(child instanceof HTMLElement)) continue
      const style = getComputedStyle(child)
      if (style.display === 'none' || style.float !== 'none' || /^(absolute|fixed)$/.test(style.position)) continue
      first = child
      break
    }
    if (!first) return
    const margin = parseFloat(getComputedStyle(first).marginTop) || 0
    // It's still inside if the first thing starts below the box. Measured without transforms, in whole pixels.
    // <body> has no offset of its own: what's in it is measured from the page
    const top = node === document.body ? node.getBoundingClientRect().top + window.scrollY : first.offsetParent === node ? -node.clientTop : node.offsetTop
    const below: number = first.offsetTop - top
    if (Math.abs(below) > Math.max(1, Math.abs(margin) / 2)) return
    const clone = clones.get(first)
    if (margin && clone) (clone as HTMLElement).style.marginTop = '0'
    node = first
  }
}

// Clone `source` without glass layers and without what paints above this glass. Only what lies around the
// glass is copied; the rest of the source becomes placeholders. Returns null when there is nothing left
// worth refracting, or TOO_LARGE when even that is too much to clone
function cloneBackdrop(source: HTMLElement, glass: Glass) {
  const all = [source, ...source.querySelectorAll('*')]
  if (all.length > MAX_SCANNED_ELEMENTS) return TOO_LARGE

  // What overlaps the region, and its ancestors. Descendants can overflow their parents, so check every one
  const sourceRect = source.getBoundingClientRect()
  const region = regionAround(glass, sourceRect)
  const kept = new Set<Element>([source])
  for (const element of all) {
    if (kept.has(element) || !overlaps(element.getBoundingClientRect(), region, sourceRect)) continue
    for (let node: Element | null = element; node && !kept.has(node); node = node.parentElement) kept.add(node)
  }

  // Build the clone from kept elements only. Glass internals and this glass are left out entirely, and inline
  // elements are copied whole, since an empty inline box would reflow the line it's on
  const clones = new Map<Element, Element>()
  let pruned = false
  // Keeps the glass's own place among what's around it
  let space: HTMLElement | null = null
  const build = (element: Element, whole: boolean) => {
    const clone = element === source ? cloneRoot(source) : SEALED.test(element.tagName) ? placeholderFor(element) : (element.cloneNode(false) as Element)
    clones.set(element, clone)
    if (clones.size > MAX_SOURCE_ELEMENTS || SEALED.test(element.tagName)) return clone
    // Columns are filled again in the copy, so they need all there is
    const { columnCount, columnWidth } = getComputedStyle(element)
    whole ||= columnCount !== 'auto' || columnWidth !== 'auto'
    for (const child of element.childNodes) {
      if (!(child instanceof Element)) {
        clone.appendChild(child.cloneNode(false))
      } else if (child === glass.wrapper) {
        if (/^(absolute|fixed)$/.test(getComputedStyle(child).position)) clone.appendChild(standInFor(child))
        else clone.appendChild((space = placeholderFor(child) as HTMLElement))
      } else if (isGlassInternal(child)) {
        continue
      } else if (whole || kept.has(child)) {
        clone.appendChild(build(child, whole))
      } else if (child instanceof HTMLElement && getComputedStyle(child).display === 'inline') {
        clone.appendChild(build(child, true))
      } else if (child instanceof HTMLElement && /^(absolute|fixed)$/.test(getComputedStyle(child).position)) {
        // Out of flow, so leaving it out moves nothing that is behind the glass
        clone.appendChild(standInFor(child))
        pruned = true
      } else {
        clone.appendChild(placeholderFor(child))
        pruned = true
      }
    }
    return clone
  }
  const root = build(source, false) as HTMLElement
  if (clones.size > MAX_SOURCE_ELEMENTS) return TOO_LARGE

  const known = new Map<Element, Layer[]>()
  const glassLayers = layersOf(glass.wrapper, known)
  const removed = new Set<Element>()
  // Content painted above the glass, left out of the copy
  const above: Element[] = []
  const media: MediaPair[] = []
  const sealed: Element[] = []
  const loose: Loose[] = []
  const shadows: ShadowRoot[] = []
  const scrollers: Array<[HTMLElement, HTMLElement]> = []
  const fields: Array<[Field, Field]> = []
  const loading: Array<() => Promise<unknown>> = []
  let hasContent = false

  clones.forEach((cloneElement, sourceElement) => {
    // SVG content goes through here too; it only needs what HTMLElement and SVGElement share
    const element = sourceElement as HTMLElement
    const clone = cloneElement as HTMLElement
    if (element.parentElement && removed.has(element.parentElement)) {
      removed.add(element)
      return
    }
    const style = getComputedStyle(element)
    let final = clone
    // Drop glass layers (and their filters) but keep a glass's own content: like in Chromium, content
    // under a glass layer is part of its backdrop
    const isGlassLayer =
      element.hasAttribute(GLASS_LAYER_ATTRIBUTE) ||
      (element.tagName.toLowerCase() === 'svg' && !!element.parentElement?.hasAttribute(GLASS_ROOT_ATTRIBUTE))
    // Content that's stacked above the glass isn't behind it. The glass's ancestors always stay
    const isAbove = !element.contains(glass.container) && isOver(layersOf(element, known), glassLayers)
    // This glass moves on its own, so its box gets a separate copy (see cloneOwnBox)
    if (element === glass.wrapper || isGlassLayer || isAbove || style.display === 'none') {
      if (isAbove) above.push(element)
      removed.add(element)
      if (isGlassLayer) clone.remove()
      // Leaves its room, unless it takes up none
      else clone.replaceWith(isAbove && !/^(absolute|fixed)$/.test(style.position) && style.display !== 'none' ? placeholderFor(element) : standInFor(element))
      return
    }
    // The glass is in here too, so these apply to it already, and to the copy with it
    if (element.contains(glass.wrapper)) {
      Object.assign(clone.style, { opacity: '1', filter: 'none', maskImage: 'none', clipPath: 'none', mixBlendMode: 'normal' })
      // A filter also makes it what the content in it is placed by
      if (element !== source && style.filter !== 'none' && style.position === 'static') Object.assign(clone.style, { position: 'relative', inset: 'auto' })
    }
    hasContent ||= style.visibility !== 'hidden' && hasVisibleContent(element, style)
    replaceId(clone, element.id)
    detachControl(clone)
    copyShadow(element, clone, shadows)
    for (const [, url] of style.backgroundImage.matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
      loading.push(() => {
        const image = new Image()
        image.src = url
        return image.decode()
      })
    }
    if (element instanceof HTMLImageElement && clone instanceof HTMLImageElement) {
      loading.push(() => clone.decode())
    } else if (element instanceof HTMLVideoElement && clone instanceof HTMLVideoElement) {
      // Mirror videos into a canvas instead of playing a second copy: a cloned video needs its own
      // decode, drifts, and is blocked by autoplay policies (Safari requires the `muted` attribute,
      // which React only sets as a property)
      const mirror = document.createElement('canvas')
      for (const name of ['class', 'style', ID_ATTRIBUTE]) {
        const value = clone.getAttribute(name)
        if (value !== null) mirror.setAttribute(name, value)
      }
      clone.replaceWith(mirror)
      final = mirror
      media.push({ type: 'video', source: element, clone: mirror })
    } else if (element instanceof HTMLCanvasElement && clone instanceof HTMLCanvasElement) {
      media.push(mirrorCanvas(element, clone))
    } else if (SEALED.test(element.tagName) && style.visibility !== 'hidden') {
      sealed.push(element)
    }
    const position = style.position as Loose['position']
    if (element !== source && /^(absolute|fixed|sticky)$/.test(position) && isLoose(element, source, position)) {
      loose.push({ rect: () => element.getBoundingClientRect(), style: () => getComputedStyle(element), clone: final, position, left: 0, top: 0, x: 0, y: 0, size: '' })
    }
    // Scripts scroll boxes with hidden overflow too, as carousels do
    const scrolls = /auto|scroll|hidden/.test(style.overflow) && (element.scrollHeight > element.clientHeight || element.scrollWidth > element.clientWidth)
    if (scrolls) scrollers.push([element, clone])
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName)) fields.push([element, clone] as unknown as [Field, Field])
  })

  if (!hasContent) return null

  // Glasses without content of their own leave empty wrappers behind; drop them, and unmark the rest
  for (const glassRoot of root.querySelectorAll(`[${GLASS_ROOT_ATTRIBUTE}]`)) {
    if (!glassRoot.childElementCount && !glassRoot.textContent!.trim()) glassRoot.remove()
    else glassRoot.removeAttribute(GLASS_ROOT_ATTRIBUTE)
  }

  for (const pseudo of ['before', 'after'] as const) {
    const item = clonePseudo(source, root, pseudo)
    if (item) loose.push(item)
  }
  if (space) clones.set(glass.wrapper, space)
  dropEscapedMargin(source, clones)
  applySourceStyles(root, source)
  detachClone(root)
  repeatStyles(root, source)

  // Resolves once images have decoded and videos have a frame, so swapping clones never flashes empty
  const ready = () =>
    Promise.race([
      Promise.allSettled(loading.map((load) => load())),
      new Promise((resolve) => setTimeout(resolve, MAX_READY_WAIT)),
    ])
  // A pruned copy only covers its region, so it has to be cloned again once the glass leaves it
  return { source, root, grows: grows(source), media, sealed, loose, shadows, scrollers, scrolled: new Map<Element, { top: number; left: number; start: { top: number; left: number } }>(), fields, space: space as HTMLElement | null, ready, kept, above, region: pruned ? region : undefined }
}

// Make a clone a static picture, placed with left/top by the copy. Drop the original's own offsets,
// transforms and animations, since its measured rect already includes them. Keep left/top positioning:
// WebKit grows filter bounding boxes by child transforms. The copy sizes it to the measured size, so drop
// size limits too: percentages in them (`max-width: 100%`) would resolve against the glass, not the source's parent
function detachClone(root: HTMLElement) {
  Object.assign(root.style, {
    position: 'absolute',
    margin: '0',
    inset: 'auto',
    minWidth: '0',
    minHeight: '0',
    maxWidth: 'none',
    maxHeight: 'none',
    transform: 'none',
    translate: 'none',
    rotate: 'none',
    scale: 'none',
    transition: 'none',
    animation: 'none',
    boxSizing: 'border-box',
    pointerEvents: 'none',
  })
  // Not `inert`: WebKit skips painting parts of inert subtrees. Hide it from assistive technology and
  // keep its controls out of the tab order instead (pointer events are already off)
  root.setAttribute('aria-hidden', 'true')
  for (const focusable of root.querySelectorAll<HTMLElement>(FOCUSABLE)) focusable.tabIndex = -1
}

const BOX_SIDES = ['top', 'right', 'bottom', 'left'] as const

// What the glass element itself paints: its background and border sit under the glass layer, so they're refracted (a
// tinted pane). Its content is above the layer. Empty when it paints nothing
function boxSignature(wrapper: HTMLElement) {
  const style = getComputedStyle(wrapper)
  const bordered = BOX_SIDES.some((side) => parseFloat(style.getPropertyValue(`border-${side}-width`)) > 0)
  if (!isPainted(style) && !bordered) return ''
  const borders = BOX_SIDES.map((side) => ['width', 'style', 'color'].map((part) => style.getPropertyValue(`border-${side}-${part}`)).join(' '))
  return `${style.backgroundColor}|${style.backgroundImage}|${borders.join('|')}`
}

const BOX_PROPERTIES = [
  'background-color',
  'background-image',
  'background-position',
  'background-size',
  'background-repeat',
  'background-origin',
  'background-clip',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
  ...BOX_SIDES.flatMap((side) => ['width', 'style', 'color'].map((part) => `border-${side}-${part}`)),
]

// The glass element's box, without its content. It moves with the glass, so it's copied separately from the backdrop
// and positioned relative to the glass, not the page. A plain element, since a copy of a <button> would nest in it
function cloneOwnBox(wrapper: HTMLElement) {
  const root = document.createElement('span')
  const style = getComputedStyle(wrapper)
  for (const property of BOX_PROPERTIES) root.style.setProperty(property, style.getPropertyValue(property))
  detachClone(root)
  return root
}

// Inherited text styles, so the clone renders like the source in its new place
function applySourceStyles(root: HTMLElement, source: HTMLElement) {
  const sourceStyle = getComputedStyle(source)
  for (const property of INHERITED_PROPERTIES) {
    root.style.setProperty(property, sourceStyle.getPropertyValue(property))
  }
  // Computed line-height is resolved to pixels, which every descendant would then inherit as is: a large heading in
  // the clone would get the source's 24px and collapse. Copy it as a ratio so descendants scale it by their own size
  const lineHeight = parseFloat(sourceStyle.lineHeight)
  const fontSize = parseFloat(sourceStyle.fontSize)
  if (lineHeight && fontSize) root.style.lineHeight = String(lineHeight / fontSize)
}

// Whether an element is as high as what's in it, so that percentages of its height in there don't count. Browsers
// without `computedStyleMap` can't tell
function grows(element: HTMLElement) {
  if (/^(absolute|fixed)$/.test(getComputedStyle(element).position)) return false
  if (element.parentElement && /flex|grid/.test(getComputedStyle(element.parentElement).display)) return false
  return element.computedStyleMap?.().get('height')?.toString() === 'auto'
}

const isPainted = (style: CSSStyleDeclaration) => !isTransparent(style.backgroundColor) || style.backgroundImage !== 'none'

// Whether nothing behind an element can be seen where the glass is
function hides(element: HTMLElement, glassRect: DOMRect) {
  const style = getComputedStyle(element)
  if (!/^(#|rgb\(|color\([^/]*\)$)/.test(style.backgroundColor) || style.opacity !== '1' || style.mixBlendMode !== 'normal') return false
  if (style.maskImage !== 'none' || style.clipPath !== 'none' || style.filter !== 'none') return false
  const rect = element.getBoundingClientRect()
  return (
    rect.left <= glassRect.left + COVER_TOLERANCE &&
    rect.top <= glassRect.top + COVER_TOLERANCE &&
    rect.right >= glassRect.right - COVER_TOLERANCE &&
    rect.bottom >= glassRect.bottom - COVER_TOLERANCE
  )
}

// What's behind the glass can be anywhere on the page: next to it, or next to any of its ancestors. So this goes up
// until an ancestor hides everything behind it, and copies the last one on the way that had something to show.
function findBackdrop(glass: Glass): Clone | null {
  const glassRect = glass.container.getBoundingClientRect()
  const region = regionAround(glass, new DOMRect())
  const shows = (element: Element) => {
    if (isGlassInternal(element)) return false
    const style = getComputedStyle(element)
    if (style.visibility === 'hidden' || !(SEALED.test(element.tagName) || hasVisibleContent(element, style))) return false
    return overlaps(element.getBoundingClientRect(), region, new DOMRect())
  }
  const candidates: HTMLElement[] = []
  let scanned = 0
  let hidden = false
  let inner: Element = glass.wrapper
  for (let node = glass.wrapper.parentElement; node && node !== document.documentElement; node = node.parentElement) {
    const beside = [...node.children].filter((child) => child !== inner).flatMap((child) => [child, ...child.querySelectorAll('*')])
    scanned += beside.length
    if (scanned > MAX_SCANNED_ELEMENTS) break
    hidden = hides(node, glassRect)
    if (hidden || shows(node) || beside.some(shows)) candidates.unshift(node)
    // What blends with the page behind it does so with the glass in it, so that isn't copied too
    if (hidden || (candidates.length && getComputedStyle(node).mixBlendMode !== 'normal')) break
    inner = node
  }
  for (const node of candidates) {
    const copy = cloneBackdrop(node, glass)
    if (!copy || copy === TOO_LARGE) continue
    // Once it's somewhere else, something else may be behind the glass
    if (node === document.body) return copy
    copy.region ??= regionAround(glass, node.getBoundingClientRect())
    if (hidden && node === candidates[0]) {
      const { width, height } = node.getBoundingClientRect()
      const { left, top, right, bottom } = copy.region
      copy.region = {
        left: Math.max(left, -COVER_TOLERANCE),
        top: Math.max(top, -COVER_TOLERANCE),
        right: Math.min(right, width + COVER_TOLERANCE),
        bottom: Math.min(bottom, height + COVER_TOLERANCE),
      }
    }
    return copy
  }
  return null
}

// Where a video's frame lands in its box, following object-fit and object-position
function fitVideo(video: HTMLVideoElement, width: number, height: number) {
  const style = getComputedStyle(video)
  const { videoWidth, videoHeight } = video
  let drawWidth = width
  let drawHeight = height
  const fit = style.objectFit
  if (fit === 'cover' || fit === 'contain' || fit === 'scale-down' || fit === 'none') {
    const cover = Math.max(width / videoWidth, height / videoHeight)
    const contain = Math.min(width / videoWidth, height / videoHeight)
    const scale = fit === 'cover' ? cover : fit === 'contain' ? contain : fit === 'none' ? 1 : Math.min(1, contain)
    drawWidth = videoWidth * scale
    drawHeight = videoHeight * scale
  }
  const [x = '50%', y = '50%'] = style.objectPosition.split(/\s+/)
  const offset = (value: string, free: number) => (value.endsWith('%') ? (free * parseFloat(value)) / 100 : parseFloat(value) || 0)
  return { x: offset(x, width - drawWidth), y: offset(y, height - drawHeight), width: drawWidth, height: drawHeight }
}

// WebKit gives an accelerated canvas a compositing layer of its own, which the copy's filter doesn't reach, so glass over
// a canvas showed it unrefracted. A canvas that says it's read often isn't accelerated there. Videos are mirrored into one
const mirrorContext = (canvas: HTMLCanvasElement) => canvas.getContext('2d', { willReadFrequently: isWebKit() })

// The latest mirror of each canvas. A new copy starts from it: a WebGL canvas that has stopped drawing can't be read again
const mirrors = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>()

function mirrorCanvas(source: HTMLCanvasElement, clone: HTMLCanvasElement): MediaPair {
  const last = mirrors.get(source)
  if (last?.width && last.height) mirrorContext(clone)?.drawImage(last, 0, 0)
  mirrors.set(source, clone)
  return { type: 'canvas', source, clone }
}

let probe: CanvasRenderingContext2D | null = null

/** Whether nothing has been drawn on a canvas */
function isBlank(canvas: HTMLCanvasElement) {
  if (!canvas.width || !canvas.height) return true
  probe ??= Object.assign(document.createElement('canvas'), { width: 16, height: 16 }).getContext('2d', { willReadFrequently: true })
  if (!probe) return false
  probe.clearRect(0, 0, 16, 16)
  try {
    probe.drawImage(canvas, 0, 0, 16, 16)
    return !probe.getImageData(0, 0, 16, 16).data.some((value) => value)
  } catch {
    // A cross-origin picture can't be read, so there is one. The probe can't be used again either
    probe = null
    return false
  }
}

function syncMedia(media: MediaPair[]) {
  for (const pair of media) {
    if (pair.type === 'video') {
      const { source, clone } = pair
      if (source.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !source.videoWidth) continue
      const width = source.offsetWidth
      const height = source.offsetHeight
      const ratio = Math.min(window.devicePixelRatio || 1, MAX_MIRROR_PIXEL_RATIO)
      const pixelWidth = Math.round(width * ratio)
      const pixelHeight = Math.round(height * ratio)
      const resized = clone.width !== pixelWidth || clone.height !== pixelHeight
      if (resized) {
        clone.width = pixelWidth
        clone.height = pixelHeight
      }
      // Paused videos only need redrawing when their frame or size changes
      if (!resized && pair.drawnTime === source.currentTime && source.paused) continue
      pair.drawnTime = source.currentTime
      const context = mirrorContext(clone)
      if (!context) continue
      const frame = fitVideo(source, width, height)
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      context.clearRect(0, 0, width, height)
      try {
        // Cross-origin frames taint the canvas, which only blocks reading it back; it still displays
        context.drawImage(source, frame.x, frame.y, frame.width, frame.height)
      } catch {
        // Not ready yet
      }
    } else {
      const { source, clone } = pair
      if (clone.width !== source.width) clone.width = source.width
      if (clone.height !== source.height) clone.height = source.height
      try {
        mirrorContext(clone)?.drawImage(source, 0, 0)
      } catch {
        // Tainted or not-yet-ready canvases are left blank
      }
    }
  }
}

function visualScale(element: HTMLElement, rect: DOMRect) {
  // offsetWidth/Height are rounded to whole pixels, so a box within a pixel of them isn't scaled. Treating that rounding
  // as a scale zoomed the copy by a hair, enough to rewrap a line that just fit (the search demo's headline on phones)
  const unscaled = Math.abs(rect.width - element.offsetWidth) < 1 && Math.abs(rect.height - element.offsetHeight) < 1
  const boxScale = unscaled ? 1 : Math.sqrt((rect.width / (element.offsetWidth || 1)) * (rect.height / (element.offsetHeight || 1))) || 1
  if (typeof DOMMatrixReadOnly === 'undefined') return boxScale
  let scale = 1
  let transformed = false
  for (let node: HTMLElement | null = element; node; node = node.parentElement) {
    const transform = getComputedStyle(node).transform
    if (transform === 'none') continue
    const matrix = new DOMMatrixReadOnly(transform)
    const planar =
      Math.abs(matrix.m13) < 1e-6 && Math.abs(matrix.m14) < 1e-6 &&
      Math.abs(matrix.m23) < 1e-6 && Math.abs(matrix.m24) < 1e-6 &&
      Math.abs(matrix.m31) < 1e-6 && Math.abs(matrix.m32) < 1e-6 &&
      Math.abs(matrix.m34) < 1e-6 && Math.abs(matrix.m43) < 1e-6 &&
      Math.abs(matrix.m33 - 1) < 1e-6 && Math.abs(matrix.m44 - 1) < 1e-6
    if (!planar) return boxScale
    scale *= Math.sqrt(Math.abs(matrix.a * matrix.d - matrix.b * matrix.c))
    transformed = true
  }
  return transformed && scale > 0 ? scale : boxScale
}

/** How far a subtree's boxes reach beyond its root's border box, in local pixels */
type Extent = { left: number; top: number; right: number; bottom: number }

function extentOf(root: Element, scale: number): Extent {
  const base = root.getBoundingClientRect()
  let left = 0
  let top = 0
  let right = base.width
  let bottom = base.height
  for (const element of root.querySelectorAll('*')) {
    const rect = element.getBoundingClientRect()
    if (!rect.width && !rect.height) continue
    left = Math.min(left, rect.left - base.left)
    top = Math.min(top, rect.top - base.top)
    right = Math.max(right, rect.right - base.left)
    bottom = Math.max(bottom, rect.bottom - base.top)
  }
  return { left: left / scale, top: top / scale, right: right / scale, bottom: bottom / scale }
}

type Clone = Exclude<ReturnType<typeof cloneBackdrop>, null | typeof TOO_LARGE> & {
  applied?: string
  /** Where the clone's root sits in the layer, in local pixels */
  offset?: { x: number; y: number }
  extent?: Extent
}

function createBackdropCopy(glass: Glass) {
  // The visible clone, and a newer one waiting for its images and videos before replacing it
  let active: Clone | null = null
  let pending: Clone | null = null
  let observer: MutationObserver | null = null
  let domChanged = true
  let stylesChanged = false
  let lastBuild = -Infinity
  let signature = ''
  let blind = false
  let appliedClipPath = ''
  // What the copy was last aligned to, and whether it has to be aligned again regardless
  let placedKey = ''
  let placeDirty = true
  let lastSignatureCheck = -Infinity
  // Copy of the glass element's own background and border, painted above the backdrop copy
  let own: HTMLElement | null = null
  let ownApplied = ''
  let ownSignature = ''
  let ownOffset = { x: 0, y: 0 }
  let ownExtent: Extent | undefined

  // WebKit's filter is written in fractions of the filtered layer. Until Safari 26 that meant the layer and everything
  // positioned in it, even what it clips, and since Safari 27 its border box. A transparent border around the whole copy
  // makes both of them the same frame, and leaves the layer's content where it is (see applyFrame)
  const framed = !!glass.filter
  // How far the frame reaches past the glass
  let edges = { top: 0, right: 0, bottom: 0, left: 0 }
  if (framed) Object.assign(glass.layer.style, { boxSizing: 'content-box', border: '0 solid transparent', backgroundClip: 'padding-box' })
  let appliedFrame = ''
  // Lowered resolution while a large copy moves (see MOVING_PIXEL_BUDGET), and what tells motion from rest
  let resolution = 1
  let framePixels = 0
  let lastChange = -Infinity
  let moving = false
  // React rewrites the filter when the glass's settings change, which needs converting again
  const filterObserver = new MutationObserver(() => (appliedFrame = ''))
  if (glass.filter) {
    filterObserver.observe(glass.filter, { subtree: true, childList: true, attributes: true, attributeFilter: [FRAME_SCALE_ATTRIBUTE, 'href'] })
  }

  // A pruned copy doesn't depend on elements it left out that are still away from the glass, such as
  // animations elsewhere on the page. Anything that moves into the region is checked by its new rect
  const outsideCopy = (target: Node) => {
    const element = target instanceof Element ? target : target.parentElement
    if (!active?.region || !element || active.kept.has(element)) return false
    return !overlaps(element.getBoundingClientRect(), active.region, active.source.getBoundingClientRect())
  }

  const observed = { subtree: true, childList: true, attributes: true, characterData: true }
  const observe = (source: HTMLElement) => {
    observer?.disconnect()
    observer = new MutationObserver((records) => {
      for (const record of records) {
        // Ignore glass internals (including this copy), this glass and its content (copied separately),
        // and attribute changes on ancestors that only move this glass
        if (isGlassInternal(record.target) || glass.wrapper.contains(record.target)) continue
        if (record.type === 'attributes' && record.target.contains(glass.wrapper)) continue
        if (outsideCopy(record.target)) continue
        // Content above the glass isn't in the copy, so restyling or animating it (a cursor, a tooltip) changes nothing.
        // A class change may move it under the glass, so that still counts
        if (record.attributeName !== 'class' && active?.above.some((element) => element.contains(record.target))) continue
        domChanged = true
        return
      }
    })
    observer.observe(source, observed)
  }

  // Off-screen glass can't be seen, so it skips re-cloning and aligning until it comes back near the viewport.
  // Changes in the meantime stay flagged and are applied on its first visible frame
  let visible = true
  const visibilityObserver =
    typeof IntersectionObserver === 'undefined'
      ? null
      : new IntersectionObserver(
          ([entry]) => {
            visible = entry.isIntersecting
            placeDirty = true
          },
          { rootMargin: VISIBILITY_MARGIN },
        )
  visibilityObserver?.observe(glass.container)

  const dispose = () => {
    observer?.disconnect()
    observer = null
    moveObserver.disconnect()
    filterObserver.disconnect()
    visibilityObserver?.disconnect()
    moving = false
    applyResolution()
    if (framed) Object.assign(glass.layer.style, { border: '', margin: '', transformOrigin: '' })
    active?.root.remove()
    pending?.root.remove()
    own?.remove()
    active = pending = own = null
  }

  const build = (now: number) => {
    placeDirty = true
    const rebuild = domChanged
    domChanged = stylesChanged = false
    lastBuild = now
    const found = findBackdrop(glass)
    if (!found) {
      dispose()
      return
    }
    // Only styles changed and the same element is still the backdrop: the clone shares the document's
    // stylesheets, so refreshing the copied inherited styles is enough
    if (!rebuild && active && found.source === active.source) {
      applySourceStyles(active.root, active.source)
      return
    }
    if (found.source !== active?.source) observe(found.source)
    // Changes in a shadow root don't reach the page around it
    for (const root of found.shadows) observer?.observe(root, observed)
    if (!active) {
      active = found
      glass.layer.insertBefore(found.root, own)
      return
    }
    // Keep showing the current clone until the new one has loaded, underneath it
    pending?.root.remove()
    pending = found
    glass.layer.insertBefore(found.root, active.root)
    found.ready().then(() => {
      // Loaded images and videos can change its layout
      found.extent = undefined
      placeDirty = true
      if (pending !== found) return
      active?.root.remove()
      active = found
      pending = null
    })
  }

  const align = (clone: Clone, containerRect: DOMRect, scale: number) => {
    const sourceRect = clone.source.getBoundingClientRect()
    if (clone.space) Object.assign(clone.space.style, { width: `${glass.wrapper.offsetWidth}px`, height: `${glass.wrapper.offsetHeight}px` })
    // The backdrop behind a scaled glass may not be scaled, but the copy inside it is: undo that with zoom.
    // Zoom, not a transform: WebKit grows filter bounding boxes by child transforms. A zoomed element's
    // own lengths are in its zoomed units, so offsets are given in screen pixels divided by the zoom
    const zoom = Math.round((visualScale(clone.source, sourceRect) / scale) * 1e4) / 1e4
    const x = (sourceRect.left - containerRect.left) / scale / zoom
    const y = (sourceRect.top - containerRect.top) / scale / zoom
    const size = `${clone.source.offsetWidth},${clone.source.offsetHeight},${zoom}`
    const next = `${x},${y},${size}`
    if (next === clone.applied) return alignLoose(clone, sourceRect, containerRect, scale * zoom)
    if (!clone.applied?.endsWith(size)) clone.extent = undefined
    clone.applied = next
    clone.offset = { x: x * zoom, y: y * zoom }
    Object.assign(clone.root.style, {
      left: `${x}px`,
      top: `${y}px`,
      width: `${clone.source.offsetWidth}px`,
      [clone.grows ? 'minHeight' : 'height']: `${clone.source.offsetHeight}px`,
      zoom: zoom === 1 ? '' : String(zoom),
    })
    alignLoose(clone, sourceRect, containerRect, scale * zoom)
    return true
  }

  // Fixed content is placed by the glass in the copy, everything else by the copy's root
  const alignLoose = (clone: Clone, sourceRect: DOMRect, containerRect: DOMRect, unit: number) => {
    let changed = false
    for (const item of clone.loose) {
      const rect = item.rect()
      const origin = item.position === 'fixed' ? containerRect : sourceRect
      const x = rect.left - origin.left
      const y = rect.top - origin.top
      const size = `${rect.width},${rect.height}`
      if (x === item.x && y === item.y && size === item.size) continue
      const { style } = item.clone
      if (size !== item.size) {
        Object.assign(style, { inset: '0 auto auto 0', transition: 'none' })
        // Sticky content is a stacking context
        if (item.position === 'sticky') Object.assign(style, { position: 'relative', isolation: 'isolate' })
        else {
          const { width, height } = item.style()
          Object.assign(style, { margin: '0', minWidth: '0', minHeight: '0', maxWidth: 'none', maxHeight: 'none', width, height })
        }
        // Measured rather than worked out, since it may have a transform of its own
        if (item.transform) style.transform = 'none'
        const placed = item.clone.getBoundingClientRect()
        if (item.transform) style.transform = item.transform
        item.left = (rect.left - placed.left) / unit
        item.top = (rect.top - placed.top) / unit
      } else {
        item.left += (x - item.x) / unit
        item.top += (y - item.y) / unit
      }
      Object.assign(item, { x, y, size })
      Object.assign(style, { left: `${item.left}px`, top: `${item.top}px` })
      clone.extent = undefined
      changed = true
    }
    return changed
  }

  // Scrolls the copy along. Returns whether something the copy left out may have come into view
  const syncScroll = (clone: Clone) => {
    let away = false
    for (const [source, copy] of clone.scrollers) {
      const { scrollTop, scrollLeft } = source
      const last = clone.scrolled.get(source)
      if (last?.top === scrollTop && last.left === scrollLeft) continue
      copy.style.scrollBehavior = 'auto'
      copy.style.scrollSnapType = 'none'
      copy.scrollTop = scrollTop
      copy.scrollLeft = scrollLeft
      const start = last?.start ?? { top: scrollTop, left: scrollLeft }
      clone.scrolled.set(source, { top: scrollTop, left: scrollLeft, start })
      const reach = Math.max(glass.container.offsetWidth, glass.container.offsetHeight) * REGION_MARGIN * 0.5
      away ||= !!clone.region && Math.max(Math.abs(scrollTop - start.top), Math.abs(scrollLeft - start.left)) > reach
      clone.extent = undefined
    }
    return away
  }

  // Copies the glass element's box again when what it paints has changed
  const syncOwn = () => {
    const next = glass.ownBox === false ? '' : boxSignature(glass.wrapper)
    if (next === ownSignature) return
    ownSignature = next
    placeDirty = true
    own?.remove()
    own = next ? cloneOwnBox(glass.wrapper) : null
    ownApplied = ''
    ownExtent = undefined
    if (own) glass.layer.appendChild(own)
  }

  // Lines the copies up with the glass and rounds the filtered output
  const place = () => {
    if (!active) return
    const containerRect = glass.container.getBoundingClientRect()
    const width = glass.container.offsetWidth
    const height = glass.container.offsetHeight
    const scale = visualScale(glass.container, containerRect)

    // Round the filtered output itself (clip-path applies after filter). Safari stops clipping a child to
    // its parent's rounded overflow once the child is composited (e.g. while dragging), which showed the
    // copy's square corners. Read the radius live, since it may come from CSS. Stop short of the rim: refraction
    // spikes in its last pixel, which samples the far side of the glass and showed as a colored ring, and with
    // Chromium's backdrop the specular rim is drawn over that pixel anyway, so let it show through here too
    const radius = cornerRadius(getComputedStyle(glass.container), width, height)
    const clip = () => {
      const inset = [edges.top, edges.right, edges.bottom, edges.left].map((edge) => `${edge + RIM_INSET}px`).join(' ')
      const clipPath = `inset(${inset} round ${Math.max(0, radius - RIM_INSET)}px)`
      if (clipPath !== appliedClipPath) glass.layer.style.clipPath = appliedClipPath = clipPath
    }

    // Glass that moved past what its pruned copy covers needs a copy around its new place
    if (active.region && !contains(glass.bounds ? boundsOf(glass) : containerRect, active.region, active.source.getBoundingClientRect())) {
      domChanged = true
    }

    let changed = align(active, containerRect, scale)
    if (own) {
      const wrapperRect = glass.wrapper.getBoundingClientRect()
      const x = (wrapperRect.left - containerRect.left) / scale
      const y = (wrapperRect.top - containerRect.top) / scale
      const next = `${x},${y},${glass.wrapper.offsetWidth},${glass.wrapper.offsetHeight}`
      if (next !== ownApplied) {
        changed = true
        ownApplied = next
        ownOffset = { x, y }
        ownExtent = undefined
        Object.assign(own.style, {
          left: `${x}px`,
          top: `${y}px`,
          width: `${glass.wrapper.offsetWidth}px`,
          height: `${glass.wrapper.offsetHeight}px`,
        })
      }
    }
    if (pending) align(pending, containerRect, scale)
    if (applyFrame(width, height, scale)) changed = true
    clip()
    if (changed) noteChange(scale)
  }

  // Two changes in a row make a moving copy, which a large one follows at a lower resolution until it rests
  const noteChange = (scale: number) => {
    if (!framed) return
    const now = performance.now()
    moving = now - lastChange < MOTION_GAP
    lastChange = now
    if (moving) applyResolution(scale)
  }

  // Lays the filtered layer out at a fraction of its size and scales it back up, so WebKit filters fewer pixels.
  // Everything inside is placed in the layer's own pixels, so the copy, frame and filter line up the same either way
  const applyResolution = (scale = 1) => {
    let next = 1
    if (moving) {
      const pixels = framePixels * (window.devicePixelRatio || 1) ** 2 * scale ** 2
      next = MOVING_RESOLUTIONS.find((level) => pixels * level ** 2 <= MOVING_PIXEL_BUDGET) ?? MOVING_RESOLUTIONS[MOVING_RESOLUTIONS.length - 1]
    }
    if (next === resolution) return
    resolution = next
    Object.assign(glass.layer.style, {
      zoom: next === 1 ? '' : String(next),
      transform: next === 1 ? '' : `scale(${1 / next})`,
    })
  }

  // Sizes the frame to the copy and writes the filter in fractions of it: each primitive covers the glass's part of
  // the frame, the map's axes are rescaled for the frame's aspect ratio, and pixel scales become frame units
  const applyFrame = (width: number, height: number, scale: number) => {
    if (!glass.filter) return false
    let left = 0
    let top = 0
    let right = width
    let bottom = height
    const include = (offset: { x: number; y: number }, extent: Extent) => {
      left = Math.min(left, offset.x + extent.left)
      top = Math.min(top, offset.y + extent.top)
      right = Math.max(right, offset.x + extent.right)
      bottom = Math.max(bottom, offset.y + extent.bottom)
    }
    for (const clone of [active, pending]) {
      if (clone?.offset) include(clone.offset, (clone.extent ??= extentOf(clone.root, scale)))
    }
    if (own) include(ownOffset, (ownExtent ??= extentOf(own, scale)))
    left = Math.floor((left - FRAME_PADDING) / FRAME_STEP) * FRAME_STEP
    top = Math.floor((top - FRAME_PADDING) / FRAME_STEP) * FRAME_STEP
    right = width + Math.ceil((right - width + FRAME_PADDING) / FRAME_STEP) * FRAME_STEP
    bottom = height + Math.ceil((bottom - height + FRAME_PADDING) / FRAME_STEP) * FRAME_STEP

    const area = glass.area?.() ?? { x: 0, y: 0, width, height }
    const next = `${left},${top},${right},${bottom},${width},${height},${area.x},${area.y},${area.width},${area.height}`
    if (next === appliedFrame) return false
    appliedFrame = next
    const frameWidth = right - left
    const frameHeight = bottom - top
    framePixels = frameWidth * frameHeight
    edges = { top: -top, right: right - width, bottom: bottom - height, left: -left }
    Object.assign(glass.layer.style, {
      borderWidth: `${edges.top}px ${edges.right}px ${edges.bottom}px ${edges.left}px`,
      margin: `${top}px 0 0 ${left}px`,
      // The glass's corner, which is where the layer is scaled from (see applyResolution)
      transformOrigin: `${edges.left}px ${edges.top}px`,
    })

    for (const primitive of glass.filter.querySelectorAll(`[${FRAME_ATTRIBUTE}]`)) {
      primitive.setAttribute('x', String((area.x - left) / frameWidth))
      primitive.setAttribute('y', String((area.y - top) / frameHeight))
      primitive.setAttribute('width', String(area.width / frameWidth))
      primitive.setAttribute('height', String(area.height / frameHeight))
    }
    // Displacement in frame units multiplies x by the frame's width and y by its height. Scaling both channels to the
    // shorter side keeps the refraction isotropic, so one scale, in units of that side, serves both axes
    const shorter = Math.min(frameWidth, frameHeight)
    const sx = shorter / frameWidth
    const sy = shorter / frameHeight
    glass.filter
      .querySelector(`[${FRAME_AXES_ATTRIBUTE}]`)
      ?.setAttribute('values', `${sx} 0 0 0 ${(1 - sx) / 2}  0 ${sy} 0 0 ${(1 - sy) / 2}  0 0 1 0 0  0 0 0 1 0`)
    for (const map of glass.filter.querySelectorAll(`[${FRAME_SCALE_ATTRIBUTE}]`)) {
      map.setAttribute('scale', String(Number(map.getAttribute(FRAME_SCALE_ATTRIBUTE)) / shorter))
    }
    return true
  }

  // Scripts often move glass after the shared frame callback has already aligned it (React commits pointer
  // moves in a later task, physics run their own frame loops), so the browser would paint one frame with the
  // copy where the glass used to be. Mutation callbacks run before that paint, so align again from there
  const moveObserver = new MutationObserver((records) => {
    // A new class may repaint the glass element's own box, so check it on the next frame
    if (records.some((record) => record.target === glass.wrapper && record.attributeName === 'class')) lastSignatureCheck = -Infinity
    if (glass.container.isConnected && visible) place()
  })
  for (let node: HTMLElement | null = glass.wrapper; node && node !== document.body; node = node.parentElement) {
    moveObserver.observe(node, { attributes: true, attributeFilter: ['style', 'class'] })
  }

  // Whether the glass is over something the copy can't show: another document, or a WebGL canvas that hasn't drawn since
  // the glass was added. The copy would show a gap there, so it hides, and the real backdrop shows through, frosted
  const isBlind = ({ sealed, media }: Clone) => {
    const rect = glass.container.getBoundingClientRect()
    return (
      sealed.some((element) => intersects(element.getBoundingClientRect(), rect)) ||
      media.some((pair) => {
        if (pair.type !== 'canvas' || pair.seen) return false
        pair.seen = !isBlank(pair.clone)
        return !pair.seen && intersects(pair.source.getBoundingClientRect(), rect)
      })
    )
  }

  const update = (now: number) => {
    if (!glass.container.isConnected || !visible) return
    if ((domChanged || stylesChanged) && now - lastBuild >= RECLONE_INTERVAL) build(now)
    if (!active) return

    // Theme or inherited style changes don't mutate the source subtree, so watch the values the clone
    // copied. The clone shares the page's stylesheets, so refreshing those values is all it needs. Reading
    // them walks the ancestors' computed styles, so it runs every frame only while a transition may be
    // changing them, and a few times a second otherwise
    const transitioning = now - lastTransition < TRANSITION_WINDOW && !!lastTransitionTarget?.deref()?.contains(active.source)
    const due = placeDirty || transitioning || now - lastSignatureCheck >= SIGNATURE_INTERVAL
    if (due) {
      lastSignatureCheck = now
      syncOwn()
      const sourceStyle = getComputedStyle(active.source)
      const background = backgroundBehind(active.source)
      const nextSignature = `${sourceStyle.color}|${sourceStyle.fontSize}|${background}`
      if (nextSignature !== signature) {
        signature = nextSignature
        glass.layer.style.backgroundColor = background
        applySourceStyles(active.root, active.source)
      }
      repeatStyles(active.root, active.source)
    }

    // Most frames nothing has moved, which the two rects tell; aligning reads styles and walks ancestors, so
    // it only runs when one of them changed or the copy did. Restyles of the glass's ancestors align at once
    // through moveObserver, and a group that changes its filter calls refresh()
    const c = glass.container.getBoundingClientRect()
    const r = active.source.getBoundingClientRect()
    let key = `${c.left},${c.top},${c.width},${c.height},${r.left},${r.top},${r.width},${r.height}`
    for (const item of active.loose) {
      const rect = item.rect()
      key += `,${rect.left},${rect.top},${rect.width},${rect.height}`
    }
    if (due || blind || key !== placedKey) {
      const next = isBlind(active)
      if (next !== blind) {
        blind = next
        glass.layer.style.opacity = blind ? '0' : ''
      }
    }
    if (placeDirty || key !== placedKey) {
      placeDirty = false
      placedKey = key
      place()
    }
    syncMedia(active.media)
    if (pending) syncMedia(pending.media)
    for (const clone of [active, pending]) {
      clone?.fields.forEach(syncField)
      if (clone && syncScroll(clone)) domChanged = true
    }
    if (moving && performance.now() - lastChange > REST_DELAY) {
      moving = false
      applyResolution()
    }
  }

  // Style changes can reveal backgrounds (or hide them) without touching the DOM, so re-pick the source
  const invalidate = () => {
    stylesChanged = true
  }

  // Re-aligns right away, for a glass that just changed its filter
  const refresh = () => {
    if (glass.container.isConnected && visible) place()
  }

  // Canvases again, once the page has drawn this frame
  const syncCanvases = () => {
    if (!glass.container.isConnected || !visible) return
    const canvases = [active, pending].flatMap((clone) => clone?.media.filter((pair) => pair.type === 'canvas') ?? [])
    syncMedia(canvases)
  }

  return { update, dispose, invalidate, refresh, syncCanvases }
}

// One animation loop for every glass with a copy
const copies = new Set<ReturnType<typeof createBackdropCopy>>()
let frame = 0
let stylesObserver: MutationObserver | null = null

function tick(now: number) {
  for (const copy of copies) copy.update(now)
  frame = copies.size ? requestAnimationFrame(tick) : 0
  afterFrame ??= createAfterFrame()
  afterFrame()
}

// A WebGL canvas can only be read between the page drawing it and the end of that frame. Frame callbacks run in the order
// they were requested, and pages request the next one while drawing, so one requested in a task after the frame comes last
let afterFrame: (() => void) | null = null
function createAfterFrame() {
  const { port1, port2 } = new MessageChannel()
  let waiting = false
  port1.onmessage = () => requestAnimationFrame(() => {
    waiting = false
    for (const copy of copies) copy.syncCanvases()
  })
  return () => {
    if (!waiting) port2.postMessage(0)
    waiting = true
  }
}

const invalidateAll = () => {
  refreshStyles()
  copies.forEach((copy) => copy.invalidate())
}

// Stylesheets that arrive late (lazy CSS, runtime CSS-in-JS, dev servers) change which ancestors paint
// something, so every copy re-picks its source when <head> changes and once the page has loaded
// When a CSS transition last started anywhere on the page: copies follow the styles they copied closely meanwhile
// Only transitions on the source or above it can change what a copy inherits (a theme switch), so the element counts
let lastTransition = -Infinity
// A transition can be the last event before a whole route unmounts.
let lastTransitionTarget: WeakRef<Element> | null = null
const onTransition = (event: Event) => {
  lastTransition = performance.now()
  lastTransitionTarget = event.target instanceof Element ? new WeakRef(event.target) : null
}

function watchStyles() {
  if (stylesObserver) return
  document.addEventListener('transitionrun', onTransition, true)
  stylesObserver = new MutationObserver(invalidateAll)
  stylesObserver.observe(document.head, { childList: true, subtree: true, characterData: true })
  if (document.readyState !== 'complete') window.addEventListener('load', invalidateAll, { once: true })
  document.fonts?.ready.then(invalidateAll)
}

/** Starts cloning and aligning the backdrop of a glass. Returns a cleanup function, which also has `refresh()` to
 * re-align the copy and its filter at once */
export function attachBackdropCopy(glass: Glass) {
  const copy = createBackdropCopy(glass)
  copies.add(copy)
  watchStyles()
  if (!frame) frame = requestAnimationFrame(tick)
  return Object.assign(() => {
    copies.delete(copy)
    copy.dispose()
    glass.layer.style.backgroundColor = ''
    glass.layer.style.clipPath = ''
    glass.layer.style.opacity = ''
    if (!copies.size) {
      stylesObserver?.disconnect()
      stylesObserver = null
      document.removeEventListener('transitionrun', onTransition, true)
      removeStyles()
    }
  }, { refresh: copy.refresh })
}
