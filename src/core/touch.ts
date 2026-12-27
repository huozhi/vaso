// Presses and ripples on a glass, or on a member of a group: pointer and keyboard in, displacement out

import type { MapEffect } from './optics'
import { prefersReducedMotion } from './preferences'
import { stepSpring } from './spring'

export type TouchSettings = { pressable: boolean; ripple: boolean; fluidity: number }

/** `fluidity` within its range, 0 to 2 */
export const fluidityOf = (fluidity = 1) => Math.min(2, Math.max(0, fluidity))
type Point = { x: number; y: number }

// How long a ripple runs, and how fast and wide its ring is
const RIPPLE_LIFE = 1.6
const RIPPLE_SPEED = 380
const RIPPLE_WIDTH = 20

/** How much a full press grows the glass */
export const PRESS_SWELL = 0.035

/** The size of the lens a press forms under the finger */
export const pressLens = (width: number, height: number) => Math.min(52, Math.min(width, height) * 0.35)

// Space and Enter type into these instead of pressing something
const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    /^(TEXTAREA|SELECT)$/.test(target.tagName) ||
    (target instanceof HTMLInputElement && !/^(button|checkbox|color|file|image|radio|reset|submit)$/.test(target.type)))

export type Touch = ReturnType<typeof createTouch>

/**
 * Follows presses on `element`. `locate` turns viewport coordinates into the map's pixels, and `wake` starts the
 * animation, which then calls `step` every frame while `active`
 */
export function createTouch(element: HTMLElement, settings: () => TouchSettings, locate: (x: number, y: number) => Point, wake: () => void) {
  // `calm`: the visitor asked for reduced motion, so the swell settles without overshooting
  let calm = false
  const swell = { value: 0, velocity: 0 }
  let target = 0
  let at: Point = { x: 0, y: 0 }
  let ripples: (Point & { t0: number })[] = []
  let key: string | null = null

  const press = (point: Point) => {
    const { pressable, ripple } = settings()
    // With reduced motion, a press still swells the glass (calmly), but no ripple runs through it
    calm = prefersReducedMotion()
    if (pressable) {
      target = 1
      at = point
    }
    if (ripple && !calm) ripples.push({ ...point, t0: performance.now() / 1000 })
    if (target || ripples.length) wake()
  }
  const release = () => {
    key = null
    if (!target) return
    target = 0
    wake()
  }

  const onDown = (event: PointerEvent) => {
    if (settings().pressable || settings().ripple) press(locate(event.clientX, event.clientY))
  }
  const onMove = (event: PointerEvent) => {
    if (target && key === null) at = locate(event.clientX, event.clientY)
  }
  // Space and Enter press a focused control too. The glass swells around the control's middle
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.repeat || key !== null || (event.key !== ' ' && event.key !== 'Enter')) return
    if (!(settings().pressable || settings().ripple) || isEditable(event.target)) return
    const box = (event.target as Element).getBoundingClientRect()
    key = event.key
    press(locate(box.left + box.width / 2, box.top + box.height / 2))
  }
  const onKeyUp = (event: KeyboardEvent) => {
    if (event.key === key) release()
  }
  const onPointerEnd = () => {
    if (key === null) release()
  }
  // The key comes up somewhere else if the press moved focus (it opened a dialog, say)
  const onFocusOut = () => {
    if (key !== null) release()
  }

  const listeners = [
    ['pointerdown', onDown],
    ['pointermove', onMove],
    ['pointerup', onPointerEnd],
    ['pointercancel', onPointerEnd],
    ['pointerleave', onPointerEnd],
    ['keydown', onKeyDown],
    ['keyup', onKeyUp],
    ['focusout', onFocusOut],
  ] as [string, EventListener][]
  for (const [type, listener] of listeners) element.addEventListener(type, listener)

  return {
    /** How far the glass is pressed, 0 to its fluidity, a little past either end while it settles */
    value: () => swell.value * settings().fluidity,
    active: () => target > 0 || swell.value !== 0 || ripples.length > 0,
    step(t: number, dt: number) {
      // A slightly underdamped spring, so the glass overshoots a little as it swells and settles. With reduced motion
      // it's critically damped (2√300): the glass still answers the press, but doesn't wobble
      stepSpring(swell, target, 300, calm ? 34.6 : 20, dt)
      ripples = ripples.filter((r) => t - r.t0 < RIPPLE_LIFE)
      if (target === 0 && Math.abs(swell.value) < 0.002 && Math.abs(swell.velocity) < 0.01) swell.value = swell.velocity = 0
    },
    /** Adds the ripples, and the lens under the finger, to a displacement map */
    effect(t: number, lens: number): MapEffect {
      const { fluidity } = settings()
      const pressed = swell.value * fluidity
      return (x, y, inside, out) => {
        const edge = Math.min(1, Math.max(inside, 0) / 6)
        for (const r of ripples) {
          const age = t - r.t0
          const dx = x - r.x
          const dy = y - r.y
          const dist = Math.sqrt(dx * dx + dy * dy) || 1
          const u = (dist - age * RIPPLE_SPEED) / RIPPLE_WIDTH
          if (u < -3 || u > 3) continue
          const wave = Math.sin(u * 2.2) * Math.exp(-u * u) * Math.exp(-age * 1.8) * 0.7 * fluidity * edge
          out.x += (dx / dist) * wave
          out.y += (dy / dist) * wave
        }
        // The finger swells the glass under it into a small magnifying lens
        if (pressed > 0.01) {
          const dx = x - at.x
          const dy = y - at.y
          const dist = Math.sqrt(dx * dx + dy * dy) || 1
          const k = Math.exp(-(dist * dist) / (2 * lens * lens)) * Math.min(1, dist / lens) * pressed * 0.4 * edge
          out.x -= (dx / dist) * k
          out.y -= (dy / dist) * k
        }
      }
    },
    destroy() {
      for (const [type, listener] of listeners) element.removeEventListener(type, listener)
    },
  }
}
