// What the visitor asked their system for. Read live, so changing a setting applies at once

function mediaQuery(query: string) {
  let list: MediaQueryList | null | undefined
  return () => (list ??= typeof matchMedia === 'undefined' ? null : matchMedia(query))
}

const reducedMotion = mediaQuery('(prefers-reduced-motion: reduce)')
const reducedTransparency = mediaQuery('(prefers-reduced-transparency: reduce)')

export const prefersReducedMotion = () => !!reducedMotion()?.matches
export const prefersReducedTransparency = () => !!reducedTransparency()?.matches

/** Calls `listener` when the reduced transparency setting changes. Returns the unsubscribe function */
export function watchReducedTransparency(listener: () => void) {
  const list = reducedTransparency()
  list?.addEventListener('change', listener)
  return () => list?.removeEventListener('change', listener)
}

/** With reduced transparency, glass that carries content stops refracting and frosts over by at least this much, in
 * px, so what's behind it can't compete with what's on it. Glass without content of its own (a lens, a highlight, the
 * pill of a segmented control) stays clear: what's behind it is what it's there to show */
export const REDUCED_TRANSPARENCY_BLUR = 24

/** Whether `root` has content besides the glass's own elements */
export function carriesContent(root: Element, internals: (Node | null)[]) {
  for (const node of root.childNodes) {
    if (internals.includes(node)) continue
    if (node instanceof Element || node.textContent!.trim()) return true
  }
  return false
}
