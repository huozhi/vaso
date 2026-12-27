// Behavior test: what the API promises, checked on small pages built from dist/ instead of the homepage, so it needs
// `pnpm build` but no server.
//
//   node validation/behavior.mjs [--modes chromium,safari-ua]

import { readFileSync } from 'node:fs'
import path from 'node:path'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { here, loadPlaywright, MODES, parseArgs, table } from './lib.mjs'

const dist = path.join(here, '../dist')
const { Vaso, VasoGroup } = await import(path.join(dist, 'index.js'))
const args = parseArgs()
const h = React.createElement
let failed = false
const rows = []
const check = (mode, name, ok, detail = '') => {
  rows.push({ mode, check: name, result: ok ? 'ok' : 'FAILED', detail: ok ? '' : String(detail).slice(0, 120) })
  failed ||= !ok
}

// What React renders on the server
{
  const count = (html, tag) => html.split(`<${tag} `).length - 1
  const button = renderToStaticMarkup(h(Vaso, { component: 'button' }, 'Share'))
  check('server', 'component="button" renders one button', count(button, 'button') === 1, button)
  const child = renderToStaticMarkup(h(Vaso, { asChild: true, className: 'a', style: { top: 1 } }, h('a', { href: '/x', className: 'b', style: { left: 2 } }, 'Link')))
  check('server', 'asChild merges into the child', count(child, 'a') === 1 && !/<div/.test(child) && /class="a b"/.test(child) && /top:1px/.test(child) && /left:2px/.test(child), child)
  const tone = renderToStaticMarkup(h(VasoGroup, { tone: 'dark' }, 'x'))
  check('server', 'tone sets the text color', /color:#fff/.test(tone), tone)
  const faded = renderToStaticMarkup(h(Vaso, { opacity: 0.5 }, 'x'))
  check('server', 'opacity goes to the glass, not the element', faded.split('opacity:0.5').length === 2 && /<span[^>]*opacity:0\.5/.test(faded), faded)

  // The names from before 1.2
  const layer = (props) => renderToStaticMarkup(h(Vaso, props)).replace(/vaso-\w+/g, '')
  const { warn } = console
  const warnings = []
  console.warn = (message) => warnings.push(message)
  const now = layer({ refraction: 2, frost: 3, specular: 0.9 })
  const quiet = warnings.length === 0
  const before = layer({ depth: 2, blur: 3, specular: 0.9 })
  layer({ depth: 2, blur: 3, specular: 0.9 })
  const both = layer({ variant: 'frosted', blur: 9, frost: 3, specular: 0.9 })
  console.warn = warn
  check('server', 'old names draw the same glass', now === before && /blur\(3px\)/.test(now), before)
  check('server', 'and are pointed out once each', quiet && warnings.length === 2 && /`depth` is now called `refraction`/.test(warnings[0]), warnings.join(' '))
  check('server', 'new names win over old ones and the variant', both === now, both)
}

const box = 'position:absolute;width:160px;height:160px;'
const PAGE = `<!doctype html><style>
  #by-id { position: absolute; left: 720px; top: 10px; width: 170px; height: 100px; background: #000 }
  .by-class { background: #fff }
  #by-id, #by-list { outline: 0 solid red }
  #by-list { outline-color: blue }
  #by-id, i { color: red }
  i { color: blue }
  i:not(#by-list) { opacity: .5 }
  #by-id b { position: absolute; left: 85px; top: 0; width: 85px; height: 100%; background: #808080 }
</style><body style="margin:0"><div style="position:relative;width:900px;height:400px;background:#fff">
  <div id="text" style="${box}left:20px;top:20px;height:40px;font:700 24px/40px Arial;color:#000">Sharp text</div>
  <div id="percent" style="${box}left:200px;top:20px;border-radius:50%"></div>
  <div id="pixels" style="${box}left:380px;top:20px;border-radius:80px"></div>
  <div id="press" style="${box}left:560px;top:20px"><button>Go</button><input></div>
  <div id="elastic" style="${box}left:20px;top:220px;height:50px"></div>
  <div id="fade" style="${box}left:20px;top:300px;height:50px;font:700 40px/50px Arial;color:#000">M</div>
  <div id="fades" style="${box}left:200px;top:300px;height:50px"><div style="width:160px;height:50px"></div></div>
  <div id="border" style="${box}left:380px;top:300px;height:50px;box-sizing:border-box;border-radius:20px;border:solid red;border-width:6px 2px 4px 10px"></div>
  <div id="white" style="${box}left:560px;top:200px;height:50px"></div>
  <div style="position:absolute;left:740px;top:200px;width:160px;height:50px;background:#000"></div>
  <div id="black" style="${box}left:740px;top:200px;height:50px"></div>
  <div id="stiff" style="${box}left:200px;top:220px;height:50px"></div>
  <div id="soft" style="${box}left:380px;top:220px;height:50px"></div>
  <div id="old" style="${box}left:560px;top:300px;height:50px"></div>
  <div id="new" style="${box}left:740px;top:300px;height:50px"></div>
</div>
<div style="position:relative;width:900px;height:120px;background:#fff">
  ${['drawing', 'drawn'].map((id, i) => `<canvas id="${id}" width="180" height="100" style="position:absolute;left:${20 + i * 200}px;top:10px"></canvas><div id="over-${id}" style="${box}left:${30 + i * 200}px;top:35px;height:50px"></div>`).join('')}
  <iframe src="/frame.html" style="position:absolute;left:420px;top:10px;width:180px;height:100px;border:0"></iframe>
  <div id="by-id" class="by-class"><b>&nbsp;</b><i id="by-list"></i></div>
  <div id="over-id" style="${box}left:720px;top:20px;width:160px;height:80px"></div>
  <div id="over-frame" style="${box}left:430px;top:35px;height:50px"></div>
</div></body>`

const playwright = await loadPlaywright()
// Notes which pictures have loaded, and every map a filter is given
const MAPS = `<!doctype html><script>
  const loaded = new Set()
  const { get, set } = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')
  Object.defineProperty(HTMLImageElement.prototype, 'src', { get, set(src) {
    this.addEventListener('load', () => loaded.add(src), { once: true, capture: true })
    set.call(this, src)
  } })
  new MutationObserver((records) => {
    for (const { target, oldValue } of records) {
      const href = target.getAttribute('href')
      if (target.tagName !== 'feImage' || !href || href === oldValue || !window.maps) continue
      maps.shown++
      if (!loaded.has(href)) maps.early++
    }
  }).observe(document, { subtree: true, attributeFilter: ['href'], attributeOldValue: true })
</script><body style="background:#8cf"><div id="glass" style="position:absolute;left:20px;top:20px;width:300px;height:140px;border-radius:40px"></div>`

// Safari and Firefox put a copy of what's behind the glass into the page, which must not take part in it
const FORM = `<!doctype html><form><div style="position:relative;height:300px;background:#8cf">
  <input name="who" value="me"><input name="needed" required value="x"><input type="radio" name="r" value="a" checked><input type="radio" name="r" value="b">
  <details name="d" open><summary>1</summary></details><details name="d"><summary>2</summary></details>
  <div id="glass" style="position:absolute;inset:0"></div></div></form>`

for (const mode of args.modes) {
  const { engine, userAgent } = MODES[mode]
  const browser = await playwright[engine].launch({ headless: !args.headed })
  const page = await browser.newPage({ userAgent, viewport: { width: 900, height: 520 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  let frames = 0
  await page.route('http://vaso.test/**', (route) => {
    const url = route.request().url()
    if (url.endsWith('core.js')) return route.fulfill({ contentType: 'text/javascript', body: readFileSync(path.join(dist, 'core.js'), 'utf8') })
    if (url.endsWith('/maps')) return route.fulfill({ contentType: 'text/html', body: MAPS })
    if (url.endsWith('/form')) return route.fulfill({ contentType: 'text/html', body: FORM })
    if (!url.endsWith('frame.html')) return route.fulfill({ contentType: 'text/html', body: PAGE })
    frames++
    return route.fulfill({ contentType: 'text/html', body: '<body style="background:#000">' })
  })
  await page.goto('http://vaso.test/')
  await page.evaluate(async () => {
    const { createGlass, createGlassGroup } = await import('/core.js')
    const make = (id, options) => (window[`${id}Glass`] = createGlass(document.getElementById(id), options))
    make('text', { refraction: 1, frost: 8, specular: false })
    make('percent', { variant: 'lens' })
    make('pixels', { variant: 'lens' })
    make('press', { variant: 'clear', pressable: true })
    make('elastic', { variant: 'clear', elastic: true })
    make('fade', { tint: '#000', specular: false, opacity: 0.5 })
    window.fadesGlass = createGlassGroup(document.getElementById('fades'), { tint: '#000', specular: false, opacity: 0.5 })
    window.fadesGlass.add(document.querySelector('#fades > div'))
    make('border', { variant: 'clear' })
    // Two black WebGL canvases: one draws every frame, one has drawn once, before the glass was there
    for (const id of ['drawing', 'drawn']) {
      const gl = document.getElementById(id).getContext('webgl')
      gl.clearColor(0, 0, 0, 1)
      const draw = () => {
        gl.clear(gl.COLOR_BUFFER_BIT)
        if (id === 'drawing') requestAnimationFrame(draw)
      }
      draw()
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
    for (const id of ['over-drawing', 'over-drawn', 'over-frame', 'over-id']) make(id, { variant: 'clear', specular: false })
    make('white', { tone: 'dark', specular: false })
    make('black', { tone: 'light', specular: false })
    for (const [id, fluidity] of [['stiff', 0], ['soft', 2]]) make(id, { variant: 'clear', pressable: true, ripple: true, elastic: true, fluidity })
    make('old', { depth: -2, light: 90 })
    make('new', { depth: 1, refraction: -2, light: 90 })
  })
  await page.waitForTimeout(1200)
  const layer = (id, property) => page.evaluate(([id, property]) => document.querySelector(`#${id} > [data-vaso]`).style[property], [id, property])
  // Pixels, decoded by the page itself: the darkest value in a clip, or its middle one
  const pixels = async (clip, pick) => {
    const png = (await page.screenshot({ clip })).toString('base64')
    return page.evaluate(async ([png, pick]) => {
      const image = new Image()
      image.src = `data:image/png;base64,${png}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')
      context.drawImage(image, 0, 0)
      const { data } = context.getImageData(0, 0, image.width, image.height)
      const reds = Array.from({ length: data.length / 4 }, (_, i) => data[i * 4])
      return pick === 'darkest' ? Math.min(...reds) : reds[Math.floor(reds.length / 2)]
    }, [png, pick])
  }

  const ink = await pixels({ x: 24, y: 24, width: 130, height: 32 }, 'darkest')
  check(mode, 'content stays sharp above blurred glass', ink < 20, `darkest pixel ${ink}`)

  const maps = await page.evaluate(() => ['percent', 'pixels'].map((id) => document.querySelector(`#${id} feImage`)?.getAttribute('href')))
  check(mode, 'border-radius: 50% bends like a circle', !!maps[0] && maps[0] === maps[1])

  const drawn = await page.evaluate(() => ['old', 'new'].map((id) => {
    const scales = [...document.querySelectorAll(`#${id} feDisplacementMap`)].map((map) => map.getAttribute('scale'))
    return JSON.stringify([scales, document.querySelector(`#${id} > [data-vaso]`).style.boxShadow])
  }))
  check(mode, 'refraction is depth', drawn[0] === drawn[1] && /-\d/.test(drawn[0]), drawn.join(' '))

  await page.focus('#press input')
  await page.keyboard.down('Space')
  await page.waitForTimeout(150)
  check(mode, 'typing a space in a field presses nothing', !(await layer('press', 'transform')))
  await page.keyboard.up('Space')
  await page.focus('#press button')
  await page.keyboard.down('Space')
  await page.waitForTimeout(250)
  check(mode, 'Space on a button presses the glass', /scale\(1\.0[1-9]/.test(await layer('press', 'transform')), await layer('press', 'transform'))
  await page.keyboard.up('Space')
  await page.waitForTimeout(900)
  check(mode, 'and lets go of it', !(await layer('press', 'transform')), await layer('press', 'transform'))

  // 8 px a frame for 40 frames, to the right: the tail trails on the left
  const widest = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const root = document.getElementById('elastic')
        const { style } = root.querySelector('[data-vaso]')
        let frame = 0
        let widest = { width: 0 }
        const step = () => {
          root.style.transform = `translateX(${++frame * 8}px)`
          if (parseFloat(style.width) > widest.width) widest = { width: parseFloat(style.width), left: parseFloat(style.left) }
          if (frame < 40) requestAnimationFrame(step)
          else resolve(widest)
        }
        step()
      }),
  )
  check(mode, 'elastic glass trails behind its motion', widest.width > 164 && widest.left < -3, JSON.stringify(widest))
  await page.waitForTimeout(1500)
  check(mode, 'and comes to rest at its own size', (await layer('elastic', 'width')) === '160px' && parseFloat(await layer('elastic', 'left')) === 0, await layer('elastic', 'width'))

  // Pressed for 600 ms, then pushed 80 px
  const reactions = await page.evaluate(async () => {
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    const result = {}
    for (const id of ['stiff', 'press', 'soft']) {
      const root = document.getElementById(id)
      const { style } = root.querySelector('[data-vaso]')
      const box = root.getBoundingClientRect()
      root.dispatchEvent(new PointerEvent('pointerdown', { clientX: box.left + 80, clientY: box.top + 25 }))
      await wait(600)
      const swell = Number(/scale\(([\d.]+)/.exec(style.transform)?.[1] ?? 1) - 1
      root.dispatchEvent(new PointerEvent('pointerup'))
      let stretch = 0
      for (let x = 0; x <= 80; x += 8) {
        root.style.transform = `translateX(${x}px)`
        await new Promise(requestAnimationFrame)
        stretch = Math.max(stretch, parseFloat(style.width) - 160)
      }
      result[id] = { swell, stretch }
    }
    return result
  })
  const { stiff, press: normal, soft } = reactions
  check(mode, 'fluidity 0 is rigid', stiff.swell === 0 && stiff.stretch === 0, JSON.stringify(reactions))
  check(mode, 'fluidity 2 swells twice as far, and stretches', Math.abs(soft.swell / normal.swell - 2) < 0.1 && soft.stretch > 4, JSON.stringify(reactions))
  await page.waitForTimeout(600)

  // Black glass over white, alone and in a group
  const shades = []
  for (const opacity of [0.5, 0, 1]) {
    await page.evaluate((opacity) => [fadeGlass, fadesGlass].forEach((glass) => glass.update({ opacity })), opacity)
    await page.waitForTimeout(200)
    for (const x of [100, 270]) shades.push(await pixels({ x, y: 315, width: 20, height: 20 }, 'middle'))
    if (!opacity) shades.push(await pixels({ x: 20, y: 300, width: 40, height: 50 }, 'darkest'))
  }
  const [half, halfGroup, none, noneGroup, content, full, fullGroup] = shades
  check(mode, 'opacity fades the glass', Math.abs(half - 128) < 20 && none === 255 && full < 20, shades.join(' '))
  check(mode, 'and the glass of a group', Math.abs(halfGroup - 128) < 30 && noneGroup === 255 && fullGroup < 40, shades.join(' '))
  check(mode, 'but not the content', content < 20, shades.join(' '))

  // The gaps between the edges of the element and its glass, and the glass's radius
  const inset = () =>
    page.evaluate(() => {
      const root = document.getElementById('border')
      const layer = root.querySelector('[data-vaso]')
      const [glass, element] = [layer, root].map((el) => el.getBoundingClientRect())
      return [glass.top - element.top, element.right - glass.right, element.bottom - glass.bottom, glass.left - element.left, getComputedStyle(layer).borderTopLeftRadius].join(' ')
    })
  check(mode, 'glass stops at the inside of a border', (await inset()) === '6 2 4 10 18px', await inset())
  await page.evaluate(() => (document.getElementById('border').style.borderWidth = '3px'))
  await page.waitForTimeout(400)
  check(mode, 'also when the border changes', (await inset()) === '3 3 3 3 17px', await inset())

  // Content the copy can't read must not leave a white gap in the glass
  const under = []
  for (const x of [100, 300, 500]) under.push(await pixels({ x, y: 450, width: 20, height: 20 }, 'middle'))
  check(mode, 'glass shows WebGL that keeps drawing', under[0] < 30, under.join(' '))
  check(mode, 'WebGL that has stopped', under[1] < 30, under.join(' '))
  check(mode, 'and another document, loaded once', under[2] < 30 && frames === 1, `${under.join(' ')}, loaded ${frames} times`)
  // A copy has no ids, but looks as if it had: the element's own styles, those below it, and an id's weight over a class's
  const byId = []
  for (const x of [740, 850]) byId.push(await pixels({ x, y: 450, width: 12, height: 12 }, 'middle'))
  check(mode, 'styles written for an id reach the glass', byId[0] < 30 && byId[1] > 100 && byId[1] < 160, byId.join(' '))
  const own = await page.evaluate(() => {
    const { color, opacity, outlineColor } = getComputedStyle(document.getElementById('by-list'))
    return [color, opacity, outlineColor].join(' ')
  })
  check(mode, 'and leave the page itself alone', own === 'rgb(0, 0, 255) 1 rgb(0, 0, 255)', own)
  check(mode, 'without a second element of that id', (await page.evaluate(() => document.querySelectorAll('#by-id').length)) === 1)
  await page.evaluate(() => (document.getElementById('over-frame').style.left = '680px'))
  await page.waitForTimeout(400)
  check(mode, 'and refracts again away from it', !(await page.evaluate(() => document.querySelector('#over-frame > [data-vaso] > span > span')?.style.opacity)))

  // WCAG contrast of the tones' text over the backdrop that's worst for them
  const luminance = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  const middle = async (x) => luminance(await pixels({ x, y: 220, width: 20, height: 10 }, 'middle'))
  const dark = 1.05 / ((await middle(630)) + 0.05)
  const light = ((await middle(810)) + 0.05) / 0.05
  check(mode, 'tones keep 4.5:1 over white and black', dark >= 4.5 && light >= 4.5, `dark ${dark.toFixed(2)}, light ${light.toFixed(2)}`)

  const left = await page.evaluate(() => {
    for (const key of Object.keys(window)) if (key.endsWith('Glass')) window[key].destroy()
    return document.querySelectorAll('[data-vaso], [data-vaso-root] > svg').length
  })
  check(mode, 'destroy removes everything', left === 0, `${left} left`)

  // A filter without its map draws no refraction, so a map put in before it has loaded is a flash. It's over too soon for
  // a screenshot, so every map that goes in is checked instead
  await page.goto('http://vaso.test/maps')
  const early = await page.evaluate(async () => {
    const { createGlass, createGlassGroup } = await import('/core.js')
    const glass = document.getElementById('glass')
    const frames = async (count, step) => {
      for (let i = 0; i < count; i++) {
        step(i)
        await new Promise(requestAnimationFrame)
      }
    }
    const results = []
    const watch = async (name, run) => {
      window.maps = { shown: 0, early: 0 }
      await run()
      results.push([name, window.maps])
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    const single = createGlass(glass, { pressable: true, ripple: true })
    await new Promise((resolve) => setTimeout(resolve, 300))
    const press = (type) => glass.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, clientX: 150, clientY: 80, pointerId: 1 }))
    await watch('a press', async () => {
      press('pointerdown')
      await frames(15, () => {})
      press('pointerup')
      await frames(25, () => {})
    })
    await watch('a resize', () => frames(40, (i) => (glass.style.width = `${300 + i}px`)))
    single.destroy()
    glass.innerHTML = '<div style="position:absolute;width:90px;height:90px"></div><div style="position:absolute;width:90px;height:90px"></div>'
    const group = createGlassGroup(glass, { smooth: 40 })
    for (const member of [...glass.children].slice(0, 2)) group.add(member, { radius: 45 })
    await new Promise((resolve) => setTimeout(resolve, 300))
    await watch('merging', () => frames(40, (i) => (glass.children[1].style.left = `${180 - i * 3}px`)))
    return results
  })
  for (const [name, { shown, early: count }] of early) check(mode, `${name} never shows a map that hasn't loaded`, shown > 0 && !count, `${count} of ${shown}`)

  await page.goto('http://vaso.test/form')
  const [form, glazed] = await page.evaluate(async () => {
    const form = document.querySelector('form')
    const [, needed, first] = form.querySelectorAll('input')
    const details = form.querySelector('details')
    const read = () => {
      needed.value = ''
      const invalid = [...form.elements].filter((field) => !field.validity.valid).length
      needed.value = 'x'
      return `${new URLSearchParams(new FormData(form))} ${first.checked} ${details.open} ${form.elements.length} ${invalid}`
    }
    const before = read()
    const { createGlass } = await import('/core.js')
    createGlass(document.getElementById('glass'), { variant: 'clear' })
    await new Promise((resolve) => setTimeout(resolve, 400))
    return [before, read()]
  })
  check(mode, 'a form behind the glass stays as it is', form === glazed, `${form} → ${glazed}`)
  check(mode, 'no page errors', !errors.length, errors[0])
  await browser.close()
}

table(rows)
process.exit(failed ? 1 : 0)
