// Glass that stretches as it moves, like a drop: its tail lags behind, then catches up and sloshes a little past.
// The glass only watches where it is, so it doesn't matter what moves it: CSS, a drag, any animation library.

import { prefersReducedMotion } from './preferences'
import { type Spring, stepSpring } from './spring'

export type Edges = { top: number; right: number; bottom: number; left: number }

/** Px of tail per px/s of speed */
const TAIL = 0.03
const STIFFNESS = 260
const DAMPING = 17
/** Longest tail, in px and as a fraction of the glass's shorter side */
const MAX_TAIL = 40
const MAX_TAIL_RATIO = 0.7
/** How much a stretched glass thins, per px of tail, and at most as a fraction of its thickness */
const THINNING = 0.18
const MAX_THINNING = 0.12
/** A jump this long within a frame is a change of place (a new route, a reordered list), not motion */
const TELEPORT = 240
/** Scrolling moves everything on screen, so glass doesn't react to it, or within this many ms of it */
const SCROLL_QUIET = 80

let lastScroll = -Infinity
let watchers = 0
const onScroll = () => (lastScroll = performance.now())

/** Keeps track of scrolling while any elastic glass exists. Returns the function that stops it */
export function watchScroll() {
  if (!watchers++) window.addEventListener('scroll', onScroll, { capture: true, passive: true })
  return () => {
    if (!--watchers) window.removeEventListener('scroll', onScroll, { capture: true })
  }
}

// How far a box moved along one axis, from how far its two edges did. Edges moving apart are a resize
const travel = (a: number, b: number) => (a * b <= 0 ? 0 : Math.abs(a) < Math.abs(b) ? a : b)

const half = (n: number) => Math.round(n * 2) / 2

export type Elastic = ReturnType<typeof createElastic>

/** `followScroll`: positions are relative to something that scrolls along, so scrolling needn't be ignored */
export function createElastic(followScroll = false) {
  let last: Edges | null = null
  const x: Spring = { value: 0, velocity: 0 }
  const y: Spring = { value: 0, velocity: 0 }

  const spring = (axis: Spring, speed: number, amount: number, limit: number, dt: number) => {
    const target = Math.max(-limit, Math.min(limit, speed * TAIL * amount))
    stepSpring(axis, target, STIFFNESS, DAMPING, dt)
    axis.value = Math.max(-limit, Math.min(limit, axis.value))
    if (!target && Math.abs(axis.value) < 0.3 && Math.abs(axis.velocity) < 8) axis.value = axis.velocity = 0
  }

  return {
    /** Forgets where the glass was, so it doesn't count the way from there as motion */
    reset() {
      last = null
      x.value = x.velocity = y.value = y.velocity = 0
    },
    moving: () => x.value !== 0 || y.value !== 0,
    /** Takes in where the glass is now. `amount` scales the stretch */
    step(box: Edges, amount: number, dt: number) {
      const before = last
      last = { top: box.top, right: box.right, bottom: box.bottom, left: box.left }
      let dx = 0
      let dy = 0
      if (before && dt > 0 && !prefersReducedMotion() && (followScroll || performance.now() - lastScroll > SCROLL_QUIET)) {
        dx = travel(box.left - before.left, box.right - before.right)
        dy = travel(box.top - before.top, box.bottom - before.bottom)
        if (Math.abs(dx) > TELEPORT || Math.abs(dy) > TELEPORT) dx = dy = 0
      }
      const limit = Math.min(MAX_TAIL, Math.min(box.right - box.left, box.bottom - box.top) * MAX_TAIL_RATIO) * Math.min(1, amount)
      const step = Math.min(dt, 0.05)
      spring(x, dt > 0 ? dx / dt : 0, amount, limit, step)
      spring(y, dt > 0 ? dy / dt : 0, amount, limit, step)
    },
    /** How far each side reaches past the glass at rest. Snapped to half pixels, so slow motion doesn't redraw */
    edges(width: number, height: number): Edges {
      const thinX = Math.min(Math.abs(y.value) * THINNING, width * MAX_THINNING) / 2
      const thinY = Math.min(Math.abs(x.value) * THINNING, height * MAX_THINNING) / 2
      return {
        top: half(Math.max(y.value, 0) - thinY),
        right: half(Math.max(-x.value, 0) - thinX),
        bottom: half(Math.max(-y.value, 0) - thinY),
        left: half(Math.max(x.value, 0) - thinX),
      }
    },
  }
}

/** `elastic` as a number: on is 1 */
export const elasticAmount = (elastic: boolean | number | undefined) => Math.max(0, Number(elastic ?? 0)) || 0
