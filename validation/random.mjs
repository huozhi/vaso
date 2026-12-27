// Finds what nobody thought of: makes up pages, puts glass over them, and tests them like layouts.mjs does (see flat.mjs).
// A page counts when Chromium, which refracts what's really there, gets it right and another browser doesn't.
//
//   node validation/random.mjs [--modes chromium,webkit,firefox] [--from 0] [--count 160 | --seeds 6,13] [--shrink true]
//
// The same number always makes the same page, so a problem is marked by its number, in KNOWN. `--shrink true` makes a page
// as small as it can be while it still goes wrong, which takes a minute or two each: use it with `--seeds`, on the one
// you're about to fix, and put the result into PAGES in layouts.mjs. Needs `pnpm build`, but no server

import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { overFlat } from './flat.mjs'
import { loadPlaywright, MODES, parseArgs } from './lib.mjs'

// Pages that still go wrong. The check fails when another one does, and when one of these is fixed but still listed, so
// this is what's left to do. Changing how pages are made up makes other pages, and needs a new list
const KNOWN = [
  6, 13, 14, 19, 23, 32, 35, 39, 40, 47, 53, 54, 55, 61, 64, 67, 75, 83, 84, 96, 97, 109, 113, 118, 130, 131, 132, 141, 144, 159,
]

