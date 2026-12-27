// The spec's test sheet: photographs every kind of glass over one busy backdrop, at rest and in motion, and compares
// engines case by case. The cases and what each should look like are in site/spec/sheet.json and at /spec.
//
//   node validation/sheet.mjs [--modes chromium,webkit,firefox]   # the sheet at /spec/sheet, on the local site
//     [--page <url>]   # another implementation's sheet, with its elements marked with data-spec-case
//     [--record]       # save the pictures the site shows

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { here, loadPlaywright, MODES, parseArgs, table } from './lib.mjs'

export const sheet = JSON.parse(readFileSync(path.join(here, '../site/spec/sheet.json'), 'utf8'))
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Photographs the sheet at rest and in motion. `page` needs `evaluate(fn, arg)` and `screenshot()` */
export async function capture(page) {
  const origin = await page.evaluate(() => {
    const { left, top } = document.querySelector('[data-spec-sheet]').getBoundingClientRect()
    return [left, top]
  })
  const shoot = async () => (await page.screenshot()).toString('base64')
  const press = (type) =>
    page.evaluate((type) => {
      const target = document.querySelector('[data-spec-press]')
      const box = target.getBoundingClientRect()
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: box.left + 50, clientY: box.top + box.height / 2 }))
    }, type)
  const shots = { rest: await shoot() }

  // Steady speed, so it doesn't matter exactly when the picture is taken
  await page.evaluate(() => {
    const { style } = document.querySelector('[data-spec-case="elastic"]')
    style.transition = 'transform 0.9s linear'
    style.transform = 'translateX(720px)'
  })
  await wait(350)
  shots.moving = await shoot()

  await press('pointerdown')
  await wait(180)
  shots.ripple = await shoot()
  await wait(1800)
  shots.pressed = await shoot()
  await press('pointerup')

  await page.evaluate(() => document.querySelector('[data-spec-case="appear"]').setAttribute('data-state', 'closed'))
  await wait(1200)
  shots.closed = await shoot()
  return { origin, shots }
}

/** Cuts a capture into pictures in a blank page: the sheet, and a crop for every moment of motion */
export const develop = (lab, captured) =>
  lab.evaluate(async ({ origin, shots, sheet }) => {
    const cut = async (png, [x, y, width, height]) => {
      const image = new Image()
      image.src = `data:image/png;base64,${png}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      canvas.getContext('2d').drawImage(image, -origin[0] - x, -origin[1] - y)
      return canvas.toDataURL('image/webp', 0.92).split(',')[1]
    }
    const pictures = { rest: await cut(shots.rest, [0, 0, sheet.width, sheet.height]) }
    for (const { id, crop } of sheet.motion) pictures[id] = await cut(shots[id], crop)
    return pictures
  }, { ...captured, sheet })

/** How different two sheets are in each case: the mean difference per channel, 0 to 255 */
export const compare = (lab, a, b) =>
  lab.evaluate(async ({ a, b, sheet }) => {
    const load = async ({ origin, shots }) => {
      const image = new Image()
      image.src = `data:image/png;base64,${shots.rest}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = sheet.width
      canvas.height = sheet.height
      const context = canvas.getContext('2d', { willReadFrequently: true })
      context.drawImage(image, -origin[0], -origin[1])
      return context
    }
    const [one, two] = [await load(a), await load(b)]
    return Object.fromEntries(
      sheet.cases.map(({ id, box }) => {
        const [p, q] = [one, two].map((context) => context.getImageData(...box).data)
        let sum = 0
        for (let i = 0; i < p.length; i++) if (i % 4 < 3) sum += Math.abs(p[i] - q[i])
        return [id, sum / ((p.length / 4) * 3)]
      }),
    )
  }, { a, b, sheet })

/** Saves the pictures the site shows for one engine */
export function record(engine, pictures) {
  const folder = path.join(here, '../site/public/spec')
  mkdirSync(folder, { recursive: true })
  for (const [name, webp] of Object.entries(pictures)) writeFileSync(path.join(folder, `${name}-${engine.toLowerCase()}.webp`), Buffer.from(webp, 'base64'))
}

/** Prints how far each engine is from the first. Returns whether every case is within the tolerance */
export function report(names, differences) {
  table(
    sheet.cases.map(({ id }) => ({
      case: id,
      ...Object.fromEntries(names.slice(1).map((name, i) => [`${name} vs ${names[0]}`, `${differences[i][id].toFixed(1)}${differences[i][id] > sheet.tolerance ? ' DIFFERENT' : ''}`])),
    })),
  )
  return differences.every((difference) => Object.values(difference).every((value) => value <= sheet.tolerance))
}

async function main() {
  const args = parseArgs({ page: '', record: false })
  if (args.record && (args.page || args.modes.some((mode) => MODES[mode].userAgent))) throw new Error('--record is for /spec/sheet in real engines')
  const playwright = await loadPlaywright()
  const labBrowser = await playwright.chromium.launch()
  const lab = await labBrowser.newPage()
  const captures = []
  for (const mode of args.modes) {
    const { engine, userAgent } = MODES[mode]
    const browser = await playwright[engine].launch({ headless: !args.headed })
    const page = await browser.newPage({ viewport: { width: 940, height: 660 }, userAgent })
    await page.goto(args.page || new URL('/spec/sheet', args.url).href)
    await page.waitForSelector('[data-spec-sheet]')
    await page.waitForTimeout(1500)
    const captured = await capture(page)
    const pictures = await develop(lab, captured)
    mkdirSync(path.join(args.out, 'sheet'), { recursive: true })
    for (const [name, webp] of Object.entries(pictures)) writeFileSync(path.join(args.out, 'sheet', `${name}-${mode}.webp`), Buffer.from(webp, 'base64'))
    if (args.record) record(mode, pictures)
    captures.push(captured)
    await browser.close()
  }
  const differences = []
  for (const other of captures.slice(1)) differences.push(await compare(lab, captures[0], other))
  const same = report(args.modes, differences)
  console.log(`Pictures: ${args.out}/sheet`)
  await labBrowser.close()
  process.exit(same ? 0 : 1)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
