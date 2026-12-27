// The backdrop copy lives in the page, so the page's stylesheets style it too, except where a rule depends on what the
// copy can't have: an id, which only one element may carry, or what's around the source (`body > main`,
// `section:nth-child(2)`). Those rules are repeated for the copy, with a mark in place of the part that can't match

import { GLASS_LAYER_ATTRIBUTE } from './backdrop-copy'

/** Stands in for the id on a copied element */
export const ID_ATTRIBUTE = 'data-vaso-id'
/** Lists the pseudo-elements of the source that the copy has as elements */
export const PSEUDO_ATTRIBUTE = 'data-vaso-pseudo'
/** Lists what the source matches in the page, on the copy's root */
const PLACE_ATTRIBUTE = 'data-vaso-place'

// Attributes, strings and escapes may contain a `#`, a comma or a bracket that means nothing
const QUOTED = String.raw`\[(?:"(?:\\.|[^"\\])*"|[^\]"])*\]|"(?:\\.|[^"\\])*"`
const ID_SELECTOR = new RegExp(String.raw`${QUOTED}|#((?:[\w-]|[^\0-\x7f]|\\[0-9a-f]{1,6}\s?|\\.)+)|\\.`, 'gi')
const SELECTOR_PART = new RegExp(String.raw`${QUOTED}|\\.|::|\s*[>+~]\s*|\s+|[^]`, 'g')
const COMBINATOR = /^\s*[>+~\s]\s*$/
const DEPENDS_ON_PLACE = /[>+~]|:(?:nth|first|last|only)-|(?:^|[\s(])body(?![\w-])/i

// `:is()` counts as much as the strongest selector in it, so the stand-in keeps the weight of an id
const standIn = (selector: string) =>
  selector.replace(ID_SELECTOR, (all, id) => (id ? `:is([${ID_ATTRIBUTE}="${id}"],#${ID_ATTRIBUTE})` : all))

// The repeated rules come after the page's own, so they must never reach the page itself: `:where()` keeps them inside
// the glass, and adds no weight
const inCopy = () => `:where([${GLASS_LAYER_ATTRIBUTE}] *)`

// The starts of selectors that depend on what's around an element. Only the source itself can tell whether it matches.
// Most never do, so their rules are written between marks, and left out until a source has matched
const places = new Map<string, number>()
const matched = new Set<number>()
const MARKED = /\u0001(\d+)\u0002([^\u0003]*)\u0003/g
const atPlace = (selector: string) => {
  if (!places.has(selector)) places.set(selector, places.size)
  return `:where([${PLACE_ATTRIBUTE}~="${places.get(selector)}"]):is(*,${selector})`
}

/** A list of selectors, each split where one element ends and the next begins. A pseudo-element is an end of its own */
function split(list: string) {
  const selectors: string[][] = [['']]
  let depth = 0
  for (const part of list.trim().match(SELECTOR_PART) ?? []) {
    const parts = selectors[selectors.length - 1]
    if (part === '(') depth++
    if (part === ')') depth--
    if (depth) parts[parts.length - 1] += part
    else if (part === ',') selectors.push([''])
    else if (part === '::') parts.push(part)
    else if (!COMBINATOR.test(part)) parts[parts.length - 1] += part
    // The space around a comma
    else if (parts[parts.length - 1]) parts.push(part, '')
  }
  return selectors
}

/** Rules that reach in the copy what a list of selectors reaches in the page, unless they do so as they are */
function rulesForCopy(list: string, declarations: string) {
  let rules = ''
  for (const parts of split(list)) {
    const element = parts.findIndex((part) => part.startsWith('::'))
    const subject = parts.slice(0, element < 0 ? undefined : element).join('').trim()
    const end = element < 0 ? '' : parts.slice(element).join('')
    if (standIn(subject + end) !== subject + end) rules += `${standIn(subject)}${inCopy()}${standIn(end)}{${declarations}}`
    for (let i = 0; i < parts.length && (element < 0 || i < element); i += 2) {
      const start = parts.slice(0, i + 1).join('')
      if (!DEPENDS_ON_PLACE.test(start.replace(ID_SELECTOR, ''))) continue
      const selector = atPlace(start) + standIn(parts.slice(i + 1).join(''))
      rules += `\u0001${places.get(start)}\u0002${selector}{${declarations}}\u0003`
    }
  }
  return rules
}

// Addresses are relative to their own stylesheet, and the repeated rules live in another one
const absolute = (css: string, base: string) =>
  css.replace(/url\("([^"]*)"\)/g, (all, address: string) => {
    if (/^(#|data:|blob:)/.test(address)) return all
    try {
      return `url("${new URL(address, base).href}")`
    } catch {
      return all
    }
  })

// A nested rule's selectors, written out
const unnest = (list: string, parent: string) =>
  split(list)
    .map((parts) => parts.join('').trim())
    .map((selector) => (selector.includes('&') ? selector.replace(/&/g, `:is(${parent})`) : `:is(${parent}) ${selector}`))
    .join()

/** What a rule comes to in the copy. `parent`: the selectors it's nested in. `scoped`: it's in a scope the copy is in */
function repeat(rule: CSSRule, base: string, parent = '', scoped = false): string {
  const { selectorText, style, cssRules, styleSheet, media } = rule as CSSStyleRule & CSSImportRule
  if (styleSheet) {
    const css = repeatAll(styleSheet)
    const layer = (rule as CSSImportRule).layerName
    const layered = css && layer != null ? `@layer ${layer}{${css}}` : css
    return css && media?.mediaText ? `@media ${media.mediaText}{${layered}}` : layered
  }
  const head = cssRules ? rule.cssText.slice(0, rule.cssText.indexOf('{')) : ''
  if (selectorText === undefined && head) {
    // Of the at-rules only `@scope` has selectors; a `#` in the others is a color
    const scope = head.startsWith('@scope') ? standIn(head) : head
    const css = Array.from(cssRules, (child) => repeat(child, base, parent, scoped || scope !== head)).join('')
    return css && `${scope}{${css}}`
  }
  // Declarations that follow a nested rule are a rule without a selector
  const selector = selectorText === undefined ? parent : parent ? unnest(selectorText, parent) : selectorText
  if (!selector || !style) return ''
  const declarations = style.length ? absolute(style.cssText, base) : ''
  const own = !declarations ? '' : scoped ? `${standIn(selector)}{${declarations}}` : rulesForCopy(selector, declarations)
  return own + (cssRules ? Array.from(cssRules, (child) => repeat(child, base, selector, scoped)).join('') : '')
}

// Stylesheets from other origins can't be read
const rulesOf = (sheet: CSSStyleSheet) => {
  try {
    return sheet.cssRules
  } catch {
    return null
  }
}

// Reading every rule takes a while, and pages that write their styles as they go add a few at a time, so what a
// stylesheet comes to is kept, rule by rule
const read = new WeakMap<CSSRule, string>()

function repeatAll(sheet: CSSStyleSheet): string {
  const rules = sheet.disabled ? null : rulesOf(sheet)
  if (!rules) return ''
  let all = ''
  for (const rule of rules) {
    let css = read.get(rule)
    if (css === undefined) read.set(rule, (css = repeat(rule, sheet.href ?? document.baseURI)))
    all += css
  }
  return all
}

const NO_PSEUDO = ['before', 'after'].map((name) => `[${PSEUDO_ATTRIBUTE}~="${name}"]::${name}{content:none!important}`).join('')

let repeated: CSSStyleSheet | null = null
let seen = ''
// What the page's stylesheets come to, with marks, and what was made of it
let page = ''
let written = ''

const pageSheets = () => [...document.styleSheets, ...document.adoptedStyleSheets].filter((sheet) => sheet !== repeated)

/** Takes the id off a copied element, and leaves a mark for the styles written for it */
export function replaceId(copy: Element, id = copy.id) {
  copy.removeAttribute('id')
  if (id) copy.setAttribute(ID_ATTRIBUTE, id)
}

// What the rules in `places` can depend on, short of asking each of them
function surroundings(source: Element) {
  let all = `${places.size} ${source.parentElement?.childElementCount}`
  for (let node: Element | null = source; node; node = node.parentElement) all += `|${node.id} ${node.getAttribute('class')}`
  return all
}

const marked = new WeakMap<Element, string>()

/** Repeats the page's styles for a copy where they depend on what the copy can't have, and marks its root for them */
export function repeatStyles(root: Element, source: Element) {
  // Browsers without constructed stylesheets (Safari before 16.4) go without
  if (!document.adoptedStyleSheets) return
  const sheets = pageSheets()
  const now = sheets.map((sheet) => `${sheet.href}:${sheet.disabled}:${sheet.media.mediaText}:${rulesOf(sheet)?.length}`).join()
  let changed = now !== seen
  if (changed) {
    seen = now
    page = sheets
      .map((sheet) => {
        const rules = repeatAll(sheet)
        return rules && sheet.media.mediaText ? `@media ${sheet.media.mediaText}{${rules}}` : rules
      })
      .join('')
  }

  const around = surroundings(source)
  if (marked.get(root) !== around) {
    marked.set(root, around)
    const matching: number[] = []
    for (const [selector, place] of places) {
      try {
        if (source.matches(selector)) matching.push(place)
      } catch {
        // A selector only its own stylesheet understands
      }
    }
    root.setAttribute(PLACE_ATTRIBUTE, matching.join(' '))
    for (const place of matching) {
      changed ||= !matched.has(place)
      matched.add(place)
    }
  }

  if (!changed) return
  const css = NO_PSEUDO + page.replace(MARKED, (_, place, rules) => (matched.has(Number(place)) ? rules : ''))
  if (css === written) return
  written = css
  repeated ??= new CSSStyleSheet()
  repeated.replaceSync(css)
  if (!document.adoptedStyleSheets.includes(repeated)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, repeated]
}

/** Reads the page's styles again for the next copy, since a rule may have changed in place */
export const refreshStyles = () => void (seen = '')

/** Takes the repeated styles out again */
export function removeStyles() {
  seen = page = written = ''
  if (!repeated) return
  document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => sheet !== repeated)
  repeated = null
}