// Clearly wrong, in % of the glass, and clearly right
const WRONG = 3
const RIGHT = 1
// How often a page is tried while it's made smaller
const MAX_TRIES = 200
// Pages open at once
const AT_ONCE = 10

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
function act({ name, n, css }) {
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

/** Every way to take one thing out of a page. Runs in a blank page */
function smaller(html) {
  const parse = () => new DOMParser().parseFromString(html, 'text/html')
  const all = (document) => [...document.body.querySelectorAll('*:not(#glass)')]
  const found = []
  const add = (change) => {
    const document = parse()
    change(document)
    const next = `${document.head.innerHTML}${document.body.innerHTML}`
    if (next !== html && next.includes('id="glass"')) found.push(next)
  }
  const elements = all(parse())
  elements.forEach((element, i) => {
    if (!element.querySelector('#glass')) add((document) => all(document)[i].remove())
  })
  elements.forEach((element, i) => {
    if (element.children.length) add((document) => all(document)[i].replaceWith(...all(document)[i].childNodes))
  })
  const rules = (parse().querySelector('style')?.textContent ?? '').split('\n').filter(Boolean)
  rules.forEach((_, i) => add((document) => (document.querySelector('style').textContent = rules.filter((_, j) => j !== i).join('\n'))))
  if (!rules.length) add((document) => document.querySelector('style')?.remove())
  elements.forEach((element, i) => {
    const declarations = (element.getAttribute('style') ?? '').split(';').filter(Boolean)
    declarations.forEach((_, j) =>
      add((document) => {
        const rest = declarations.filter((_, k) => k !== j).join(';')
        if (rest) all(document)[i].setAttribute('style', rest)
        else all(document)[i].removeAttribute('style')
      }),
    )
    for (const name of ['class', 'id', 'style']) if (element.getAttribute(name) === '' || (name !== 'style' && element.hasAttribute(name))) add((document) => all(document)[i].removeAttribute(name))
  })
  return found
}

const optionsOf = (action) => (action.name === 'none' ? {} : { run: act, arg: action })

async function main() {
  const args = parseArgs({ modes: 'chromium,webkit,firefox', from: '0', count: '160', seeds: '', shrink: 'false' })
  const playwright = await loadPlaywright()
  const browsers = {}
  for (const mode of new Set(['chromium', ...args.modes])) browsers[mode] = await playwright[MODES[mode].engine].launch({ headless: !args.headed })
  const lab = await browsers.chromium.newPage()
  // Null when it can't be told: the glass is out of view, or the computer was too busy
  let skipped = 0
  const inChromium = new Map()
  const measure = async (mode, page) => {
    if (mode !== 'chromium') return compare(mode, page)
    const key = JSON.stringify(page)
    if (!inChromium.has(key)) inChromium.set(key, compare(mode, page))
    return inChromium.get(key)
  }
  const compare = async (mode, { html, action }) => {
    const result = await overFlat(browsers[mode], mode, html, optionsOf(action)).catch(() => void skipped++)
    return result?.wrong == null ? null : result
  }
  /** What's wrong with a page: 'looks', 'changes' or 'throws'. Chromium has to get the looks right, or the page doesn't count */
  const kindOf = async (mode, page) => {
    const result = await measure(mode, page)
    if (!result) return null
    if (result.errors.length) return 'throws'
    if (result.changed.length) return 'changes'
    if (mode === 'chromium' || result.wrong <= WRONG) return null
    const control = await measure('chromium', page)
    return control && control.wrong <= RIGHT ? 'looks' : null
  }
  const shrink = async (mode, page, kind) => {
    const failsIn = async (mode, page) => (await kindOf(mode, page)) === kind
    let current = page
    if (page.action.name !== 'none') {
      const still = { ...page, action: { name: 'none' } }
      if (await failsIn(mode, still)) current = still
    }
    // Goes through the ways to make it smaller, a few at once, and starts over after a round that found some
    for (let tries = 0, found = true; found && tries < MAX_TRIES; ) {
      found = false
      let at = 0
      for (let ways; (ways = (await lab.evaluate(smaller, current.html)).slice(at, at + AT_ONCE)).length && tries < MAX_TRIES; ) {
        tries += ways.length
        const fails = await Promise.all(ways.map((html) => failsIn(mode, { ...current, html })))
        const first = fails.findIndex(Boolean)
        if (first < 0) at += ways.length
        else {
          current = { ...current, html: ways[first] }
          at += first
          found = true
        }
      }
    }
    return current
  }

  const seeds = args.seeds ? args.seeds.split(',').map(Number) : Array.from({ length: Number(args.count) }, (_, i) => Number(args.from) + i)
  const broken = []
  const right = []
  let compared = 0
  const work = async () => {
    for (let seed; (seed = seeds.shift()) !== undefined; ) {
      const page = makePage(seed)
      const control = await measure('chromium', page)
      if (!control || control.wrong > RIGHT) continue
      compared++
      for (const mode of args.modes) {
        // One browser is enough to find it, but it has to happen twice
        const kind = await kindOf(mode, page)
        if (!kind || (await kindOf(mode, page)) !== kind) continue
        broken.push({ seed, mode, page, kind })
        break
      }
      if (!broken.some((page) => page.seed === seed)) right.push(seed)
    }
  }
  await Promise.all(Array.from({ length: AT_ONCE }, work))
  broken.sort((a, b) => a.seed - b.seed)
  const list = (pages) => pages.map(({ seed, mode }) => `${seed} (${mode})`).join(', ')
  const added = broken.filter(({ seed }) => !KNOWN.includes(seed))
  // Only a run in every browser, with nothing left out, can tell that a page is fixed
  const everywhere = ['chromium', 'webkit', 'firefox'].every((mode) => args.modes.includes(mode)) && !skipped
  const fixed = everywhere ? right.filter((seed) => KNOWN.includes(seed)) : []
  console.log(`${compared} pages compared, ${broken.length - added.length} known problems left`)
  if (added.length) console.log(`FAILED: new problems: ${list(added)}`)
  if (fixed.length) console.log(`FAILED: these work now, take them out of KNOWN: ${fixed.sort((a, b) => a - b).join(', ')}`)

  const found = []
  const waiting = args.seeds ? [...broken] : added
  const finish = async () => {
    for (let next; (next = waiting.shift()); ) {
      const { seed, mode, page, kind } = next
      const small = String(args.shrink) === 'true' ? await shrink(mode, page, kind) : page
      const last = await measure(mode, small)
      if (!last) continue
      for (const name of ['is', 'should']) if (last[name]) writeFileSync(path.join(args.out, `random-${seed}-${mode}-${name}.png`), last[name])
      const problem = [last.wrong > WRONG && `${last.wrong.toFixed(1)} % looks wrong`, ...last.changed.map((what) => `changes the page: ${what}`), ...last.errors].filter(Boolean).join('; ')
      found.push({ seed, mode, problem, ...small })
      console.log(`\n${seed} in ${mode}: ${problem}${small.action.name === 'none' ? '' : `, after ${JSON.stringify(small.action)}`}\n  ${small.html}`)
    }
  }
  await Promise.all([finish(), finish(), finish()])
  if (skipped) console.log(`\n${skipped} tries didn't finish in time and don't count. Is the computer busy?`)
  await Promise.all(Object.values(browsers).map((browser) => browser.close()))
  found.sort((a, b) => a.seed - b.seed)
  writeFileSync(path.join(args.out, 'random.json'), JSON.stringify(found, null, 2))
  process.exit(added.length || fixed.length ? 1 : 0)
}

await main()
