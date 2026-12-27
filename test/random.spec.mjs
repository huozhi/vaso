// Finds what nobody thought of: glass over made up pages, each against a flat picture of itself (see flat.mjs).
//
// PAGES are the numbers of pages that Chromium, which refracts what's really there, gets right. To look for new bugs, try
// other numbers, and mark or fix what turns up:
//
//   SEEDS=160-400 pnpm test random

import { test } from '@playwright/test'
import { expectFlat } from './flat.mjs'
import { SAFARI_27 } from './helpers.mjs'
import { act, makePage } from './make-page.mjs'

// prettier-ignore
const PAGES = [
  0, 6, 7, 8, 9, 11, 12, 13, 14, 15, 18, 19, 22, 23, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 39,
  40, 41, 42, 44, 46, 47, 48, 50, 53, 54, 55, 56, 61, 62, 64, 65, 66, 67, 68, 69, 70, 71, 72, 74, 75, 76, 81,
  82, 83, 84, 85, 86, 88, 89, 91, 92, 93, 94, 96, 97, 98, 99, 100, 101, 105, 107, 108, 109, 111, 113, 118,
  119, 120, 121, 122, 123, 124, 127, 128, 130, 131, 132, 135, 137, 139, 140, 141, 142, 143, 144, 146, 148,
  149, 153, 154, 155, 157, 158, 159,
]

// Bugs that are still there. Their tests are expected to fail, and complain once they pass: take the number out with the
// fix. Changing how pages are made up makes other pages, and needs new lists
// prettier-ignore
const KNOWN = {
  chromium: [19],
  webkit: [13, 14, 19, 32, 35, 39, 40, 53, 64, 67, 75, 83, 97, 113, 144, 159],
  firefox: [6, 14, 19, 32, 35, 40, 47, 53, 54, 55, 61, 64, 75, 83, 84, 96, 97, 109, 113, 118, 130, 131, 132, 141, 144, 159],
}

// Wrong in Safari 26, but can't be seen in Safari 27 because of another bug
const HIDDEN = [6, 23, 54, 61, 84, 96, 109, 118, 130, 131, 132]

const [from, to = from] = (process.env.SEEDS ?? '').split('-').map(Number)
const seeds = process.env.SEEDS ? Array.from({ length: to - from + 1 }, (_, i) => from + i) : PAGES

for (const seed of seeds) {
  test(`page ${seed}`, async ({ page, browserName }) => {
    test.skip(browserName === 'webkit' && HIDDEN.includes(seed), `hidden: ${SAFARI_27}`)
    test.fail(KNOWN[browserName].includes(seed), 'known')
    const { html, action } = makePage(seed)
    // Made up pages are full of thin lines and slanted edges, where browsers differ a little
    await expectFlat(page, html, action.name === 'none' ? {} : { run: act, arg: action }, 3)
  })
}
