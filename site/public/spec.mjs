// The liquid glass spec: 8 rules, and the test for them. It only reads screenshots, so it works on any implementation.
//
// 1. Mark three elements on a page that shows the glass:
//      data-spec-glass      the glass
//      data-spec-backdrop   what's behind it, reaching 80 px past the glass. The test draws its own patterns in it
//      data-spec-content    the text or control on the glass, if there is one
// 2. In a project with Playwright:
//      curl -O https://vaso-react.vercel.app/spec.mjs
//      node spec.mjs http://localhost:3000 [--browser chromium,webkit,firefox] [--shots <folder>]
//
// It exits with 1 when a rule fails, and with 2 when the test can't run. `--shots` saves what it looked at.
// It can't tell whether glass is beautiful, and Playwright's WebKit isn't quite Safari: look at it on a phone too.

/** `limit` is what a value has to reach (`least`) or stay within */
export const rules = [
  { id: 'refracts', rule: 'Bends what is behind its rim. Blur alone is not glass.', limit: 3, least: true, unit: ' px' },
  { id: 'faithful', rule: 'Shows what is really behind it, however the page is built.', limit: 2, unit: '% of it is wrong' },
  { id: 'follows', rule: 'Keeps up when the page behind it moves.', limit: 2.5, unit: ' px off' },
  { id: 'single', rule: 'Never repeats a control behind it for the keyboard, a screen reader or a form.', limit: 0, unit: ' extra' },
  { id: 'sharp', rule: 'Keeps the text and icons on it sharp.', limit: 12, unit: ' of 255 off' },
  { id: 'clickable', rule: 'Lets clicks reach the controls on it.', limit: 0, unit: ' layers in the way' },
  { id: 'legible', rule: 'Keeps its text readable over black and over white.', limit: 4.5, least: true, unit: ':1' },
  { id: 'calm', rule: 'Hides what is behind it when the system asks for less transparency.', limit: 15, unit: '% shows' },
]

// Room around the glass that the ramps cover, so refraction has somewhere to look
const MARGIN = 40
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

/** Fills the backdrop with columns that are each styled or placed in another way, as real pages are. Runs in the page */
async function build({ margin }) {
  const backdrop = document.querySelector('[data-spec-backdrop]')
  const box = backdrop.getBoundingClientRect()
  const glass = document.querySelector('[data-spec-glass]').getBoundingClientRect()
  const left = Math.round(glass.left - box.left - margin)
  const top = Math.round(glass.top - box.top - margin)
  const width = Math.ceil((glass.width + margin * 2) / 6)
  const height = Math.round(glass.height + margin * 2)
  const bars = (a, b) => `background:repeating-linear-gradient(${a} 0 20px,${b} 20px 40px)`
  const scene = document.createElement('div')
  scene.className = 'spec-scene'
  scene.style.cssText = `position:absolute;left:${left}px;top:${top}px;width:${width * 6}px;height:${height}px;background:#fff`
  scene.innerHTML = `<style>
    .spec-scene > * { position: absolute; top: 0; box-sizing: border-box; width: ${width}px; height: ${height}px; margin: 0; padding: 0; border: 0; border-radius: 0 }
    #spec-id { left: 0; ${bars('#c00', '#fc0')} }
    [data-spec-backdrop] > .spec-scene > .spec-child { left: ${width}px; ${bars('#063', '#8f8')} }
    .spec-scene > :nth-child(4) { left: ${width * 2}px; ${bars('#036', '#8cf')} }
  </style><i id="spec-id"></i><i class="spec-child"></i><i></i>
  <i style="position:fixed;left:${left + box.left + width * 3}px;top:${top + box.top}px;${bars('#603', '#f8c')}"></i>
  <div class="spec-scroll" style="left:${width * 4}px;overflow:hidden"><p style="height:${height * 3}px;margin:0;${bars('#222', '#ccc')}"></p></div>
  <textarea class="spec-typed" tabindex="-1" style="left:${width * 5}px;resize:none;overflow:hidden;background:#fff;color:#000;font:700 40px/1 Arial;word-break:break-all"></textarea>`
  backdrop.replaceChildren(scene)
  // What changes once the glass is there
  await new Promise((resolve) => setTimeout(resolve, 400))
  scene.querySelector('.spec-scroll').scrollTop = 30
  scene.querySelector('.spec-typed').value = 'H'.repeat(60)
}

