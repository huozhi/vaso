// What the visitor asked their system for. Read live, so changing a setting applies at once

function mediaQuery(query: string) {
  let list: MediaQueryList | null | undefined
  return () => (list ??= typeof matchMedia === 'undefined' ? null : matchMedia(query))
}

const reducedMotion = mediaQuery('(prefers-reduced-motion: reduce)')

export const prefersReducedMotion = () => !!reducedMotion()?.matches
