'use client'

import { useEffect, useRef } from 'react'
import { Vaso, VasoGroup } from 'vaso'
import { Spring } from '../lab/ui'

const VERTEX = `attribute vec2 a; varying vec2 uv; void main() { uv = a * .5 + .5; gl_Position = vec4(a, 0., 1.); }`

// Bends the photo from the foot of the stem up, more the higher it gets, with a flutter in the petals. The sky around the
// flower is smooth, so it can bend along without anyone seeing it
const FRAGMENT = `precision highp float;
varying vec2 uv;
uniform sampler2D photo;
uniform vec2 cover;
uniform float t;
uniform float wind;
void main() {
  vec2 p = (uv - .5) * cover + .5;
  float up = pow(clamp(p.y, 0., 1.), 1.5);
  float gust = .6 + .4 * sin(t * .23) * sin(t * .11 + 2.);
  float sway = sin(t * .8) * .6 + sin(t * 1.37 + 1.) * .3 + sin(t * 2.3) * .1;
  float petals = smoothstep(.42, .1, distance(p, vec2(.57, .68)));
  vec2 bend = vec2(.03 * up * gust * sway, 0.);
  bend.x += wind * up * (.15 + .012 * sin(t * 3.1));
  bend += petals * (gust + wind * 1.6) * vec2(sin(p.y * 17. + t * 2.1) * .0045, sin(p.x * 21. - t * 2.6) * .004);
  float edge = smoothstep(0., .12, uv.x) * smoothstep(1., .88, uv.x) * smoothstep(1., .95, uv.y);
  gl_FragColor = texture2D(photo, p - bend * edge);
}`

type Wind = React.RefObject<Spring>

/** The flower, moving in the wind. The photo stays underneath for browsers without WebGL and for reduced motion */
function Flower({ wind }: { wind: Wind }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const element = canvas.current!
    // Browsers that refract a copy of the page read the canvas between its frames
    const gl = element.getContext('webgl', { preserveDrawingBuffer: true, antialias: false })
    if (!gl || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const program = gl.createProgram()!
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(gl.getAttribLocation(program, 'a'), 2, gl.FLOAT, false, 0, 0)
    const cover = gl.getUniformLocation(program, 'cover')
    const time = gl.getUniformLocation(program, 't')
    const strength = gl.getUniformLocation(program, 'wind')

    let raf = 0
    let visible = false
    let last = 0
    let t = 0
    const photo = new Image()
    const draw = (now: number) => {
      raf = visible ? requestAnimationFrame(draw) : 0
      const ratio = Math.min(devicePixelRatio, 1.5)
      const width = Math.round(element.clientWidth * ratio)
      const height = Math.round(element.clientHeight * ratio)
      if (element.width !== width || element.height !== height) {
        element.width = width
        element.height = height
        gl.viewport(0, 0, width, height)
      }
      // As object-fit: cover does it
      const fit = width / height / (photo.naturalWidth / photo.naturalHeight)
      gl.uniform2f(cover, Math.min(1, fit), Math.min(1, 1 / fit))
      // Everything flutters faster in strong wind
      t += Math.min(0.032, (now - last) / 1000) * (1 + 2 * Math.max(0, wind.current.value))
      last = now
      gl.uniform1f(time, t)
      gl.uniform1f(strength, wind.current.value)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      if (visible && !raf) raf = requestAnimationFrame(draw)
    })
    photo.onload = () => {
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, photo)
      for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      observer.observe(element)
    }
    photo.src = '/hero.jpg'
    return () => {
      observer.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [wind])
  return <canvas ref={canvas} className="landscape" aria-hidden />
}

/** The big word. It's text to type over, and shrinks to fit what's typed */
function Word() {
  const word = useRef<HTMLDivElement>(null)
  const fit = () => {
    const element = word.current!
    element.style.fontSize = ''
    const room = element.parentElement!.clientWidth * 0.92
    const size = parseFloat(getComputedStyle(element).fontSize)
    if (element.scrollWidth > room) element.style.fontSize = `${(size * room) / element.scrollWidth}px`
  }
  useEffect(() => {
    addEventListener('resize', fit)
    return () => removeEventListener('resize', fit)
  }, [])
  return (
    <div className="live-word-box">
      <div
        ref={word}
        className="live-word"
        role="textbox"
        aria-label="Type your own word"
        contentEditable="plaintext-only"
        suppressContentEditableWarning
        spellCheck={false}
        autoCapitalize="off"
        onInput={fit}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === 'Escape') {
            event.preventDefault()
            event.currentTarget.blur()
          }
        }}
        onBlur={(event) => {
          if (event.currentTarget.textContent!.trim()) return
          event.currentTarget.textContent = 'vaso'
          fit()
        }}
      >
        vaso
      </div>
    </div>
  )
}

