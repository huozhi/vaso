import { useEffect, useReducer, useRef, useState } from 'react'

export const finishes = {
  Clear: { light: 315, intensity: 80, depth: 1.4, dispersion: 0.5, blur: 0.2 },
  Frosted: { light: 315, intensity: 50, depth: 0.8, dispersion: 0.1, blur: 8 },
  Crystal: { light: 315, intensity: 100, depth: 2.4, dispersion: 1.2, blur: 0 },
  Concave: { light: 315, intensity: 70, depth: -1.6, dispersion: 0.3, blur: 0 },
  Iridescent: { light: 315, intensity: 90, depth: 2, dispersion: 3, blur: 0.4 },
}

export const shapes = {
  Lens: { width: 180, height: 180, radius: 90 },
  Button: { width: 144, height: 52, radius: 26 },
  'Tab bar': { width: 288, height: 64, radius: 32 },
  Toolbar: { width: 220, height: 56, radius: 18 },
  Panel: { width: 240, height: 180, radius: 48 },
}

export const optics = [
  { key: 'light', name: 'Light angle', min: 0, max: 360, unit: '°', step: 1 },
  { key: 'intensity', name: 'Intensity', min: 0, max: 100, unit: '%', step: 1 },
  { key: 'depth', name: 'Refraction', min: -5, max: 5, unit: '', step: 0.1 },
  { key: 'dispersion', name: 'Dispersion', min: 0, max: 3, unit: '', step: 0.1 },
  { key: 'blur', name: 'Frost', min: 0, max: 10, unit: 'px', step: 0.1 },
] as const

export const geometry = [
  { key: 'width', name: 'Width', min: 32, max: 1200, unit: '', step: 1 },
  { key: 'height', name: 'Height', min: 32, max: 1200, unit: '', step: 1 },
  { key: 'radius', name: 'Radius', min: 0, max: 600, unit: '', step: 1 },
] as const

export type Field = (typeof optics)[number] | (typeof geometry)[number]
export type Shape = keyof typeof shapes
export const initial = { shape: 'Panel' as Shape, ...shapes.Panel, ...finishes.Crystal, x: 50, y: 50 }
export type Material = typeof initial
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

export function normalize(m: Material): Material {
  const next = { ...m }
  for (const { key, min, max, step } of [...geometry, ...optics]) {
    const value = Number.isFinite(m[key]) ? m[key] : initial[key]
    next[key] = Number(clamp(value, min, max).toFixed(step === 1 ? 0 : 1))
  }
  next.radius = Math.min(next.radius, Math.ceil(Math.min(next.width, next.height) / 2))
  for (const key of ['x', 'y'] as const) next[key] = Number(clamp(m[key], 0, 100).toFixed(2))
  return next
}

// Explicit allowlist keeps local files and unrelated URL parameters out of material links.
export function materialLink(m: Material) {
  const params = new URLSearchParams()
  for (const key of Object.keys(initial)) params.set(key, String(m[key]))
  return location.origin + location.pathname + '#glass?' + params
}

function fromHash() {
  if (!location.hash.startsWith('#glass?')) return
  const params = new URLSearchParams(location.hash.slice(7))
  const m = { ...initial }
  for (const key of Object.keys(initial) as (keyof Material)[]) {
    const value = params.get(key)
    if (!value) continue
    if (key === 'shape') {
      if (Object.hasOwn(shapes, value)) m.shape = value as Shape
    } else if (Number.isFinite(Number(value))) m[key] = Number(value)
  }
  return normalize(m)
}

type History = { past: Material[]; value: Material; future: Material[]; group: number }
type Action = { change: Partial<Material>; group: number } | 'undo' | 'redo'

function edit(state: History, action: Action): History {
  const { past, value, future } = state
  if (action === 'undo') return past.length
    ? { past: past.slice(0, -1), value: past.at(-1)!, future: [value, ...future], group: -1 } : state
  if (action === 'redo') return future.length
    ? { past: [...past, value], value: future[0], future: future.slice(1), group: -1 } : state
  const next = normalize({ ...value, ...action.change })
  if (Object.keys(next).every(key => next[key] === value[key])) return state
  return {
    past: state.group === action.group ? past : [...past.slice(-49), value],
    value: next, future: [], group: action.group,
  }
}

export function useMaterial() {
  const [history, dispatch] = useReducer(edit, { past: [], value: initial, future: [], group: -1 })
  const [isShared, setIsShared] = useState(false)
  const serial = useRef(0)
  const gesture = useRef<number | null>(null)
  const begin = () => { gesture.current = ++serial.current }
  const end = () => { gesture.current = null }
  const change = (patch: Partial<Material>) => dispatch({ change: patch, group: gesture.current ?? ++serial.current })

  useEffect(() => {
    const restore = () => {
      const shared = fromHash()
      setIsShared(Boolean(shared))
      if (!shared) return
      dispatch({ change: shared, group: ++serial.current })
      document.getElementById('playground')?.scrollIntoView()
    }
    restore()
    window.addEventListener('hashchange', restore)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    window.addEventListener('blur', end)
    return () => {
      window.removeEventListener('hashchange', restore)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      window.removeEventListener('blur', end)
    }
  }, [])
  return { ...history, change, begin, dispatch, isShared }
}
