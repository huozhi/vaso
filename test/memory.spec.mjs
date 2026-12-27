import { expect, test } from '@playwright/test'
import { open } from './helpers.mjs'

test('the last transition does not keep an unmounted page alive', async ({ page }) => {
  await open(page, '<!doctype html><body style="background:white">')
  await page.evaluate(async () => {
    const { createGlass } = await import('/core.js')
    window.roots = []
    for (let i = 0; i < 10; i++) {
      const root = document.createElement('div')
      root.innerHTML = '<div style="width:80px;height:40px"></div>'
      document.body.append(root)
      const glass = createGlass(root.firstChild)
      roots.push(new WeakRef(root))
      await new Promise(requestAnimationFrame)
      root.firstChild.dispatchEvent(new Event('transitionrun', { bubbles: true }))
      glass.destroy()
      root.remove()
    }
  })
  await expect.poll(async () => {
    await page.requestGC()
    return page.evaluate(() => roots.filter(ref => ref.deref()).length)
  }).toBe(0)
})

test('a moving group bounds its maps while loading and catches up afterwards', async ({ page }) => {
  await open(page, `<!doctype html><body style="background:white">
    <div id="group" style="position:relative;width:300px;height:120px">
      <div id="member" style="width:80px;height:40px"></div>
    </div>`)
  await page.evaluate(async () => {
    const { createGlassGroup } = await import('/core.js')
    const { createObjectURL, revokeObjectURL } = URL
    window.live = new Set()
    URL.createObjectURL = blob => {
      const url = createObjectURL(blob)
      live.add(url)
      return url
    }
    URL.revokeObjectURL = url => {
      live.delete(url)
      revokeObjectURL(url)
    }
    window.glass = createGlassGroup(document.getElementById('group'))
    glass.add(document.getElementById('member'))
    window.shown = () => document.querySelector('feImage')?.getAttribute('href')
  })
  await page.waitForFunction(() => live.has(shown()))
  const stalled = await page.evaluate(async () => {
    const initial = shown()
    // Delay the preloader callbacks after the browser has actually loaded each map.
    const NativeImage = Image
    window.loaded = []
    window.Image = class extends NativeImage {
      set onload(callback) {
        super.onload = () => loaded.push(callback)
      }
    }
    const member = document.getElementById('member')
    for (let i = 1; i <= 30; i++) {
      member.style.transform = `translateX(${i}px)`
      await new Promise(requestAnimationFrame)
    }
    window.Image = NativeImage
    return { count: live.size, kept: live.has(initial) && shown() === initial }
  })
  expect(stalled.kept).toBe(true)
  expect(stalled.count).toBeGreaterThan(1)
  expect(stalled.count).toBeLessThanOrEqual(4)

  await page.waitForFunction(() => loaded.length === live.size - 1)
  await page.evaluate(() => {
    window.previous = new Set(live)
    loaded.forEach(callback => callback())
  })
  await page.waitForFunction(() => live.has(shown()) && !previous.has(shown()))
  await page.evaluate(() => glass.destroy())
  expect(await page.evaluate(() => live.size)).toBe(0)
})
