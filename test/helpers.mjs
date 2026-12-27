import { readFileSync } from 'node:fs'

const core = readFileSync(new URL('../dist/core.js', import.meta.url), 'utf8')

/** Opens a page of its own, with the built package at /core.js. `pages` are other addresses on the same site */
export async function open(page, html, pages = {}) {
  await page.route('http://vaso.test/**', (route) => {
    const { pathname } = new URL(route.request().url())
    if (pathname === '/core.js') return route.fulfill({ contentType: 'text/javascript', body: core })
    const other = pages[pathname]
    return route.fulfill({ contentType: 'text/html', body: (typeof other === 'function' ? other() : other) ?? html })
  })
  await page.goto('http://vaso.test/')
}

/** Puts glass on elements, as `{ id: options }`. In the page, `glasses[id]` is what `createGlass` returned */
export async function glaze(page, options) {
  await page.evaluate(async (options) => {
    const { createGlass } = await import('/core.js')
    window.glasses ??= {}
    for (const id in options) window.glasses[id] = createGlass(document.getElementById(id), options[id])
  }, options)
  await page.waitForTimeout(450)
}

/** A style of the glass itself, which is a layer inside its element */
export const styleOf = (page, id, property) =>
  page.evaluate(([id, property]) => document.querySelector(`#${id} > [data-vaso]`).style[property], [id, property])

/** How bright a part of the screen is, from 0 to 255: its darkest pixel, or its middle one. A color is as dark as its lowest channel */
export async function brightness(page, clip, pick = 'middle') {
  // Cropped here, since WebKit leaves canvases out of a small enough `clip`
  const png = (await page.screenshot()).toString('base64')
  return page.evaluate(
    async ([png, clip, pick]) => {
      const image = new Image()
      image.src = `data:image/png;base64,${png}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')
      context.drawImage(image, 0, 0)
      const scale = image.width / innerWidth
      const { data } = context.getImageData(clip.x * scale, clip.y * scale, clip.width * scale, clip.height * scale)
      const pixels = Array.from({ length: data.length / 4 }, (_, i) => Math.min(...data.slice(i * 4, i * 4 + 3)))
      return pick === 'darkest' ? Math.min(...pixels) : pixels[Math.floor(pixels.length / 2)]
    },
    [png, clip, pick],
  )
}
