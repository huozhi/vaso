// The liquid glass spec, run against a page. It measures screenshots only, so it can test any implementation: mark the
// glass with `data-spec-glass`, the element behind it with `data-spec-backdrop`, and, if the glass carries text, that
// text with `data-spec-content`. What's checked and why is in site/spec/definition.json and on the site at /spec.
//
//   node validation/spec.mjs                                    # the subjects at /spec/stage, on the local site
//   node validation/spec.mjs --page http://localhost:5173/demo  # any page with those attributes
//     [--modes chromium,webkit,firefox] [--json] [--record]     # --record saves the results shown at /spec

import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { here, loadPlaywright, MODES, parseArgs, table } from './lib.mjs'
import { writeSpecMarkdown } from '../scripts/spec-md.mjs'

const specDir = path.join(here, '../site/spec')
const read = (name) => JSON.parse(readFileSync(path.join(specDir, name), 'utf8'))
export const definition = read('definition.json')
export const subjects = read('subjects.json')
const limitOf = (id) => definition.checks.find((check) => check.id === id).threshold

// Room around the glass that the ramps cover, so refraction has somewhere to look
const MARGIN = 40
const SETTLE = 900
const MOVE = 40
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Fills the backdrop with a test pattern. Runs in the page. Ramps give every position its own gray */
function paint({ pattern, medium, margin }) {
  const backdrop = document.querySelector('[data-spec-backdrop]')
  const box = backdrop.getBoundingClientRect()
  const glass = document.querySelector('[data-spec-glass]').getBoundingClientRect()
  const width = Math.round(box.width)
  const height = Math.round(box.height)
  const x0 = glass.left - box.left - margin
  const y0 = glass.top - box.top - margin
  const x1 = x0 + glass.width + margin * 2
  const y1 = y0 + glass.height + margin * 2
  const middle = (x0 + x1) / 2
  const fill = 'position:absolute;left:0;top:0;display:block;width:100%;height:100%'
  if (medium === 'css') {
    const pane = document.createElement('div')
    pane.style.cssText = fill
    pane.style.background = {
      black: '#000',
      white: '#fff',
      rampX: `linear-gradient(90deg, #000 ${x0}px, #fff ${x1}px)`,
      rampY: `linear-gradient(180deg, #000 ${y0}px, #fff ${y1}px)`,
    }[pattern]
    backdrop.replaceChildren(pane)
    return
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  const image = context.createImageData(width, height)
  const ramp = (value, from, to) => Math.round(Math.min(1, Math.max(0, (value - from) / (to - from))) * 255)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let gray = 0
      if (pattern === 'white') gray = 255
      else if (pattern === 'rampX') gray = ramp(x + 0.5, x0, x1)
      else if (pattern === 'rampY') gray = ramp(y + 0.5, y0, y1)
      else if (pattern === 'edge') gray = x + 0.5 < middle ? 0 : 255
      else if (pattern === 'stripes') gray = Math.floor(x / 8) % 2 ? 255 : 0
      image.data.set([gray, gray, gray, 255], (y * width + x) * 4)
    }
  }
  context.putImageData(image, 0, 0)
  if (medium === 'canvas') {
    canvas.style.cssText = fill
    backdrop.replaceChildren(canvas)
    return
  }
  const picture = new Image()
  picture.style.cssText = fill
  picture.src = canvas.toDataURL()
  return picture.decode().then(() => backdrop.replaceChildren(picture))
}

