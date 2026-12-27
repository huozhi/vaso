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

// The starts of selectors that depend on what's around an element. Only the source itself can tell whether it matches
const places = new Map<string, number>()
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

/** The selectors that reach in the copy what a list reaches in the page, unless they do so as they are */
function selectorsForCopy(list: string) {
  const selectors: string[] = []
  for (const parts of split(list)) {
    const element = parts.findIndex((part) => part.startsWith('::'))
    const subject = parts.slice(0, element < 0 ? undefined : element).join('').trim()
    const end = element < 0 ? '' : parts.slice(element).join('')
    if (standIn(subject + end) !== subject + end) selectors.push(`${standIn(subject)}${inCopy()}${standIn(end)}`)
    for (let i = 0; i < parts.length && (element < 0 || i < element); i += 2) {
      const start = parts.slice(0, i + 1).join('')
      if (DEPENDS_ON_PLACE.test(start.replace(ID_SELECTOR, ''))) selectors.push(atPlace(start) + standIn(parts.slice(i + 1).join('')))
    }
  }
  return selectors.join()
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
  const selectors = scoped ? standIn(selector) : selectorsForCopy(selector)
  const own = selectors && style.length ? `${selectors}{${absolute(style.cssText, base)}}` : ''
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

function repeatAll(sheet: CSSStyleSheet): string {
  const rules = sheet.disabled ? null : rulesOf(sheet)
  return rules ? Array.from(rules, (rule) => repeat(rule, sheet.href ?? document.baseURI)).join('') : ''
}

const NO_PSEUDO = ['before', 'after'].map((name) => `[${PSEUDO_ATTRIBUTE}~="${name}"]::${name}{content:none!important}`).join('')

let repeated: CSSStyleSheet | null = null
let seen = ''

const pageSheets = () => [...document.styleSheets, ...document.adoptedStyleSheets].filter((sheet) => sheet !== repeated)

/** Takes the id off a copied element, and leaves a mark for the styles written for it */
export function replaceId(copy: Element, id = copy.id) {
  copy.removeAttribute('id')
  if (id) copy.setAttribute(ID_ATTRIBUTE, id)
}

/** Repeats the page's styles for a copy where they depend on what the copy can't have, and marks its root for them */
export function repeatStyles(root: Element, source: Element) {
  // Browsers without constructed stylesheets (Safari before 16.4) go without
  if (!document.adoptedStyleSheets) return
  // Reading every rule takes a while, so it only happens when stylesheets came, went or grew
  const sheets = pageSheets()
  const now = sheets.map((sheet) => `${sheet.href}:${sheet.disabled}:${sheet.media.mediaText}:${rulesOf(sheet)?.length}`).join()
  if (now !== seen) {
    seen = now
    const css = sheets
      .map((sheet) => {
        const rules = repeatAll(sheet)
        return rules && sheet.media.mediaText ? `@media ${sheet.media.mediaText}{${rules}}` : rules
      })
      .join('')
    if (css || repeated || root.hasAttribute(PSEUDO_ATTRIBUTE)) {
      repeated ??= new CSSStyleSheet()
      repeated.replaceSync(css + NO_PSEUDO)
      if (!document.adoptedStyleSheets.includes(repeated)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, repeated]
    }
  }
  const matching: number[] = []
  for (const [selector, place] of places) {
    try {
      if (source.matches(selector)) matching.push(place)
    } catch {
      // A selector only its own stylesheet understands
    }
  }
  const mark = matching.join(' ')
  if (mark !== (root.getAttribute(PLACE_ATTRIBUTE) ?? '')) root.setAttribute(PLACE_ATTRIBUTE, mark)
}

/** Reads the page's styles again for the next copy, since a rule may have changed in place */
export const refreshStyles = () => (seen = '')

/** Takes the repeated styles out again */
export function removeStyles() {
  seen = ''
  places.clear()
  if (!repeated) return
  document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => sheet !== repeated)
  repeated = null
}
