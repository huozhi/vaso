// What React renders on the server, without a browser

import { expect, test } from '@playwright/test'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Vaso, VasoGroup } from '../dist/index.js'

const count = (html, tag) => html.split(`<${tag} `).length - 1

test('component="button" renders one button', () => {
  expect(count(renderToStaticMarkup(h(Vaso, { component: 'button' }, 'Share')), 'button')).toBe(1)
})

test('asChild merges into the child', () => {
  const link = h('a', { href: '/x', className: 'b', style: { left: 2 } }, 'Link')
  const html = renderToStaticMarkup(h(Vaso, { asChild: true, className: 'a', style: { top: 1 } }, link))
  expect(count(html, 'a')).toBe(1)
  expect(html).not.toContain('<div')
  expect(html).toContain('class="a b"')
  expect(html).toContain('top:1px')
  expect(html).toContain('left:2px')
})

test('tone sets the text color', () => {
  expect(renderToStaticMarkup(h(VasoGroup, { tone: 'dark' }, 'x'))).toContain('color:#fff')
})

test('opacity goes to the glass, not the element', () => {
  const html = renderToStaticMarkup(h(Vaso, { opacity: 0.5 }, 'x'))
  expect(html.split('opacity:0.5')).toHaveLength(2)
  expect(html).toMatch(/<span[^>]*opacity:0\.5/)
})

test('the names from before 1.2 draw the same glass, and are pointed out once', () => {
  const draw = (props) => renderToStaticMarkup(h(Vaso, { specular: 0.9, ...props })).replace(/vaso-\w+/g, '')
  const { warn } = console
  const warnings = []
  console.warn = (message) => warnings.push(message)
  try {
    const now = draw({ refraction: 2, frost: 3 })
    expect(now).toContain('blur(3px)')
    expect(warnings).toEqual([])
    expect(draw({ depth: 2, blur: 3 })).toBe(now)
    draw({ depth: 2, blur: 3 })
    expect(warnings).toHaveLength(2)
    expect(warnings[0]).toContain('`depth` is now called `refraction`')
    // New names win over old ones and the variant
    expect(draw({ variant: 'frosted', blur: 9, frost: 3 })).toBe(draw({ variant: 'frosted', frost: 3 }))
  } finally {
    console.warn = warn
  }
})
