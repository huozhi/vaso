// Glass over a page has to look like glass over a flat picture of that page: the same pixels are behind it. So every page
// here makes its own right answer. It's photographed without the glass, that picture is put behind a second glass, and
// the two glasses are compared. A page that's built in a new way only has to be added to PAGES.
//
// Chromium refracts what's really there and passes by nature; Safari and Firefox refract a copy, which can go wrong.
//
//   node validation/layouts.mjs [--modes webkit,firefox] [--only "scrolled box,select"]
//
// Needs `pnpm build`, but no server. The pictures land in --out: <mode>-<page>-is.png and -should.png

import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { here, loadPlaywright, MODES, parseArgs, table } from './lib.mjs'

// What's behind the glass, or [that, options]:
//   scroll, inner   how far the window, or the element `.s`, is scrolled before the glass is added
//   later           how far `.s` is scrolled afterwards
//   before, run     runs in the page before the glass is added, or afterwards
//   known           why this one is expected to be wrong in Safari and Firefox
const G = '<div id="glass"></div>'
const F = '<div id="glass" style="position:fixed"></div>'
const fill = 'background:linear-gradient(120deg,#8cf,#fc8 60%,#c4f)'
const T = 'font:700 60px/1.1 Arial;margin:0'
const words = `<p style="${T};color:#fff">Glass <span style="color:#c00">over</span> words and <span style="color:#060">more</span></p>`
const box = (inner, css = '') => `<div style="position:relative;height:400px;overflow:hidden;${fill};${css}">${inner}${G}</div>`
const PAGES = {
  'plain box': box(words.repeat(3)),
  'body, colors': `<div style="height:500px;${fill}">${words.repeat(3)}</div>${G}`,
  'body, absolute': `<div style="position:absolute;inset:0;${fill}">${words.repeat(3)}</div>${G}`,
  'body, margin': `<h1 style="${T};margin:70px 0;color:#c00">Margin</h1><div style="height:400px;${fill}">${words}</div>${G}`,
  'fixed background': [`<div style="position:fixed;inset:0;${fill}"></div><div style="position:relative;height:1600px">${words.repeat(9)}</div>${F}`, { scroll: 130 }],
  'id': `<style>#a{height:400px;${fill}}#a p{color:#c00!important}</style><main style="position:relative"><div id="a">${words.repeat(3)}</div>${G}</main>`,
  'body > child': `<style>body>.a{height:420px;color:#c00;${fill}}body>.a b{${T};display:block}</style><div class="a"><b>One two three</b><b>One two three</b><b>One two three</b></div>${G}`,
  'body::before': `<style>body::before{content:"";position:absolute;inset:0 0 100px 0;${fill}}</style><div style="position:relative">${words.repeat(3)}</div>${G}`,
  'body::before, fixed': [`<style>body::before{content:"";position:fixed;inset:-40px;transform:rotate(4deg);z-index:-1;${fill}}</style><div style="position:relative;height:1600px">${words.repeat(9)}</div>${F}`, { scroll: 130 }],
  'body::after, words': `<style>body::after{content:"After words";position:absolute;left:60px;top:120px;padding:10px;${T};color:#c00;background:#fd6}</style><div style="height:400px;${fill}">${words}</div>${G}`,
  'glass in a scroller': [`<div class="s" style="position:relative;height:500px;overflow:auto;${fill}"><div id="glass" style="position:sticky;top:60px;left:100px"></div>${words.repeat(20)}</div>`, { later: 300 }],
  'glass over a far scroll': [`<div style="position:relative;height:400px"><div class="s" style="height:400px;overflow:auto;${fill}">${Array.from({ length: 40 }, (_, i) => `<p style="${T};color:#fff">Line ${i} of many</p>`).join('')}</div>${G}</div>`, { later: 1500 }],
  'scroller in a scroller': [`<div style="position:relative;height:400px;overflow:auto"><div class="s" style="height:350px;overflow:auto;${fill}">${words.repeat(9)}</div><p style="${T}">After</p><p style="${T}">After</p>${G}</div>`, { later: 90 }],
  'dark by body class': [`<style>.dark .t{background:#012;color:#fd6}body.dark>section>.u{color:#c00}</style><section style="position:relative"><div class="t" style="${T};height:200px">Dark by class Dark by class</div><div class="u" style="${T};height:200px;background:#8cf">Dark by class Dark by class</div>${G}</section>`, { run: () => { document.body.className = 'dark' } }],
  'gaps between': `<style>.g>:not(:last-child){margin-bottom:30px}.g>p+p{border-top:8px solid #036}</style><section class="g" style="position:relative;height:400px;${fill}">${words.repeat(3)}${G}</section>`,
  'has': `<style>section:has(>p) p{color:#036!important;background:#fd6}</style><section style="position:relative;height:400px;${fill}">${words.repeat(3)}${G}</section>`,
  'layers and media': `<style>@layer a,b;@layer b{main>section>p{color:#060!important}}@layer a{main>section>p{background:#036;color:#c00}}@media (max-width:10px){main>section>p{display:none}}</style><main><section style="position:relative;height:400px;${fill}">${words.repeat(3)}${G}</section></main>`,
  'zoomed page': `<div style="zoom:1.25;position:relative;height:320px;${fill}">${words.repeat(3)}</div>${G}`,
  'body, nested css': `<style>body{&>.a{height:420px;${fill}}}</style><div class="a">${words.repeat(3)}</div>${G}`,
  'main > section > p': `<style>main>section>p{color:#060!important;background:#fd6}</style><main><section style="position:relative;height:400px;${fill}">${words.repeat(3)}${G}</section></main>`,
  'nth-child': `<style>.n p:nth-child(even){background:#036}.n p:last-child{background:#630}</style><div class="n" style="position:relative;height:400px;${fill}">${G}${words.repeat(4)}</div>`,
  'nth-child source': `<style>.n>div:nth-child(2){background:#036}</style><div class="n"><div>x</div><div style="position:relative;height:400px">${words.repeat(3)}${G}</div></div>`,
  'adjacent sibling': `<style>#glass+p,.k~p{color:#036!important;background:#fd6}</style><div style="position:relative;height:400px;${fill}">${G}${words.repeat(3)}</div>`,
  'scrolled box': [`<div style="position:relative;height:400px"><div class="s" style="height:400px;overflow:auto;${fill}">${words.repeat(20)}</div>${G}</div>`, { inner: 333 }],
  'scrolled later': [`<div style="position:relative;height:400px"><div class="s" style="height:400px;overflow:auto;${fill}">${words.repeat(20)}</div>${G}</div>`, { later: 222 }],
  'carousel': [`<div style="position:relative;height:400px"><div class="s" style="height:400px;overflow:hidden;${fill}">${words.repeat(20)}</div>${G}</div>`, { later: 222 }],
  'glass in flow': `<section style="background:#eee;padding:20px"><p style="${T}">Above it</p><div id="glass" style="position:relative;left:0;top:0"></div><p style="${T};background:#8cf">Below it</p><p style="${T}">Below it</p></section>`,
  'glass in a line': `<section style="background:#cde;padding:70px 20px;font:40px/1.2 Arial">Some text <button id="glass" style="position:relative;left:0;top:0;width:auto;height:auto;font:30px Arial;padding:20px 50px;border:0;background:none">Go</button> goes on<p style="${T};background:#fd6">Below it</p></section>`,
  'typed text': [box(`<input value="old" style="${T};width:700px"><br><textarea style="${T};width:700px;height:200px">old</textarea>`), { run: () => { document.querySelector('input').value = 'typed text here'; document.querySelector('textarea').value = 'typed text here\ntyped text here' } }],
  'select': [box(`<br><br><select style="${T};width:700px"><option>First one<option>Second choice</select>`), { run: () => { document.querySelector('select').selectedIndex = 1 } }],
  'checks': [box(`<style>input{appearance:none;width:200px;height:200px;background:#fff}input:checked{background:#c00}</style><input type="checkbox"><input type="radio" name="r" checked><input type="radio" name="r"><input type="checkbox">`), { run: () => { document.querySelectorAll('input')[0].click(); document.querySelectorAll('input')[2].click() } }],
  'details': box(`<details open name="d" style="${T}"><summary>Open</summary>${words.repeat(2)}</details><details name="d"><summary>Closed</summary>${words}</details>`),
  'table': box(`<table style="${T};width:100%;border-collapse:collapse">${'<tr><td style="border:4px solid #036">One<td style="background:#fd6">Two<td>Three'.repeat(5)}</table>`),
  'columns': box(`<div style="columns:3;font:22px Arial">${'Some words that fill the columns of this page. '.repeat(24)}</div>`),
  'sticky header': [`<div style="${fill}"><header style="position:sticky;top:0;background:#036;color:#fff;${T};padding:20px">Sticky head</header>${words.repeat(20)}</div>${F}`, { scroll: 260 }],
  'svg with ids': box(`<svg width="800" height="400"><defs><linearGradient id="g1"><stop stop-color="#c00"/><stop offset="1" stop-color="#06c"/></linearGradient><circle id="c1" r="60"/></defs><rect width="800" height="200" fill="url(#g1)"/><use href="#c1" x="260" y="200" fill="#fd6"/></svg>`),
  'text gradient': box(`<h1 style="font:900 130px/1 Arial;margin:60px 0 0;background:linear-gradient(90deg,#c00,#06c);background-clip:text;-webkit-background-clip:text;color:transparent">Gradient</h1>`),
  'blend and opacity': box(`<div style="mix-blend-mode:multiply;background:#fd6;height:150px"></div><div style="opacity:.5;background:#036;height:150px">${words}</div>`),
  'transformed content': box(`<div style="transform:rotate(-8deg) scale(1.2);background:#036">${words.repeat(2)}</div>`),
  'transformed page': `<div style="transform:scale(.8);transform-origin:0 0;position:relative;height:500px;${fill}">${words.repeat(4)}</div>${G}`,
  'all scaled': box(words.repeat(3), 'transform:scale(.8);transform-origin:0 0'),
  'css variables': `<style>:root{--a:#c00}section{--a:#060}.v{color:var(--a)}</style><section style="position:relative;height:400px;${fill}"><p class="v" style="${T}">Variable color here</p><p class="v" style="${T}">Variable color here</p><p class="v" style="${T}">Variable color here</p>${G}</section>`,
  'container query': `<style>.c{container-type:inline-size}@container (min-width:700px){.q{color:#c00;font-size:8cqw!important}}</style><section class="c" style="position:relative;height:400px;${fill}"><p class="q" style="${T}">Container here</p><p class="q" style="${T}">Container here</p>${G}</section>`,
  'container around': `<style>.c{container-type:inline-size}@container (min-width:700px){.q{color:#c00;font-size:8cqw!important}}</style><div class="c"><section style="position:relative;height:400px;${fill}"><p class="q" style="${T}">Container here</p><p class="q" style="${T}">Container here</p>${G}</section></div>`,
  'counters': box(`<style>.l p{counter-increment:n}.l p::before{content:counter(n) ". "}</style><div class="l">${words.repeat(3)}</div>`),
  'viewport units': `<div style="height:80vh;font:700 9vw/1.1 Arial;color:#fff;${fill}">Viewport units here and more of it</div>${G}`,
  'right to left': `<div dir="rtl" style="position:relative;height:400px;${fill}">${words.repeat(3)}${G}</div>`,
  'dark by class': [`<style>.dark .t{background:#012;color:#fd6}</style><section style="position:relative"><div class="t" style="${T};height:400px">Dark by class Dark by class Dark by class</div>${G}</section>`, { run: () => { document.documentElement.className = 'dark' } }],
  'shadow dom': [box('<div class="host" style="height:300px"></div>'), { known: 'a copy has no shadow roots', before: () => { document.querySelector('.host').attachShadow({ mode: 'open' }).innerHTML = '<p style="font:700 60px Arial;color:#c00;background:#fd6">Shadow content here and here</p>' } }],
}

