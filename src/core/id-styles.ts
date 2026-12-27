// The backdrop copy can't carry the ids of what it copies: a page may only have one element of each id. Styles written
// for an id (`#hero { … }`) would then miss the copy, so they're repeated for an attribute that stands in for it

import { GLASS_LAYER_ATTRIBUTE } from './backdrop-copy'

/** Stands in for the id on a copied element */
export const ID_ATTRIBUTE = 'data-vaso-id'

// Attributes, strings and escapes may contain a `#`, a comma or a bracket that means nothing
const QUOTED = String.raw`\[(?:"(?:\\.|[^"\\])*"|[^\]"])*\]|"(?:\\.|[^"\\])*"`
const ID_SELECTOR = new RegExp(String.raw`${QUOTED}|#((?:[\w-]|[^\0-\x7f]|\\[0-9a-f]{1,6}\s?|\\.)+)|\\.`, 'gi')
const SELECTOR_PART = new RegExp(String.raw`${QUOTED}|\\.|::|[^]`, 'g')

// `:is()` counts as much as the strongest selector in it, so the stand-in keeps the weight of an id
const standIn = (selector: string) =>
  selector.replace(ID_SELECTOR, (all, id) => (id ? `:is([${ID_ATTRIBUTE}="${id}"],#${ID_ATTRIBUTE})` : all))

// The repeated rules come after the page's own, so they must never reach the page itself: `:where()` keeps them inside
// the glass, and adds no weight
const inCopy = () => `:where([${GLASS_LAYER_ATTRIBUTE}] *)`

/** The selectors of a list that have an id in them, for the copy. The others reach the copy as they are */
function selectorsForCopy(list: string) {
  const selectors: string[] = []
  let selector = ''
  let element = ''
  let depth = 0
  const end = () => {
    const next = standIn(selector)
    if (next !== selector || standIn(element) !== element) selectors.push(`${next.trimEnd()}${inCopy()}${standIn(element)}`)
    selector = element = ''
  }
  for (const part of list.match(SELECTOR_PART) ?? []) {
    if (part === '(') depth++
    if (part === ')') depth--
    if (part === ',' && !depth) end()
    // A pseudo-element comes last: nothing may follow it
    else if (element || (part === '::' && !depth)) element += part
    else selector += part
  }
  end()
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

/** What a rule comes to in the copy, or nothing if it has no id in it. `inside`: it's nested in a rule that has one */
function repeat(rule: CSSRule, base: string, inside = false): string {
  const { selectorText, style, cssRules, styleSheet, media } = rule as CSSStyleRule & CSSImportRule
  if (styleSheet) {
    const css = repeatAll(styleSheet)
    const layer = (rule as CSSImportRule).layerName
    const layered = css && layer != null ? `@layer ${layer}{${css}}` : css
    return css && media?.mediaText ? `@media ${media.mediaText}{${layered}}` : layered
  }
  const prelude = selectorText ?? (cssRules ? rule.cssText.slice(0, rule.cssText.indexOf('{')) : '')
  // Of the at-rules only `@scope` has selectors; a `#` in the others is a color
  const selectors = inside || prelude.startsWith('@scope') ? standIn(prelude) : selectorText ? selectorsForCopy(selectorText) : ''
  const own = inside || (!!selectors && selectors !== prelude)
  const next = own ? selectors : prelude
  const nested = cssRules ? Array.from(cssRules, (child) => repeat(child, base, own)).join('') : ''
  const declarations = own && style ? absolute(style.cssText, base) : ''
  // Declarations that follow a nested rule are a rule without a selector
  if (!prelude) return declarations
  return declarations || nested ? `${next}{${declarations}${nested}}` : ''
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

let repeated: CSSStyleSheet | null = null
let seen = ''

const pageSheets = () => [...document.styleSheets, ...document.adoptedStyleSheets].filter((sheet) => sheet !== repeated)

/** Takes the id off a copied element, and leaves a mark for the styles written for it */
export function replaceId(copy: Element, id = copy.id) {
  copy.removeAttribute('id')
  if (id) copy.setAttribute(ID_ATTRIBUTE, id)
}

/** Repeats the page's id styles for a new copy, if anything in it had an id */
export function repeatIdStyles(copy: Element) {
  // Browsers without constructed stylesheets (Safari before 16.4) go without
  if (!document.adoptedStyleSheets || !(copy.hasAttribute(ID_ATTRIBUTE) || copy.querySelector(`[${ID_ATTRIBUTE}]`))) return
  // Reading every rule takes a while, so it only happens when stylesheets came, went or grew
  const sheets = pageSheets()
  const now = sheets.map((sheet) => `${sheet.href}:${sheet.disabled}:${sheet.media.mediaText}:${rulesOf(sheet)?.length}`).join()
  if (now === seen) return
  seen = now
  const css = sheets
    .map((sheet) => {
      const rules = repeatAll(sheet)
      return rules && sheet.media.mediaText ? `@media ${sheet.media.mediaText}{${rules}}` : rules
    })
    .join('')
  if (!css && !repeated) return
  repeated ??= new CSSStyleSheet()
  repeated.replaceSync(css)
  if (!document.adoptedStyleSheets.includes(repeated)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, repeated]
}

/** Reads the page's styles again for the next copy, since a rule may have changed in place */
export const refreshIdStyles = () => (seen = '')

/** Takes the repeated styles out again */
export function removeIdStyles() {
  seen = ''
  if (!repeated) return
  document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => sheet !== repeated)
  repeated = null
}