/** Reads the screenshots. Runs in a blank page, so the page under test can't get in the way */
async function analyse({ shots, glass, margin }) {
  const load = async (png) => {
    const image = new Image()
    image.src = `data:image/png;base64,${png}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(glass.width)
    canvas.height = Math.round(glass.height)
    const context = canvas.getContext('2d', { willReadFrequently: true })
    context.drawImage(image, -Math.round(glass.left), -Math.round(glass.top))
    return context.getImageData(0, 0, canvas.width, canvas.height)
  }
  const images = {}
  for (const [name, png] of Object.entries(shots)) images[name] = await load(png)
  const { width, height } = images.black
  const radius = Math.min(glass.radius, width / 2, height / 2)
  const rimWidth = Math.min(20, Math.min(width, height) * 0.2)
  const at = (image, x, y, channel) => image.data[(y * width + x) * 4 + channel]
  // Every pixel is gain × backdrop + offset. Black gives the offset, white the gain, and dividing them out leaves the
  // backdrop alone, whatever the glass adds in tint, highlights and shadow
  const position = (image, x, y, channel, span) => {
    const offset = at(images.black, x, y, channel)
    const gain = at(images.white, x, y, channel) - offset
    return gain < 25 ? NaN : ((at(image, x, y, channel) - offset) / gain) * span - margin
  }
  const percentile = (values, share) => {
    const sorted = values.filter(Number.isFinite).sort((a, b) => a - b)
    return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] : null
  }
  const inside = (x, y) => {
    const qx = Math.abs(x + 0.5 - width / 2) - width / 2 + radius
    const qy = Math.abs(y + 0.5 - height / 2) - height / 2 + radius
    return radius - Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - Math.min(Math.max(qx, qy), 0)
  }
  const isCentre = (x, y) => Math.abs(x - width / 2) < width * 0.2 && Math.abs(y - height / 2) < height * 0.12
  const field = (imageX, imageY) => {
    const rim = []
    const centre = []
    const split = []
    const shift = new Float32Array(width * height).fill(NaN)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const depth = inside(x, y)
        if (depth < 3) continue
        const move = [0, 1, 2].map((c) => [
          position(imageX, x, y, c, width + margin * 2) - x - 0.5,
          position(imageY, x, y, c, height + margin * 2) - y - 0.5,
        ])
        const length = (shift[y * width + x] = Math.hypot(...move[1]))
        if (depth < rimWidth) {
          rim.push(length)
          split.push(Math.hypot(move[2][0] - move[0][0], move[2][1] - move[0][1]))
        }
        if (isCentre(x, y)) centre.push(length)
      }
    }
    return { rim, centre, split, shift }
  }

  const main = field(images.imageX, images.imageY)
  const mirrored = []
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width / 2; x++) {
      if (inside(x, y) < rimWidth) mirrored.push(Math.abs(main.shift[y * width + x] - main.shift[y * width + width - 1 - x]))
    }
  }
  // The blur is how wide the middle row spreads a hard edge
  const row = Math.floor(height / 2)
  const steps = []
  for (let x = Math.floor(width * 0.3); x < width * 0.7; x++) {
    steps.push(Math.max(0, position(images.edge, x + 1, row, 1, 1) - position(images.edge, x, row, 1, 1)))
  }
  const total = steps.reduce((sum, step) => sum + step, 0)
  const mean = steps.reduce((sum, step, i) => sum + step * i, 0) / total
  const blur = total > 0.5 ? Math.sqrt(steps.reduce((sum, step, i) => sum + step * (i - mean) ** 2, 0) / total) : null

  const middle = (image, read) => {
    const values = []
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (isCentre(x, y)) values.push(read(image, x, y))
    return values
  }
  const color = (image) => [0, 1, 2].map((c) => percentile(middle(image, (i, x, y) => at(i, x, y, c)), 0.5))
  const across = (image) => percentile(middle(image, (i, x, y) => position(i, x, y, 1, width + margin * 2) - x - 0.5), 0.5)
  const stripes = images.stripes && middle(images.stripes, (i, x, y) => position(i, x, y, 1, 1) + margin)
  return {
    rim: { image: percentile(main.rim, 0.9), canvas: percentile(field(images.canvasX, images.canvasY).rim, 0.9), css: percentile(field(images.cssX, images.cssY).rim, 0.9) },
    centre: percentile(main.centre, 0.5),
    dispersion: percentile(main.split, 0.9),
    asymmetry: percentile(mirrored, 0.5),
    blur,
    moved: across(images.imageX) - across(images.movedX),
    overBlack: color(images.black),
    overWhite: color(images.white),
    stripes: stripes ? percentile(stripes, 0.95) - percentile(stripes, 0.05) : null,
  }
}

const luminance = (rgb) =>
  rgb.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
const contrast = (a, b) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (high + 0.05) / (low + 0.05)
}
const round = (value, digits = 1) => (value === null || !Number.isFinite(value) ? null : Number(value.toFixed(digits)))

/**
 * Measures the glass on `page`, which needs `evaluate(fn, arg)` and `screenshot()` resolving to a PNG buffer.
 * `lab` is a blank page to read images in. `reduceTransparency(on)` switches the setting, where the engine can
 */
export async function measure(page, lab, { reduceTransparency } = {}) {
  const glass = await page.evaluate(() => {
    const element = document.querySelector('[data-spec-glass]')
    const backdrop = document.querySelector('[data-spec-backdrop]')
    if (!element || !backdrop) return null
    element.scrollIntoView({ block: 'center' })
    const { left, top, width, height } = element.getBoundingClientRect()
    const corner = getComputedStyle(element).borderTopLeftRadius
    const radius = corner.includes('%') ? (parseFloat(corner) / 100) * Math.min(width, height) : parseFloat(corner) || 0
    if (getComputedStyle(backdrop).position === 'static') backdrop.style.position = 'relative'
    return { left, top, width, height, radius, content: !!document.querySelector('[data-spec-content]') }
  })
  if (!glass) throw new Error('Mark the glass with data-spec-glass and what is behind it with data-spec-backdrop')
  const show = async (pattern, medium = 'image') => {
    await page.evaluate(paint, { pattern, medium, margin: MARGIN })
    await wait(SETTLE)
    return (await page.screenshot()).toString('base64')
  }
  // The label would hide the middle of the glass
  const label = (visible) =>
    page.evaluate((visible) => {
      const content = document.querySelector('[data-spec-content]')
      if (content) content.style.visibility = visible ? '' : 'hidden'
    }, visible)

  await label(false)
  const shots = {}
  for (const pattern of ['black', 'white', 'edge']) shots[pattern] = await show(pattern)
  for (const medium of ['canvas', 'css', 'image']) {
    shots[`${medium}Y`] = await show('rampY', medium)
    shots[`${medium}X`] = await show('rampX', medium)
  }
  const shift = (px) => page.evaluate((px) => void (document.querySelector('[data-spec-backdrop]').style.transform = px ? `translateX(${px}px)` : ''), px)
  await shift(MOVE)
  await wait(SETTLE)
  shots.movedX = (await page.screenshot()).toString('base64')
  await shift(0)
  if (glass.content && reduceTransparency) {
    await reduceTransparency(true)
    shots.stripes = await show('stripes')
    await reduceTransparency(false)
  }
  await label(true)
  const seen = await lab.evaluate(analyse, { shots, glass, margin: MARGIN })

  const exposed = await page.evaluate(async () => {
    const button = document.createElement('button')
    button.textContent = 'spec probe'
    document.querySelector('[data-spec-backdrop]').appendChild(button)
    await new Promise((resolve) => setTimeout(resolve, 600))
    const copies = [...document.querySelectorAll('button')].filter((el) => el.textContent === 'spec probe')
    const live = copies.filter((el) => !el.closest('[inert]') && (el.tabIndex >= 0 || !el.closest('[aria-hidden="true"]')))
    button.remove()
    return live.length
  })

  const checks = {
    refracts: { pass: Object.values(seen.rim).every((px) => px >= limitOf('refracts')), value: Object.fromEntries(Object.entries(seen.rim).map(([k, v]) => [k, round(v)])) },
    follows: { pass: Math.abs(seen.moved - MOVE) <= limitOf('follows'), value: round(Math.abs(seen.moved - MOVE)) },
    single: { pass: exposed === limitOf('single'), value: exposed },
  }
  if (glass.content) {
    await page.evaluate(paint, { pattern: 'white', medium: 'image', margin: MARGIN })
    const content = await page.evaluate(async () => {
      const element = document.querySelector('[data-spec-content]')
      const color = getComputedStyle(element).color.match(/[\d.]+/g).slice(0, 3).map(Number)
      const box = element.getBoundingClientRect()
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
      const clickable = !!hit && (hit === element || element.contains(hit))
      // Bars in the flow of the content, as text is
      const bars = document.createElement('span')
      bars.style.cssText = 'display:inline-block;width:32px;height:12px;background:repeating-linear-gradient(90deg,#000 0 2px,#fff 2px 4px)'
      const before = [...element.childNodes]
      element.replaceChildren(bars)
      window.__specRestore = () => element.replaceChildren(...before)
      await new Promise((resolve) => setTimeout(resolve, 700))
      const { left, top } = bars.getBoundingClientRect()
      return { color, clickable, bars: { left, top } }
    })
    const png = (await page.screenshot()).toString('base64')
    await page.evaluate(() => window.__specRestore())
    const error = await lab.evaluate(async ({ png, bars }) => {
      const image = new Image()
      image.src = `data:image/png;base64,${png}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = 28
      canvas.height = 8
      const context = canvas.getContext('2d')
      // A few pixels in from the edges. The bars may start between two pixels, so take the better of the 4 alignments
      let best = 255
      for (let offset = 0; offset < 4; offset++) {
        context.drawImage(image, -Math.floor(bars.left) - offset, -Math.round(bars.top) - 2)
        const { data } = context.getImageData(0, 0, 28, 8)
        let worst = 0
        for (let i = 0; i < data.length; i += 4) worst = Math.max(worst, Math.abs(data[i] - ((i / 4) % 28 % 4 < 2 ? 0 : 255)))
        best = Math.min(best, worst)
      }
      return best
    }, { png, bars: content.bars })
    const ratio = Math.min(contrast(content.color, seen.overBlack), contrast(content.color, seen.overWhite))
    checks.sharp = { pass: error <= limitOf('sharp'), value: error }
    checks.clickable = { pass: content.clickable, value: content.clickable ? 'content' : 'covered' }
    checks.legible = { pass: ratio >= limitOf('legible'), value: round(ratio) }
    if (seen.stripes !== null) checks.calm = { pass: seen.stripes * 100 <= limitOf('calm'), value: round(seen.stripes * 100, 0) }
  }
  return {
    checks,
    measures: { rim: round(seen.rim.image), centre: round(seen.centre), dispersion: round(seen.dispersion), blur: round(seen.blur), asymmetry: round(seen.asymmetry) },
  }
}