/** Fills the backdrop with a screenshot of itself. Runs in the page */
async function flatten({ png }) {
  const backdrop = document.querySelector('[data-spec-backdrop]')
  const box = backdrop.getBoundingClientRect()
  const pane = document.createElement('div')
  pane.style.cssText = 'position:absolute;inset:0;overflow:hidden'
  const picture = new Image()
  picture.style.cssText = `position:absolute;left:${-box.left}px;top:${-box.top}px;width:${innerWidth}px;height:${innerHeight}px;max-width:none`
  picture.src = `data:image/png;base64,${png}`
  await picture.decode()
  pane.append(picture)
  backdrop.replaceChildren(pane)
}

/** Share of the glass where two screenshots differ, in %. Runs in the blank page */
async function compare({ a, b, glass }) {
  const width = Math.round(glass.width)
  const height = Math.round(glass.height)
  const read = async (png) => {
    const image = new Image()
    image.src = `data:image/png;base64,${png}`
    await image.decode()
    const context = new OffscreenCanvas(width, height).getContext('2d')
    context.drawImage(image, -Math.round(glass.left), -Math.round(glass.top))
    return context.getImageData(0, 0, width, height).data
  }
  const [one, two] = [await read(a), await read(b)]
  let wrong = 0
  for (let y = 4; y < height - 4; y++) {
    for (let x = 4; x < width - 4; x++) {
      // Edges may land a pixel further, so the closest one around counts
      let best = 255
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const [i, j] = [(y * width + x) * 4, ((y + dy) * width + x + dx) * 4]
          best = Math.min(best, Math.max(...[0, 1, 2].map((channel) => Math.abs(one[i + channel] - two[j + channel]))))
        }
      }
      if (best > 40) wrong++
    }
  }
  return (wrong / ((width - 8) * (height - 8))) * 100
}

