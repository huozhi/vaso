// Glass over a page has to look like glass over a flat picture of that page: the same pixels are behind it. So every page
// makes its own right answer. It's photographed without the glass, that picture is put behind a second glass, and the two
// glasses are compared.

import { expect, test } from '@playwright/test'
import { open } from './helpers.mjs'

const HEAD = '<!doctype html><meta charset="utf-8"><style>body{margin:0}#glass{position:absolute;left:100px;top:100px;width:340px;height:150px;border-radius:50px;z-index:5}</style>'
const VIEW = { width: 800, height: 500 }
const SETTLE = 450

const addGlass = async (page) => {
  await page.evaluate(async () => {
    const { createGlass } = await import('/core.js')
    window.glass = createGlass(document.getElementById('glass'), { variant: 'clear' })
  })
  await page.waitForTimeout(SETTLE)
}
const scrollInner = (page, top) => page.evaluate((top) => void (document.querySelector('.s').scrollTop = top), top)

// What a glass must leave alone. Runs in the page, before and after
const readPage = () => {
  const all = (window.originals ??= [...document.body.querySelectorAll('*:not(#glass)')])
  const each = (read) => all.map((element, i) => `${element.localName} ${i}: ${element.isConnected ? read(element) : 'gone'}`)
  return {
    layout: each((element) => Object.values(element.getBoundingClientRect().toJSON()).map((side) => side.toFixed(1)).join(' ')),
    style: each((element) => ['color', 'fontSize', 'backgroundColor', 'borderTopWidth', 'opacity'].map((name) => getComputedStyle(element)[name]).join(' ')),
    size: `${document.documentElement.scrollWidth} ${document.documentElement.scrollHeight}`,
    'tab stops': [...document.querySelectorAll('*')].filter((element) => element.tabIndex >= 0 && element.id !== 'glass').length,
    ids: [...document.querySelectorAll('[id]')].filter(({ id }) => id !== 'glass' && !id.startsWith('vaso')).length,
    focus: document.activeElement?.tagName,
    fields: each((element) => `${element.value ?? ''} ${element.checked ?? ''} ${element.open ?? ''} ${element.selectedIndex ?? ''}`),
  }
}

// The first thing that's different in each part of what `readPage` returned
const changes = (before, after) =>
  Object.keys(before).flatMap((name) => {
    const [a, b] = [before[name], after[name]].map((value) => [value].flat())
    const i = a.findIndex((value, i) => value !== b[i])
    return i < 0 ? [] : [`${name}: ${a[i]} → ${b[i]}`]
  })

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

/**
 * Compares one page. `options`:
 *   scroll, inner   how far the window, or the element `.s`, is scrolled before the glass is added
 *   later           how far `.s` is scrolled afterwards
 *   before, run     run in the page before the glass is added, or afterwards. `run` gets `arg`
 * Returns the share of the glass that's `wrong`, in %, what else on the page `changed`, and both pictures. `wrong` is
 * null when the glass isn't in view, or turned, so that it can't be put over a picture the same way
 */
async function compare(page, html, { scroll, inner, later, before, run, arg } = {}) {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.setViewportSize(VIEW)
  await open(page, HEAD + html, { '/flat': HEAD })
  if (before) await page.evaluate(before)
  if (scroll) await page.evaluate((top) => scrollTo(0, top), scroll)
  if (inner) await scrollInner(page, inner)
  // The first photo can change how wide WebKit on Linux makes bold words
  await page.screenshot()
  const untouched = await page.evaluate(readPage)
  await addGlass(page)
  const glazed = await page.evaluate(readPage)
  if (run) await page.evaluate(run, arg)
  if (later) await scrollInner(page, later)
  if (run || later) await page.waitForTimeout(SETTLE)
  const is = await page.screenshot()

  // The same view without the glass, which still takes up its room
  const glass = await page.evaluate(() => {
    const element = document.getElementById('glass')
    if (!element) return null
    const { left, top, right, bottom, width, height } = element.getBoundingClientRect()
    element.style.setProperty('opacity', '0', 'important')
    const scale = width / element.offsetWidth
    const straight = Math.abs(scale - height / element.offsetHeight) < 0.001
    const inView = left > -20 && top > -20 && right < innerWidth + 20 && bottom < innerHeight + 20
    return { left, top, width, height, scale, usable: straight && inView, label: !!element.textContent && element.tagName === 'BUTTON' }
  })
  if (!glass?.usable) return { wrong: null, changed: [], errors }
  await page.waitForTimeout(100)
  const flat = await page.screenshot()
  await page.evaluate(() => window.glass.destroy())
  await page.waitForTimeout(50)
  const cleaned = !run && !later ? await page.evaluate(readPage) : untouched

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
  const wrong = await page.evaluate(difference, { is: is.toString('base64'), should: should.toString('base64'), glass })
  const changed = [...changes(untouched, glazed), ...changes(untouched, cleaned).map((change) => `after destroy(), ${change}`)]
  return { wrong, changed, errors, is, should }
}

/** Fails unless the page looks right through the glass, and is left alone by it. `tolerance` is in % of the glass */
export async function expectFlat(page, html, options, tolerance = 1.5) {
  const { wrong, changed, errors, is, should } = await compare(page, html, options)
  if (wrong > tolerance) {
    await test.info().attach('is', { body: is, contentType: 'image/png' })
    await test.info().attach('should be', { body: should, contentType: 'image/png' })
  }
  expect(errors, 'errors on the page').toEqual([])
  expect(changed, 'what the glass changes on the page').toEqual([])
  expect(wrong, 'the glass is in view').not.toBeNull()
  expect(wrong, '% of the glass that looks wrong').toBeLessThanOrEqual(tolerance)
}
