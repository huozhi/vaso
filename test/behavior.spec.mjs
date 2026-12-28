// What the API promises, each on a small page of its own

import { expect, test } from '@playwright/test'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Vaso } from '../dist/index.js'
import { brightness, glaze, open, styleOf } from './helpers.mjs'

const BOX = 'position:absolute;left:20px;top:20px;width:160px;height:160px;'
const on = (background, inner) => `<!doctype html><body style="margin:0"><div style="position:relative;width:900px;height:400px;background:${background}">${inner}</div>`
const errors = []

test.beforeEach(({ page }) => {
  errors.length = 0
  page.on('pageerror', (error) => errors.push(error.message))
})
test.afterEach(() => expect(errors, 'errors on the page').toEqual([]))

test('content stays sharp above blurred glass', async ({ page }) => {
  await open(page, on('#fff', `<div id="glass" style="${BOX}height:40px;font:700 24px/40px Arial;color:#000">Sharp text</div>`))
  await glaze(page, { glass: { refraction: 1, frost: 8, specular: false } })
  expect(await brightness(page, { x: 24, y: 24, width: 130, height: 32 }, 'darkest')).toBeLessThan(20)
})

// The pages in layouts.spec.mjs compare glass with glass, which says nothing when both are broken in the same way
test('all of the glass bends what is behind it', async ({ page }) => {
  await open(page, on('#fff', `<div style="position:absolute;inset:0;background:repeating-linear-gradient(60deg,#000 0 8px,#fff 8px 16px)"></div><div id="glass" style="${BOX}width:320px"></div>`))
  const left = { x: 24, y: 95, width: 40, height: 10 }
  const right = { x: 296, y: 95, width: 40, height: 10 }
  const before = [await page.screenshot({ clip: left }), await page.screenshot({ clip: right })]
  await glaze(page, { glass: { variant: 'lens' } })
  expect(before[0].equals(await page.screenshot({ clip: left })), 'the left edge stays straight').toBe(false)
  expect(before[1].equals(await page.screenshot({ clip: right })), 'the right edge stays straight').toBe(false)
})

test('a page with several glasses is still drawn after scrolling', async ({ page }) => {
  const ids = Array.from({ length: 6 }, (_, i) => `glass${i}`)
  const card = (id) => `<div style="position:relative;overflow:hidden;height:300px;margin-bottom:40px;border-radius:20px;background:#246"><div id="${id}" style="${BOX}left:300px"></div></div>`
  await open(page, `<!doctype html><body style="margin:0;background:#fff">${ids.map(card).join('')}`)
  await glaze(page, Object.fromEntries(ids.map((id) => [id, { refraction: 1.5 }])))
  await page.mouse.move(100, 200)
  for (let i = 0; i < 20; i++) {
    await page.mouse.wheel(0, 120)
    await page.waitForTimeout(30)
  }
  await page.waitForTimeout(300)
  const { bottom } = await page.locator('#glass5').evaluate((glass) => glass.parentElement.getBoundingClientRect())
  expect(await brightness(page, { x: 40, y: bottom - 100, width: 20, height: 20 }), 'the last card is blank').toBeLessThan(60)
})

test('border-radius: 50% bends like a circle', async ({ page }) => {
  await open(page, on('#fff', `<div id="percent" style="${BOX}border-radius:50%"></div><div id="pixels" style="${BOX}left:200px;border-radius:80px"></div>`))
  await glaze(page, { percent: { variant: 'lens' }, pixels: { variant: 'lens' } })
  const [percent, pixels] = await page.evaluate(() => ['percent', 'pixels'].map((id) => document.querySelector(`#${id} feImage`)?.getAttribute('href')))
  expect(percent).toBeTruthy()
  expect(percent === pixels).toBe(true)
})

test('the names from before 1.2 draw the same glass', async ({ page }) => {
  await open(page, on('#fff', `<div id="before" style="${BOX}"></div><div id="now" style="${BOX}left:200px"></div>`))
  await glaze(page, { before: { depth: -2, light: 90 }, now: { depth: 1, refraction: -2, light: 90 } })
  const [before, now] = await page.evaluate(() =>
    ['before', 'now'].map((id) => ({
      scales: [...document.querySelectorAll(`#${id} feDisplacementMap`)].map((map) => map.getAttribute('scale')),
      shadow: document.querySelector(`#${id} > [data-vaso]`).style.boxShadow,
    })),
  )
  expect(before).toEqual(now)
  expect(before.scales.join()).toMatch(/-\d/)
})