/** Reads the screenshots. Runs in a blank page, so the page under test can't get in the way */
async function analyse({ shots, glass, margin }) {
  const images = {}
  for (const [name, png] of Object.entries(shots)) {
    const image = new Image()
    image.src = `data:image/png;base64,${png}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(glass.width)
    canvas.height = Math.round(glass.height)
    const context = canvas.getContext('2d', { willReadFrequently: true })
    context.drawImage(image, -Math.round(glass.left), -Math.round(glass.top))
    images[name] = context.getImageData(0, 0, canvas.width, canvas.height)
  }
  const { width, height } = images.black
  const radius = Math.min(glass.radius, width / 2, height / 2)
  const rimWidth = Math.min(20, Math.min(width, height) * 0.2)
  const at = (image, x, y, channel) => image.data[(y * width + x) * 4 + channel]
  // Every pixel is gain × backdrop + offset. Black gives the offset, white the gain, and dividing them out leaves the
  // backdrop alone, whatever the glass adds in tint, highlights and shadow
  const bare = (image, x, y) => {
    const offset = at(images.black, x, y, 1)
    const gain = at(images.white, x, y, 1) - offset
    return gain < 25 ? NaN : (at(image, x, y, 1) - offset) / gain
  }
  // On a ramp each gray stands for a position, so the gray at a pixel says which point of the backdrop it shows
  const shiftX = (image, x, y) => bare(image, x, y) * (width + margin * 2) - margin - x - 0.5
  const shiftY = (image, x, y) => bare(image, x, y) * (height + margin * 2) - margin - y - 0.5
  const percentile = (values, share) => {
    const sorted = values.filter(Number.isFinite).sort((a, b) => a - b)
    return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ?? 0
  }
  // Distance to the edge of the rounded glass
  const inside = (x, y) => {
    const qx = Math.abs(x + 0.5 - width / 2) - width / 2 + radius
    const qy = Math.abs(y + 0.5 - height / 2) - height / 2 + radius
    return radius - Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - Math.min(Math.max(qx, qy), 0)
  }
  const read = (where, value) => {
    const values = []
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (where(x, y)) values.push(value(x, y))
    return values
  }
  const onRim = (x, y) => inside(x, y) >= 3 && inside(x, y) < rimWidth
  const inMiddle = (x, y) => Math.abs(x - width / 2) < width * 0.2 && Math.abs(y - height / 2) < height * 0.12
  const bend = (medium) =>
    percentile(read(onRim, (x, y) => Math.hypot(shiftX(images[`${medium}X`], x, y), shiftY(images[`${medium}Y`], x, y))), 0.9)
  const color = (image) => [0, 1, 2].map((channel) => percentile(read(inMiddle, (x, y) => at(image, x, y, channel)), 0.5))
  const across = (image) => percentile(read(inMiddle, (x, y) => shiftX(image, x, y)), 0.5)
  const stripes = images.stripes && read(inMiddle, (x, y) => bare(images.stripes, x, y))
  return {
    bend: Math.min(bend('image'), bend('canvas'), bend('css')),
    moved: across(images.imageX) - across(images.movedX),
    overBlack: color(images.black),
    overWhite: color(images.white),
    stripes: stripes && percentile(stripes, 0.95) - percentile(stripes, 0.05),
  }
}

/** How far 2 px black and white bars are from pure black and white. Runs in the blank page */
async function readBars({ png, left, top }) {
  const image = new Image()
  image.src = `data:image/png;base64,${png}`
  await image.decode()
  const context = new OffscreenCanvas(28, 8).getContext('2d')
  // The bars may start between two pixels, so take the best of the 4 alignments
  let best = 255
  for (let offset = 0; offset < 4; offset++) {
    context.drawImage(image, -Math.floor(left) - offset, -Math.round(top) - 2)
    const { data } = context.getImageData(0, 0, 28, 8)
    let worst = 0
    for (let i = 0; i < data.length; i += 4) worst = Math.max(worst, Math.abs(data[i] - (((i / 4) % 28) % 4 < 2 ? 0 : 255)))
    best = Math.min(best, worst)
  }
  return best
}

const luminance = (rgb) =>
  rgb.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
const contrast = (a, b) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (high + 0.05) / (low + 0.05)
}

/**
 * Tests the glass on `page`. Returns a value for every rule, or why it couldn't be tested. `page` and the blank page
 * `lab` need `evaluate(fn, arg)` and `screenshot()`; `calmDown(on)` switches reduced transparency, where possible
 */
export async function test(page, lab, calmDown) {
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
  if (!glass) throw new Error('No glass found. Mark it with data-spec-glass, and what is behind it with data-spec-backdrop.')
  const shots = {}
  const shoot = async (name) => {
    await wait(700)
    return (shots[name] = (await page.screenshot()).toString('base64'))
  }
  const show = async (name, pattern = name, medium = 'image') => {
    await page.evaluate(paint, { pattern, medium, margin: MARGIN })
    await shoot(name)
  }
  // The content would hide the middle of the glass
  const hideContent = (hidden) =>
    page.evaluate((hidden) => {
      const content = document.querySelector('[data-spec-content]')
      if (content) content.style.visibility = hidden ? 'hidden' : ''
    }, hidden)
  const moveBackdrop = (px) =>
    page.evaluate((px) => void (document.querySelector('[data-spec-backdrop]').style.transform = px ? `translateX(${px}px)` : ''), px)

  await hideContent(true)
  await show('black')
  await show('white')
  for (const medium of ['canvas', 'css', 'image']) {
    await show(`${medium}Y`, 'rampY', medium)
    await show(`${medium}X`, 'rampX', medium)
  }
  await moveBackdrop(MOVE)
  await shoot('movedX')
  await moveBackdrop(0)
  // The same pixels behind the glass have to look the same through it. So the page makes the right answer itself: it's
  // photographed without the glass, and the glass is put over that picture
  await page.evaluate(build, { margin: MARGIN })
  await shoot('built')
  const hideGlass = (hidden) =>
    page.evaluate((hidden) => {
      const { style } = document.querySelector('[data-spec-glass]')
      if (hidden) style.setProperty('opacity', '0', 'important')
      else style.removeProperty('opacity')
    }, hidden)
  await hideGlass(true)
  await shoot('behind')
  await hideGlass(false)
  await page.evaluate(flatten, { png: shots.behind })
  await shoot('flat')
  if (glass.content && calmDown) {
    await calmDown(true)
    await show('stripes')
    await calmDown(false)
  }
  await hideContent(false)
  const seen = await lab.evaluate(analyse, { shots, glass, margin: MARGIN })

  const values = { refracts: seen.bend, faithful: await lab.evaluate(compare, { a: shots.built, b: shots.flat, glass }), follows: Math.abs(seen.moved - MOVE) }
  values.single = await page.evaluate(async () => {
    const button = document.createElement('button')
    button.textContent = 'spec probe'
    // A copy of the same name would switch it off
    const radio = Object.assign(document.createElement('input'), { type: 'radio', name: 'spec-probe', checked: true })
    document.querySelector('[data-spec-backdrop]').append(button, radio)
    await new Promise((resolve) => setTimeout(resolve, 600))
    const live = [...document.querySelectorAll('button')].filter(
      (el) => el.textContent === 'spec probe' && !el.closest('[inert]') && (el.tabIndex >= 0 || !el.closest('[aria-hidden="true"]')),
    )
    const lost = radio.checked ? 0 : 1
    button.remove()
    radio.remove()
    return live.length - 1 + lost
  })
  if (!glass.content) {
    for (const id of ['sharp', 'clickable', 'legible', 'calm']) values[id] = 'nothing is marked data-spec-content'
    return { values, shots }
  }

  await page.evaluate(paint, { pattern: 'white', medium: 'image', margin: MARGIN })
  const content = await page.evaluate(async () => {
    const element = document.querySelector('[data-spec-content]')
    const color = getComputedStyle(element).color.match(/[\d.]+/g).slice(0, 3).map(Number)
    const box = element.getBoundingClientRect()
    const stack = document.elementsFromPoint(box.left + box.width / 2, box.top + box.height / 2)
    const covered = stack.findIndex((el) => element.contains(el))
    // Bars in the flow of the content, as text is
    const bars = document.createElement('span')
    bars.style.cssText = 'display:inline-block;width:32px;height:12px;background:repeating-linear-gradient(90deg,#000 0 2px,#fff 2px 4px)'
    const before = [...element.childNodes]
    element.replaceChildren(bars)
    window.__specRestore = () => element.replaceChildren(...before)
    await new Promise(requestAnimationFrame)
    const { left, top } = bars.getBoundingClientRect()
    return { color, covered: covered < 0 ? stack.length : covered, left, top }
  })
  const png = await shoot('content')
  await page.evaluate(() => window.__specRestore())
  values.sharp = await lab.evaluate(readBars, { png, left: content.left, top: content.top })
  values.clickable = content.covered
  values.legible = Math.min(contrast(content.color, seen.overBlack), contrast(content.color, seen.overWhite))
  values.calm = calmDown ? seen.stripes * 100 : "this browser can't switch it on in a test"
  return { values, shots }
}

export const passes = ({ limit, least }, value) => typeof value !== 'number' || (least ? value >= limit : value <= limit)

function report(name, values) {
  console.log(`\n${name}`)
  for (const rule of rules) {
    const { id, limit, least, unit } = rule
    const value = values[id]
    if (typeof value !== 'number') console.log(`  ${id.padEnd(10)} skip  ${value}`)
    else if (passes(rule, value)) console.log(`  ${id.padEnd(10)} pass`)
    else console.log(`  ${id.padEnd(10)} FAIL  ${Number(value.toFixed(1))}${unit}, needs ${least ? 'at least' : 'at most'} ${limit}. ${rule.rule}`)
  }
  return rules.every((rule) => passes(rule, values[rule.id]))
}

async function main(argv) {
  const { createRequire } = await import('node:module')
  const { mkdirSync, writeFileSync } = await import('node:fs')
  const { pathToFileURL } = await import('node:url')
  const option = (name, fallback) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback)
  const url = argv.find((arg) => /^https?:/.test(arg))
  if (!url) throw new Error('Usage: node spec.mjs <url> [--browser chromium,webkit,firefox] [--shots <folder>]')
  const folder = option('--shots')
  let playwright
  try {
    // From the project it runs in, wherever this file is
    const { resolve } = createRequire(`${process.cwd()}/spec.mjs`)
    const find = async (name) => import(pathToFileURL(resolve(name)).href)
    const found = await find('playwright').catch(() => find('@playwright/test'))
    playwright = found.chromium ? found : found.default
  } catch {
    throw new Error('Playwright is missing: npm install -D playwright && npx playwright install chromium webkit firefox')
  }

  const labBrowser = await playwright.chromium.launch()
  const run = async (engine) => {
    let browser
    try {
      browser = await playwright[engine].launch()
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
      await page.goto(url)
      await page.waitForSelector('[data-spec-glass]', { state: 'attached', timeout: 10_000 }).catch(() => {})
      await wait(1000)
      // Only Chromium can switch the setting
      const cdp = engine === 'chromium' ? await page.context().newCDPSession(page) : null
      const calmDown =
        cdp && ((on) => cdp.send('Emulation.setEmulatedMedia', { features: on ? [{ name: 'prefers-reduced-transparency', value: 'reduce' }] : [] }))
      const { values, shots } = await test(page, await labBrowser.newPage(), calmDown)
      if (folder) {
        mkdirSync(folder, { recursive: true })
        for (const [name, png] of Object.entries(shots)) writeFileSync(`${folder}/${engine}-${name}.png`, Buffer.from(png, 'base64'))
      }
      return { engine: `${engine} ${browser.version()}`, values }
    } catch (error) {
      return { engine, problem: error.message.split('\n')[0] }
    } finally {
      await browser?.close()
    }
  }
  try {
    const results = await Promise.all(option('--browser', 'chromium').split(',').map(run))
    const passed = results.map(({ engine, values, problem }) => (problem ? console.log(`\n${engine}\n  ${problem}`) : report(engine, values)))
    return results.some(({ problem }) => problem) ? 2 : passed.every(Boolean) ? 0 : 1
  } finally {
    await labBrowser.close()
  }
}

if (typeof process !== 'undefined' && process.argv?.[1]?.endsWith('spec.mjs')) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (error) => {
      console.error(error.message)
      process.exit(2)
    },
  )
}