/** Blows on everything in the scene: a breeze while it's pointed at, a gust while it's held */
function WindButton({ wind }: { wind: Wind }) {
  const since = useRef(0)
  const calm = useRef<ReturnType<typeof setTimeout>>(undefined)
  const blow = (strength: number) => {
    clearTimeout(calm.current)
    if (strength === 1) since.current = performance.now()
    wind.current.target = strength
  }
  // Even a tap is worth a gust
  const rest = (strength: number) => {
    clearTimeout(calm.current)
    calm.current = setTimeout(() => blow(strength), Math.max(0, since.current + 550 - performance.now()))
  }
  useEffect(() => () => clearTimeout(calm.current), [])
  const isPress = (event: React.KeyboardEvent) => event.key === ' ' || event.key === 'Enter'
  return (
    <Vaso asChild pressable light="pointer" radius={999} refraction={1.4} frost={0.4} dispersion={0.4} specular={1}>
      <button
        type="button"
        className="live-wind"
        aria-label="Blow"
        onPointerEnter={(event) => event.pointerType === 'mouse' && blow(0.22)}
        onPointerDown={() => blow(1)}
        onPointerUp={(event) => rest(event.pointerType === 'mouse' ? 0.22 : 0)}
        onPointerCancel={() => rest(0)}
        onPointerLeave={() => rest(0)}
        onKeyDown={(event) => isPress(event) && !event.repeat && blow(1)}
        onKeyUp={(event) => isPress(event) && rest(0)}
        onBlur={() => rest(0)}
        onContextMenu={(event) => event.preventDefault()}
      >
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
          <path d="M3 8.5h10.5a2.75 2.75 0 1 0-2.6-3.6" />
          <path d="M3 12.5h15.2a2.9 2.9 0 1 1-2.7 3.9" />
          <path d="M3 16.5h7.6a2.3 2.3 0 1 1-2.2 3" />
        </svg>
      </button>
    </Vaso>
  )
}

/** A page under glass. The large lens follows the pointer and lets it through, so everything is used through the glass */
export function LiveHero({ children }: { children: React.ReactNode }) {
  const scene = useRef<HTMLDivElement>(null)
  const lenses = useRef<HTMLElement>(null)
  const wind = useRef(new Spring(0, 60, 7))

  useEffect(() => {
    const root = scene.current!
    const [big, small] = lenses.current!.querySelectorAll<HTMLElement>('.lens')
    const word = root.querySelector<HTMLElement>('.live-word')!
    const still = matchMedia('(prefers-reduced-motion: reduce)')
    // Where the middles of both lenses are, in fractions of the scene. They start where the CSS puts them
    const at = [new Spring(0.35, 70, 13), new Spring(0.58, 70, 13), new Spring(0.49, 38, 8), new Spring(0.42, 38, 8)]
    let pointer: { x: number; y: number } | null = null
    let lastMove = -Infinity
    let raf = 0
    let last = 0

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min(0.032, (now - last) / 1000)
      last = now
      const t = now / 1000
      const { width, height } = root.getBoundingClientRect()
      const resting = !pointer || now - lastMove > 6000
      if (!resting) {
        at[0].target = pointer!.x
        at[1].target = pointer!.y
        // The small one circles close enough to run together with the large one every now and then
        const reach = (big.offsetWidth + small.offsetWidth) / 2 + 14 + Math.sin(t * 0.9) * 26
        const side = pointer!.x > 0.72 ? Math.PI : 0
        at[2].target = pointer!.x + (Math.cos(side - 0.55 + Math.sin(t * 0.5) * 0.5) * reach) / width
        at[3].target = pointer!.y + (Math.sin(side ? 0.55 : -0.55 + Math.sin(t * 0.5) * 0.5) * reach) / height
      } else if (!still.matches) {
        at[0].target = 0.44 + 0.2 * Math.sin(t * 0.31)
        at[1].target = 0.48 + 0.12 * Math.sin(t * 0.47 + 1)
        at[2].target = 0.5 + 0.19 * Math.sin(t * 0.31 + 2.6)
        at[3].target = 0.44 + 0.16 * Math.sin(t * 0.39 + 3)
      }
      const blown = still.matches ? 0 : wind.current.step(dt)
      // The smaller lens is the lighter one
      at[0].target += blown * 0.2
      at[2].target += blown * 0.36
      for (const spring of at) spring.step(dt)
      word.style.transform = `skewX(${-9 * blown}deg)`
      big.style.transform = `translate(calc(${at[0].value * width}px - 50%), calc(${at[1].value * height}px - 50%))`
      small.style.transform = `translate(calc(${at[2].value * width}px - 50%), calc(${at[3].value * height}px - 50%))`
    }
    const leave = () => {
      pointer = null
    }
    const follow = (event: PointerEvent) => {
      // The lenses keep off the other glass
      if ((event.target as Element).closest('.live-wind, .scene-theme')) return leave()
      const box = root.getBoundingClientRect()
      pointer = { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height }
      lastMove = performance.now()
    }
    const observer = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(raf)
      if (!entry.isIntersecting) return
      last = performance.now()
      raf = requestAnimationFrame(frame)
    })
    observer.observe(root)
    root.addEventListener('pointermove', follow)
    root.addEventListener('pointerdown', follow)
    root.addEventListener('pointerleave', leave)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(raf)
      root.removeEventListener('pointermove', follow)
      root.removeEventListener('pointerdown', follow)
      root.removeEventListener('pointerleave', leave)
    }
  }, [])

  return (
    <div className="scene live" ref={scene}>
      <img className="landscape" src="/hero.jpg" fetchPriority="high" alt="" draggable={false} />
      <Flower wind={wind} />
      <Word />
      <VasoGroup ref={lenses} className="lenses" aria-hidden smooth={46} refraction={1.1} specular={1} dispersion={0.4} frost={0} overflow={0}>
        <Vaso style={{ position: 'absolute' }} className="lens" radius={999} />
        <Vaso style={{ position: 'absolute' }} className="lens" radius={999} />
      </VasoGroup>
      <WindButton wind={wind} />
      <div className="scene-theme">{children}</div>
    </div>
  )
}