test('Space presses a button, but not when typed in a field', async ({ page }) => {
  await open(page, on('#fff', `<div id="glass" style="${BOX}"><button>Go</button><input></div>`))
  await glaze(page, { glass: { variant: 'clear', pressable: true } })
  await page.focus('input')
  await page.keyboard.down('Space')
  await page.waitForTimeout(150)
  expect(await styleOf(page, 'glass', 'transform')).toBe('')
  await page.keyboard.up('Space')
  await page.focus('button')
  await page.keyboard.down('Space')
  await expect.poll(() => styleOf(page, 'glass', 'transform')).toMatch(/scale\(1\.0[1-9]/)
  await page.keyboard.up('Space')
  await expect.poll(() => styleOf(page, 'glass', 'transform')).toBe('')
})

test('elastic glass trails behind its motion, and comes to rest at its own size', async ({ page }) => {
  await open(page, on('#fff', `<div id="glass" style="${BOX}height:50px"></div>`))
  await glaze(page, { glass: { variant: 'clear', elastic: true } })
  // 8 px a frame to the right: the tail trails on the left
  const widest = await page.evaluate(async () => {
    const root = document.getElementById('glass')
    const { style } = root.querySelector('[data-vaso]')
    let widest = { width: 0 }
    for (let frame = 1; frame <= 40; frame++) {
      root.style.transform = `translateX(${frame * 8}px)`
      if (parseFloat(style.width) > widest.width) widest = { width: parseFloat(style.width), left: parseFloat(style.left) }
      await new Promise(requestAnimationFrame)
    }
    return widest
  })
  expect(widest.width).toBeGreaterThan(164)
  expect(widest.left).toBeLessThan(-3)
  await expect.poll(() => styleOf(page, 'glass', 'width')).toBe('160px')
  await expect.poll(async () => parseFloat(await styleOf(page, 'glass', 'left'))).toBe(0)
})

test('fluidity 0 is rigid, and 2 swells twice as far and stretches', async ({ page }) => {
  const ids = ['stiff', 'normal', 'soft']
  await open(page, on('#fff', ids.map((id, i) => `<div id="${id}" style="${BOX}top:${20 + i * 100}px;height:50px"></div>`).join('')))
  const options = { variant: 'clear', pressable: true, ripple: true, elastic: true }
  await glaze(page, { stiff: { ...options, fluidity: 0 }, normal: options, soft: { ...options, fluidity: 2 } })
  // Pressed for 600 ms, then pushed 80 px
  const { stiff, normal, soft } = await page.evaluate(async (ids) => {
    const result = {}
    for (const id of ids) {
      const root = document.getElementById(id)
      const { style } = root.querySelector('[data-vaso]')
      const box = root.getBoundingClientRect()
      root.dispatchEvent(new PointerEvent('pointerdown', { clientX: box.left + 80, clientY: box.top + 25 }))
      await new Promise((resolve) => setTimeout(resolve, 600))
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
  }, ids)
  expect(stiff).toEqual({ swell: 0, stretch: 0 })
  expect(Math.abs(soft.swell / normal.swell - 2)).toBeLessThan(0.3)
  expect(soft.stretch).toBeGreaterThan(4)
})

// Black glass over white, alone or in a group
const BLACK = { tint: '#000', specular: false, opacity: 0.5 }
const glazeGroup = (page, options = BLACK) =>
  page.evaluate(async (options) => {
    const { createGlassGroup } = await import('/core.js')
    window.glasses ??= {}
    window.glasses.group = createGlassGroup(document.getElementById('group'), options)
    window.glasses.group.add(document.querySelector('#group > div'))
  }, options)
const GROUP = `<div id="group" style="${BOX}left:200px;height:50px"><div style="width:160px;height:50px"></div></div>`
const middleOf = { glass: { x: 100, y: 35, width: 20, height: 20 }, group: { x: 270, y: 35, width: 20, height: 20 } }
const expectShade = (page, id, shade) =>
  expect.poll(async () => Math.abs((await brightness(page, middleOf[id])) - shade), `${id}, away from ${shade}`).toBeLessThan(40)

for (const id of ['glass', 'group']) {
  test(`opacity fades the ${id}, but not the content`, async ({ page }) => {
    const words = '<div style="position:absolute;left:0;top:0;font:700 40px/50px Arial;color:#000">M</div>'
    await open(page, on('#fff', id === 'group' ? GROUP.replace(/<\/div>$/, `${words}</div>`) : `<div id="glass" style="${BOX}height:50px">${words}</div>`))
    if (id === 'group') await glazeGroup(page)
    else await glaze(page, { glass: BLACK })
    for (const [opacity, shade] of [[0.5, 128], [1, 0], [0, 255]]) {
      await page.evaluate(([id, opacity]) => window.glasses[id].update({ opacity }), [id, opacity])
      await expectShade(page, id, shade)
    }
    expect(await brightness(page, { x: id === 'group' ? 200 : 20, y: 20, width: 40, height: 50 }, 'darkest'), 'the content').toBeLessThan(20)
  })
}

// How different the group looks with other members or another size, in % of a part of the screen. Each member is
// [x, y, size]
async function groupDifference(page, first, second, clip, options, sizes = ['100%', '100%']) {
  await open(page, `<style>body{margin:0;background:repeating-linear-gradient(90deg,#036 0 12px,#8cf 12px 24px)}</style><div id="group" style="position:absolute;inset:0"></div>`)
  const pictures = []
  for (const [i, members] of [first, second].entries()) {
    await page.evaluate(async ([members, options, size]) => {
      const { createGlassGroup } = await import('/core.js')
      const element = document.getElementById('group')
      window.glasses ??= {}
      window.glasses.group?.destroy()
      element.replaceChildren()
      element.style.width = element.style.height = size
      const group = (window.glasses.group = createGlassGroup(element, options))
      for (const [x, y, size] of members) {
        const member = document.createElement('div')
        member.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${size}px;height:${size}px;border-radius:50%`
        element.append(member)
        group.add(member)
      }
    }, [members, options, sizes[i]])
    // A slow computer takes a while to load the map of a large group
    await page.waitForFunction(() => document.querySelector('#group feImage')?.getAttribute('href'))
    await page.waitForTimeout(450)
    pictures.push((await page.screenshot()).toString('base64'))
  }
  return page.evaluate(async ([pictures, { x, y, width, height }]) => {
    const [a, b] = await Promise.all(pictures.map(async (png) => {
      const image = new Image()
      image.src = `data:image/png;base64,${png}`
      await image.decode()
      const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height })
      const context = canvas.getContext('2d')
      context.drawImage(image, 0, 0)
      return context.getImageData(x, y, width, height).data
    }))
    let wrong = 0
    for (let i = 0; i < a.length; i += 4) if (Math.max(...[0, 1, 2].map((c) => Math.abs(a[i + c] - b[i + c]))) > 24) wrong++
    return (wrong / (width * height)) * 100
  }, [pictures, clip])
}

test.describe('concave glass', () => {
  test.use({ deviceScaleFactor: 2 })

  // Its rim shows what's around the glass, which a browser doesn't always give it
  test('has no dark lines at the rim', async ({ page }) => {
    const options = { refraction: -1, dispersion: 1, frost: 0, specular: false }
    await open(page, on('#fff', `<div id="glass" style="${BOX}border-radius:50%"></div><div id="group" style="${BOX}left:200px"><div style="width:160px;height:160px;border-radius:30px"></div></div>`))
    await glaze(page, { glass: options })
    await glazeGroup(page, options)
    expect(await brightness(page, { x: 85, y: 23, width: 30, height: 154 }, 'darkest'), 'glass').toBeGreaterThan(240)
    expect(await brightness(page, { x: 240, y: 23, width: 80, height: 154 }, 'darkest'), 'group').toBeGreaterThan(240)
  })
})

test('a small member leaves a big one as thick as it is', async ({ page }) => {
  const big = [60, 60, 200]
  expect(await groupDifference(page, [big], [big, [500, 60, 36]], { x: 40, y: 40, width: 240, height: 240 }), '% that changes').toBeLessThan(1)
})

// The map of a large group is coarser, which bends the light a little differently, but the outline stays
test('a large group is as sharp as a small one', async ({ page }) => {
  await page.setViewportSize({ width: 1900, height: 1000 })
  const member = [[100, 100, 200]]
  expect(await groupDifference(page, member, member, { x: 90, y: 90, width: 220, height: 220 }, { dispersion: 0 }, ['400px', '100%']), '% that changes').toBeLessThan(2)
})

test('members on top of each other are as big as one', async ({ page }) => {
  const one = [100, 100, 160]
  expect(await groupDifference(page, [one], [one, one, one, one], { x: 40, y: 40, width: 280, height: 280 }, { smooth: 80 }), '% that changes').toBeLessThan(1)
})

test('clicks and typing reach the page behind glass that lets them through', async ({ page }) => {
  await open(page, on('#fff', `<input id="field" style="${BOX}height:50px;box-sizing:border-box;pointer-events:auto"><div style="pointer-events:none"><div id="glass" style="${BOX}height:50px"></div></div>`))
  await glaze(page, { glass: {} })
  await page.mouse.click(100, 45)
  await page.keyboard.type('hello')
  expect(await page.evaluate(() => document.getElementById('field').value)).toBe('hello')
})

test('a group is drawn next to other glass', async ({ page }) => {
  await open(page, on('#fff', `<div id="glass" style="${BOX}height:50px"></div>${GROUP}`))
  await glaze(page, { glass: BLACK })
  await glazeGroup(page)
  await expectShade(page, 'glass', 128)
  await expectShade(page, 'group', 128)
})

test('glass stops at the inside of a border', async ({ page }) => {
  await open(page, on('#fff', `<div id="glass" style="${BOX}height:50px;box-sizing:border-box;border-radius:20px;border:solid red;border-width:6px 2px 4px 10px"></div>`))
  await glaze(page, { glass: { variant: 'clear' } })
  // The gaps between the edges of the element and its glass, and the glass's radius
  const inset = () =>
    page.evaluate(() => {
      const root = document.getElementById('glass')
      const layer = root.querySelector('[data-vaso]')
      const [glass, element] = [layer, root].map((el) => el.getBoundingClientRect())
      return [glass.top - element.top, element.right - glass.right, element.bottom - glass.bottom, glass.left - element.left, getComputedStyle(layer).borderTopLeftRadius].join(' ')
    })
  expect(await inset()).toBe('6 2 4 10 18px')
  await page.evaluate(() => (document.getElementById('glass').style.borderWidth = '3px'))
  await expect.poll(inset).toBe('3 3 3 3 17px')
})

// Content the copy can't read must not leave a white gap in the glass
for (const [name, again] of [['that keeps drawing', true], ['that has stopped', false]]) {
  test(`glass shows WebGL ${name}`, async ({ page }) => {
    await open(page, on('#fff', `<canvas width="180" height="100" style="position:absolute;left:10px;top:10px"></canvas><div id="glass" style="${BOX}top:35px;height:50px"></div>`))
    await page.evaluate(async (again) => {
      const gl = document.querySelector('canvas').getContext('webgl')
      gl.clearColor(0, 0, 0, 1)
      const draw = () => {
        gl.clear(gl.COLOR_BUFFER_BIT)
        if (again) requestAnimationFrame(draw)
      }
      draw()
      await new Promise((resolve) => setTimeout(resolve, 100))
    }, again)
    await glaze(page, { glass: { variant: 'clear', specular: false } })
    await expect.poll(() => brightness(page, { x: 90, y: 50, width: 20, height: 20 })).toBeLessThan(30)
  })
}

test('glass shows another document, loaded once, and refracts again away from it', async ({ page }) => {
  let loaded = 0
  const frame = () => {
    loaded++
    return '<body style="background:#000">'
  }
  await open(page, on('#fff', `<iframe src="/frame" style="position:absolute;left:10px;top:10px;width:180px;height:100px;border:0"></iframe><div id="glass" style="${BOX}top:35px;height:50px"></div>`), { '/frame': frame })
  await glaze(page, { glass: { variant: 'clear', specular: false } })
  await expect.poll(() => brightness(page, { x: 90, y: 50, width: 20, height: 20 })).toBeLessThan(30)
  expect(loaded).toBe(1)
  await page.evaluate(() => (document.getElementById('glass').style.left = '400px'))
  await expect.poll(() => page.evaluate(() => document.querySelector('#glass > [data-vaso] > span > span')?.style.opacity ?? '')).toBe('')
})

test('styles written for an id reach the glass, and leave the page alone', async ({ page }) => {
  const css = `
    #by-id { position: absolute; left: 10px; top: 10px; width: 170px; height: 100px; background: #000 }
    .by-class { background: #fff }
    #by-id, #by-list { outline: 0 solid red }
    #by-list { outline-color: blue }
    #by-id, i { color: red }
    i { color: blue }
    i:not(#by-list) { opacity: .5 }
    #by-id b { position: absolute; left: 85px; top: 0; width: 85px; height: 100%; background: #808080 }`
  await open(page, on('#fff', `<style>${css}</style><div id="by-id" class="by-class"><b>&nbsp;</b><i id="by-list"></i></div><div id="glass" style="${BOX}left:10px;height:80px"></div>`))
  await glaze(page, { glass: { variant: 'clear', specular: false } })
  // The element's own styles, with an id's weight over a class's, and those below it
  expect(await brightness(page, { x: 30, y: 50, width: 12, height: 12 })).toBeLessThan(30)
  expect(Math.abs((await brightness(page, { x: 140, y: 50, width: 12, height: 12 })) - 128)).toBeLessThan(30)
  const own = await page.evaluate(() => {
    const { color, opacity, outlineColor } = getComputedStyle(document.getElementById('by-list'))
    return [color, opacity, outlineColor, document.querySelectorAll('#by-id').length]
  })
  expect(own).toEqual(['rgb(0, 0, 255)', '1', 'rgb(0, 0, 255)', 1])
})

for (const [tone, background, text] of [['dark', '#fff', 1], ['light', '#000', 0]]) {
  // WCAG contrast of the tone's text over the backdrop that's worst for it
  test(`the ${tone} tone keeps 4.5:1 over ${background}`, async ({ page }) => {
    await open(page, on(background, `<div id="glass" style="${BOX}height:50px"></div>`))
    await glaze(page, { glass: { tone, specular: false } })
    const shade = (await brightness(page, { x: 90, y: 40, width: 20, height: 10 })) / 255
    const luminance = shade <= 0.04045 ? shade / 12.92 : ((shade + 0.055) / 1.055) ** 2.4
    const [low, high] = [luminance, text].sort((a, b) => a - b)
    expect((high + 0.05) / (low + 0.05)).toBeGreaterThanOrEqual(4.5)
  })
}

test('destroy removes everything', async ({ page }) => {
  await open(page, on('#8cf', `<div id="one" style="${BOX}"></div><div id="two" style="${BOX}left:200px"></div>`))
  await glaze(page, { one: { variant: 'lens' }, two: { variant: 'clear', elastic: true, pressable: true } })
  const left = () => page.evaluate(() => document.querySelectorAll('[data-vaso], [data-vaso-root] > svg').length)
  expect(await left()).toBeGreaterThan(0)
  await page.evaluate(() => Object.values(window.glasses).forEach((glass) => glass.destroy()))
  expect(await left()).toBe(0)
})

// Safari and Firefox put a copy of what's behind the glass into the page, which must not take part in it
test('a form behind the glass stays as it is', async ({ page }) => {
  await open(
    page,
    `<!doctype html><form><div style="position:relative;height:300px;background:#8cf">
      <input name="who" value="me"><input name="needed" required value="x"><input type="radio" name="r" value="a" checked><input type="radio" name="r" value="b">
      <details name="d" open><summary>1</summary></details><details name="d"><summary>2</summary></details>
      <div id="glass" style="position:absolute;inset:0"></div></div></form>`,
  )
  const read = () =>
    page.evaluate(() => {
      const form = document.querySelector('form')
      const [, needed, radio] = form.querySelectorAll('input')
      needed.value = ''
      const invalid = [...form.elements].filter((field) => !field.validity.valid).length
      needed.value = 'x'
      return { data: `${new URLSearchParams(new FormData(form))}`, checked: radio.checked, open: form.querySelector('details').open, fields: form.elements.length, invalid }
    })
  const before = await read()
  await glaze(page, { glass: { variant: 'clear' } })
  expect(await read()).toEqual(before)
})

// A filter without its map draws no refraction, so a map put in before it has loaded is a flash. It's over too soon for
// a screenshot, so every map that goes in is checked instead
const FLASHES = {
  press: async (glass, frames) => {
    const press = (type) => glass.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, clientX: 150, clientY: 80, pointerId: 1 }))
    press('pointerdown')
    await frames(15, () => {})
    press('pointerup')
    await frames(25, () => {})
  },
  resize: (glass, frames) => frames(40, (i) => (glass.style.width = `${300 + i}px`)),
  merge: (glass, frames) => frames(40, (i) => (glass.lastElementChild.style.left = `${180 - i * 3}px`)),
}
for (const [name, run] of Object.entries(FLASHES)) {
  test(`a ${name} doesn't flash`, async ({ page }) => {
    await page.addInitScript(() => {
      const loaded = new Set()
      const { get, set } = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')
      Object.defineProperty(HTMLImageElement.prototype, 'src', {
        get,
        set(src) {
          this.addEventListener('load', () => loaded.add(src), { once: true, capture: true })
          set.call(this, src)
        },
      })
      new MutationObserver((records) => {
        for (const { target, oldValue } of records) {
          const href = target.getAttribute('href')
          if (target.tagName !== 'feImage' || !href || href === oldValue || !window.maps) continue
          window.maps.shown++
          if (!loaded.has(href)) window.maps.early++
        }
      }).observe(document, { subtree: true, attributeFilter: ['href'], attributeOldValue: true })
    })
    await open(page, '<!doctype html><body style="background:#8cf"><div id="glass" style="position:absolute;left:20px;top:20px;width:300px;height:140px;border-radius:40px"></div>')
    if (name === 'merge') {
      await page.evaluate(async () => {
        const { createGlassGroup } = await import('/core.js')
        const glass = document.getElementById('glass')
        glass.innerHTML = '<div style="position:absolute;width:90px;height:90px"></div>'.repeat(2)
        const members = [...glass.children]
        const group = createGlassGroup(glass, { smooth: 40 })
        for (const member of members) group.add(member, { radius: 45 })
      })
      await page.waitForTimeout(300)
    } else await glaze(page, { glass: { pressable: true, ripple: true } })
    const maps = await page.evaluate(`(async () => {
      window.maps = { shown: 0, early: 0 }
      const frames = async (count, step) => {
        for (let i = 0; i < count; i++) {
          step(i)
          await new Promise(requestAnimationFrame)
        }
      }
      await (${run})(document.getElementById('glass'), frames)
      return window.maps
    })()`)
    expect(maps.shown).toBeGreaterThan(0)
    expect(maps.early, `of ${maps.shown} maps shown before they had loaded`).toBe(0)
  })
}

for (const tag of ['div', 'button', 'span']) {
  test(`a <${tag}> is where the page's CSS puts it before any script runs`, async ({ page }) => {
    // An inline element can only be measured by with `position`
    const places = tag === 'span' ? ['static'] : ['static', 'absolute', 'fixed', 'sticky']
    for (const position of places) {
      const boxes = async (html) => {
        await page.setContent(`<!doctype html><style>.glass{position:${position}${position === 'static' ? '' : ';left:40px;top:300px'}}</style>${html}<p>after</p>`)
        return page.evaluate(() => ['.glass', 'p', '[data-vaso]'].map((s) => {
          const box = document.querySelector(s)?.getBoundingClientRect()
          return box && [box.x, box.y, box.width, box.height].map(Math.round)
        }))
      }
      const plain = await boxes(`<${tag} class="glass">Share</${tag}>`)
      const [root, after, layer] = await boxes(renderToStaticMarkup(h(Vaso, { component: tag, className: 'glass' }, 'Share')))
      expect([root, after], position).toEqual(plain.slice(0, 2))
      // As large as the element, inside its border
      for (const side of [0, 1, 2, 3]) expect(Math.abs(layer[side] - root[side]), `${position}, glass`).toBeLessThan(5)
    }
  })
}
