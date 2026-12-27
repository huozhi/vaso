// Makes up pages out of nested boxes, styles and rules. The same number always makes the same page

const COLORS = ['#c00', '#fc0', '#063', '#8cf', '#036', '#f8c', '#222', '#fff', '#c4f', '#fd6']
const WORDS = ['Glass over words', 'Some longer text that wraps over a few lines when the box is narrow', 'One', 'Many <b>bold</b> and <i>slanted</i> words']
const SELECTORS = ['.a>*', '.b>:nth-child(2)', '.c>:first-child', '.d :last-child', '#i0', '#i1 *', 'section>div', '.a+.b', '.b~*', 'body>*', 'body>.a>*', 'p:nth-of-type(2)', '.c:has(>p)', '.a::before', '.d>.b::after', 'li:nth-child(odd)', 'body::before', '[style*="flex"]>*']
const ACTIONS = ['none', 'none', 'scroll', 'inner', 'class', 'append', 'text', 'remove', 'style']

/** The page for a number: `{ html, action }` */
export function makePage(seed) {
  let state = (seed * 2654435761) >>> 0
  const random = () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }
  const pick = (list) => list[Math.floor(random() * list.length)]
  const chance = (share) => random() < share
  const int = (from, to) => Math.floor(from + random() * (to - from + 1))
  const color = () => pick(COLORS)
  const background = () =>
    pick([
      color,
      () => `linear-gradient(${int(0, 180)}deg,${color()},${color()})`,
      () => `repeating-linear-gradient(${int(0, 180)}deg,${color()} 0 20px,${color()} 20px 40px)`,
      () => `radial-gradient(circle,${color()},${color()})`,
    ])()
  const declaration = () =>
    pick([
      () => `background:${background()}`,
      () => `background:${background()}`,
      () => `color:${color()}`,
      () => `padding:${int(0, 40)}px`,
      () => `margin:${int(-10, 50)}px ${int(0, 30)}px`,
      () => `border:${int(1, 12)}px solid ${color()}`,
      () => `border-radius:${int(0, 60)}px`,
      () => 'position:relative',
      () => `position:relative;left:${int(-20, 40)}px;top:${int(-20, 30)}px`,
      () => `position:absolute;left:${int(0, 60)}%;top:${int(0, 60)}%;width:${int(20, 60)}%`,
      () => `position:absolute;right:${int(0, 80)}px;bottom:${int(0, 80)}px`,
      () => `position:fixed;left:${int(0, 300)}px;top:${int(0, 200)}px;width:${int(100, 400)}px;height:${int(50, 300)}px`,
      () => `position:sticky;top:${int(0, 40)}px`,
      () => 'inset:0',
      () => `height:${int(60, 400)}px;overflow:${pick(['hidden', 'auto', 'clip', 'scroll'])}`,
      () => `transform:${pick(['rotate(8deg)', 'scale(1.2)', 'scale(.8)', 'translate(10%,20px)', 'skewX(6deg)'])}`,
      () => `opacity:${int(3, 9) / 10}`,
      () => `filter:${pick(['blur(2px)', 'hue-rotate(90deg)', 'invert(1)', 'drop-shadow(0 8px 4px #000)'])}`,
      () => `display:flex;gap:${int(0, 20)}px;align-items:${pick(['center', 'start', 'stretch', 'end'])};flex-wrap:${pick(['wrap', 'nowrap'])}`,
      () => `display:grid;grid-template-columns:${pick(['1fr 1fr', 'repeat(3,1fr)', 'auto 1fr'])};gap:${int(0, 20)}px`,
      () => `float:${pick(['left', 'right'])};width:${int(20, 50)}%`,
      () => 'display:inline-block',
      () => `z-index:${int(-1, 3)}`,
      () => `columns:${int(2, 3)}`,
      () => `font-size:${pick(['1.5em', '3rem', '6vw', '40px', '80%'])}`,
      () => `text-align:${pick(['center', 'right'])}`,
      () => `line-height:${pick(['1', '2', '30px'])}`,
      () => `letter-spacing:${int(0, 6)}px`,
      () => `clip-path:inset(${int(0, 20)}px round 20px)`,
      () => `box-shadow:0 0 ${int(5, 40)}px ${int(0, 10)}px ${color()}`,
      () => `width:${int(30, 100)}%`,
      () => `min-height:${int(50, 300)}px`,
      () => `max-width:${int(200, 700)}px`,
      () => `mix-blend-mode:${pick(['multiply', 'difference', 'screen'])}`,
      () => 'writing-mode:vertical-rl;height:200px',
      () => `--c:${color()}`,
      () => 'background:var(--c,#8cf)',
      () => 'isolation:isolate',
      () => 'visibility:hidden',
      () => `zoom:${int(8, 12) / 10}`,
      () => 'direction:rtl',
      () => 'contain:paint',
      () => 'container-type:inline-size',
      () => 'background-attachment:fixed',
      () => 'mask:linear-gradient(#000,transparent)',
    ])()
  const css = (count) => Array.from({ length: count }, declaration).join(';')
  const drawing = () => `<svg xmlns='http://www.w3.org/2000/svg' width='100' height='100'><rect width='100' height='100' fill='${color()}'/><path d='M0 100L50 0L100 100' fill='${color()}'/></svg>`
  const leaf = () =>
    pick([
      () => pick(WORDS),
      () => `<p style="${css(int(0, 2))}">${pick(WORDS)}</p>`,
      () => `<h2 style="${css(int(0, 2))}">${pick(WORDS)}</h2>`,
      () => `<svg width="${int(50, 200)}" height="${int(50, 150)}" style="${css(1)}"><rect width="100%" height="60%" fill="${color()}"/><circle cx="50" cy="50" r="40" fill="${color()}"/></svg>`,
      () => `<button style="font-size:30px;${css(1)}">Press</button>`,
      () => `<input value="typed" style="font-size:40px;width:200px;${css(1)}">`,
      () => `<ul style="${css(1)}"><li>${pick(WORDS)}</li><li>${pick(WORDS)}</li></ul>`,
      () => `<table style="${css(1)}"><tr><td style="background:${color()}">${pick(WORDS)}</td><td>${pick(WORDS)}</td></tr></table>`,
      () => `<img width="${int(60, 260)}" height="${int(60, 200)}" style="${css(1)}" src="data:image/svg+xml,${encodeURIComponent(drawing())}">`,
    ])()

  const place = pick(['', '', '', 'position:fixed;left:200px;top:150px', 'position:relative;left:0;top:0;flex:none'])
  const glass = `<div id="glass" style="${place}"></div>`
  const glassAt = int(0, 5)
  let boxes = 0
  let ids = 0
  let placed = false
  const box = (depth) => {
    const index = boxes++
    const children = Array.from({ length: int(1, 4) }, () => (depth > 0 && chance(0.6) ? box(depth - 1) : leaf()))
    if (!placed && index >= glassAt) {
      placed = true
      children.splice(int(0, children.length), 0, glass)
    }
    const tag = pick(['div', 'section', 'div'])
    const id = chance(0.15) ? ` id="i${ids++}"` : ''
    return `<${tag} class="${pick(['a', 'b', 'c', 'd'])}"${id} style="${css(int(0, 3))}">${children.join('')}</${tag}>`
  }
  const rules = Array.from({ length: int(0, 4) }, () => {
    const [selector, pseudo] = pick(SELECTORS).split('::')
    return `${selector}:not(#glass)${pseudo ? `::${pseudo}` : ''}{${pseudo ? 'content:"x";' : ''}${css(int(1, 2))}}`
  })
  let html = Array.from({ length: int(1, 3) }, () => box(int(1, 3))).join('')
  if (!placed) html += glass
  return { html: `<style>${rules.join('\n')}</style>${html}`, action: { name: pick(ACTIONS), n: int(0, 1000), css: css(2) } }
}

/** What happens to the page once the glass is there. Runs in the page */
export function act({ name, n, css }) {
  const glass = document.getElementById('glass')
  const all = [...document.body.querySelectorAll('*')].filter((element) => !element.closest('#glass') && !element.matches('style'))
  const others = all.filter((element) => !element.contains(glass))
  const some = all[n % all.length]
  const other = others[n % others.length]
  if (name === 'scroll') scrollTo(0, n % 300)
  if (name === 'inner') {
    for (const element of all) {
      if (element.scrollHeight > element.clientHeight && getComputedStyle(element).overflowY !== 'visible') element.scrollTop = n % 150
    }
  }
  if (name === 'class') some.className = 'abcd'[n % 4]
  if (name === 'append') some.insertAdjacentHTML('beforeend', '<p style="background:#fd6;color:#036">Added</p>')
  if (name === 'text' && other && !other.children.length) other.textContent = 'Changed'
  if (name === 'remove') other?.remove()
  if (name === 'style') other?.setAttribute('style', css)
}