export const verdict = (check) => (check ? (check.pass ? 'pass' : 'FAIL') : 'n/a')
export const shown = (value) => (value && typeof value === 'object' ? Object.values(value).join(' / ') : String(value ?? '–'))

/** Merges results into the ones the site shows, by subject and engine */
export function record(results) {
  const file = path.join(specDir, 'results.json')
  const key = (result) => `${result.subject}|${result.engine}`
  const fresh = new Map(results.map((result) => [key(result), result]))
  const all = [...read('results.json').filter((result) => !fresh.has(key(result))), ...results]
  const order = (result) => subjects.findIndex((subject) => subject.id === result.subject) * 10 + ['Chromium', 'WebKit', 'Firefox'].indexOf(result.engine)
  writeFileSync(file, `[\n${all.sort((a, b) => order(a) - order(b)).map((result) => `  ${JSON.stringify(result)}`).join(',\n')}\n]\n`)
  writeSpecMarkdown()
}

export function report(results, json) {
  if (json) return console.log(JSON.stringify(results, null, 2))
  table(
    results.flatMap((result) =>
      definition.checks.map((check) => ({ subject: result.subject, engine: result.engine, check: check.id, result: verdict(result.checks[check.id]), measured: result.checks[check.id] ? shown(result.checks[check.id].value) : '' })),
    ),
  )
  console.log()
  table(results.map((result) => ({ subject: result.subject, engine: result.engine, ...result.measures })))
}

