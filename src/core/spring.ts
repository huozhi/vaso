export type Spring = { value: number; velocity: number }

// Slow frames (Safari filtering a large copy) are split into steps this short, in seconds. A stiff spring taking one
// long step overshoots further each time instead of settling
const MAX_STEP = 1 / 120

/** Moves `spring` towards `target` over `dt` seconds. It's critically damped at `damping` = 2√stiffness */
export function stepSpring(spring: Spring, target: number, stiffness: number, damping: number, dt: number) {
  const steps = Math.ceil(dt / MAX_STEP)
  for (let i = 0; i < steps; i++) {
    spring.velocity += ((target - spring.value) * stiffness - spring.velocity * damping) * (dt / steps)
    spring.value += spring.velocity * (dt / steps)
  }
}