const HEAD = '<!doctype html><meta charset="utf-8"><style>body{margin:0}#glass{position:absolute;left:100px;top:100px;width:340px;height:150px;border-radius:50px;z-index:5}</style>'
const VIEW = { width: 800, height: 500 }
// Share of the glass that may differ, in %. Chromium posing as Safari draws the rim differently over long content
const toleranceOf = (mode) => (MODES[mode].userAgent ? 5 : 1)
const SETTLE = 450

const args = parseArgs({ only: '' })
const only = args.only && args.only.split(',')
const names = Object.keys(PAGES).filter((name) => !only || only.includes(name))
const core = readFileSync(path.join(here, '../dist/core.js'), 'utf8')
const playwright = await loadPlaywright()

const addGlass = async (page) => {
  await page.evaluate(async () => {
    const { createGlass } = await import('/core.js')
    createGlass(document.getElementById('glass'), { variant: 'clear' })
  })
  await page.waitForTimeout(SETTLE)
}
const scrollInner = (page, top) => page.evaluate((top) => void (document.querySelector('.s').scrollTop = top), top)

/** Share of the glass where no pixel nearby has the right color, in %. Runs in the page */
async function difference({ is, should, glass }) {
  const read = async (png) => {
    const image = new Image()
    image.src = `data:image/png;base64,${png}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = glass.width
    canvas.height = glass.height
    const context = canvas.getContext('2d')
    context.drawImage(image, -glass.left, -glass.top)
    return context.getImageData(0, 0, canvas.width, canvas.height)
  }
  const [a, b] = [await read(is), await read(should)]
  const { width, height } = a
  const apart = (i, j) => Math.max(...[0, 1, 2].map((channel) => Math.abs(a.data[i * 4 + channel] - b.data[j * 4 + channel])))
  let wrong = 0
  let all = 0
  for (let y = 4; y < height - 4; y++) {
    for (let x = 4; x < width - 4; x++) {
      // The label of a glass with content isn't in the picture
      if (glass.label && Math.abs(x - width / 2) < 40) continue
      all++
      let best = 255
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) best = Math.min(best, apart(y * width + x, (y + dy) * width + x + dx))
      if (best > 40) wrong++
    }
  }
  return (wrong / all) * 100
}

async function check(browser, mode, name) {
  const [, options = {}] = [PAGES[name]].flat()
  const page = await browser.newPage({ viewport: VIEW, userAgent: MODES[mode].userAgent })
  page.setDefaultTimeout(8000)
  await page.route('http://vaso.test/**', (route) => {
    const { pathname } = new URL(route.request().url())
    if (pathname === '/core.js') return route.fulfill({ contentType: 'text/javascript', body: core })
    return route.fulfill({ contentType: 'text/html', body: HEAD + (pathname === '/page' ? [PAGES[name]].flat()[0] : '') })
  })
  await page.goto('http://vaso.test/page')
  if (options.before) await page.evaluate(options.before)
  if (options.scroll) await page.evaluate((top) => scrollTo(0, top), options.scroll)
  if (options.inner) await scrollInner(page, options.inner)
  await addGlass(page)
  if (options.run) await page.evaluate(options.run)
  if (options.later) await scrollInner(page, options.later)
  if (options.run || options.later) await page.waitForTimeout(SETTLE)
  const is = await page.screenshot()

  // The same view without the glass, which still takes up its room
  const glass = await page.evaluate(() => {
    const element = document.getElementById('glass')
    const { left, top, width, height } = element.getBoundingClientRect()
    element.style.setProperty('opacity', '0', 'important')
    return { left, top, width, height, scale: width / element.offsetWidth, label: !!element.textContent && element.tagName === 'BUTTON' }
  })
  await page.waitForTimeout(100)
  const flat = await page.screenshot()

  await page.goto('http://vaso.test/flat')
  await page.evaluate(
    async ({ png, glass: { left, top, width, height, scale }, view }) => {
      document.body.innerHTML = `<div style="position:relative;overflow:hidden;width:${view.width}px;height:${view.height}px"><img style="position:absolute;left:0;top:0"><div id="glass"></div></div>`
      const image = document.querySelector('img')
      image.src = `data:image/png;base64,${png}`
      await image.decode()
      const px = { left, top, width: width / scale, height: height / scale }
      for (const [side, value] of Object.entries(px)) document.getElementById('glass').style[side] = `${value}px`
      if (scale !== 1) Object.assign(document.getElementById('glass').style, { transform: `scale(${scale})`, transformOrigin: '0 0' })
    },
    { png: flat.toString('base64'), glass, view: VIEW },
  )
  await addGlass(page)
  const should = await page.screenshot()
  const off = await page.evaluate(difference, { is: is.toString('base64'), should: should.toString('base64'), glass })
  await page.close()

  const file = path.join(args.out, `${mode}-${name.replace(/\W+/g, '-')}`)
  writeFileSync(`${file}-is.png`, is)
  writeFileSync(`${file}-should.png`, should)
  const wrong = off > toleranceOf(mode)
  return { mode, page: name, 'wrong %': off.toFixed(1), result: !wrong ? 'ok' : options.known && mode !== 'chromium' ? `known: ${options.known}` : 'FAILED' }
}

const rows = []
for (const mode of args.modes) {
  const browser = await playwright[MODES[mode].engine].launch({ headless: !args.headed })
  const waiting = [...names]
  const results = {}
  const work = async () => {
    for (let name; (name = waiting.shift()); ) {
      results[name] = await check(browser, mode, name).catch((error) => ({ mode, page: name, 'wrong %': '', result: `FAILED ${error.message.split('\n')[0]}` }))
    }
  }
  await Promise.all([work(), work(), work(), work()])
  await browser.close()
  rows.push(...names.map((name) => results[name]))
}
table(rows)
process.exit(rows.some(({ result }) => result.startsWith('FAILED')) ? 1 : 0)