async function main() {
  const args = parseArgs({ page: '', modes: 'chromium', json: false, record: false })
  const playwright = await loadPlaywright()
  const labBrowser = await playwright.chromium.launch()
  const lab = await labBrowser.newPage()
  const targets = args.page
    ? [{ id: args.page, url: args.page }]
    : subjects.map(({ id }) => ({ id, url: new URL(`/spec/stage?glass=${id}&backdrop=blank`, args.url).href }))
  const results = []
  for (const mode of args.modes) {
    const { engine, userAgent } = MODES[mode]
    const browser = await playwright[engine].launch({ headless: !args.headed })
    for (const target of targets) {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, userAgent })
      const page = await context.newPage()
      await page.goto(target.url)
      await page.waitForSelector('[data-spec-glass]')
      await page.waitForTimeout(1000)
      // Only Chromium can emulate the setting
      const cdp = engine === 'chromium' ? await context.newCDPSession(page) : null
      const reduceTransparency =
        cdp && ((on) => cdp.send('Emulation.setEmulatedMedia', { features: on ? [{ name: 'prefers-reduced-transparency', value: 'reduce' }] : [] }))
      results.push({
        subject: target.id,
        engine: userAgent ? mode : { chromium: 'Chromium', webkit: 'WebKit', firefox: 'Firefox' }[engine],
        version: browser.version(),
        date: new Date().toISOString().slice(0, 10),
        ...(await measure(page, lab, { reduceTransparency })),
      })
      await context.close()
    }
    await browser.close()
  }
  await labBrowser.close()
  report(results, args.json)
  if (args.record) {
    if (args.page || args.modes.some((mode) => MODES[mode].userAgent)) throw new Error('--record is for the subjects at /spec/stage in real engines')
    record(results)
  }
  // The comparison is there to fail
  process.exit(results.some((result) => result.subject !== 'css-blur' && Object.values(result.checks).some((check) => !check.pass)) ? 1 : 0)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
