// Smoke test: loads the homepage and /examples in each mode, screenshots every demo, and fails on page errors, on
// a demo that's blank, or on anything probe.js reports as broken.
//
//   node validation/smoke.mjs [--modes chromium,webkit] [--demo "Liquid search"]

import { demoTitles, isBlank, open, parseArgs, probe, shot, showDemo, slug, table } from './lib.mjs'

const args = parseArgs({ demo: '', page: '' })
const PAGES = args.page ? [args.page] : ['/', '/examples']
const rows = []
let failed = false

for (const mode of args.modes) {
  for (const route of PAGES) {
    const session = await open(mode, args, { reducedMotion: true, path: route })
    const { page, errors } = session
    const found = await demoTitles(page)
    const titles = args.demo ? found.filter((title) => title === args.demo) : found
    for (const title of titles) {
      const clip = await showDemo(page, title, 900)
      await shot(page, args, `smoke/${mode}/${slug(title)}`, clip)
      if (await isBlank(page, clip)) errors.push(`"${title}" is blank`)
    }
    // A page that didn't load has nothing to report either
    if (!found.length) errors.push(`no demos found on ${route}`)
    const report = await probe(page)
    rows.push({
      mode,
      page: route,
      demos: titles.length,
      backdrop: report.glasses.backdrop,
      copy: report.glasses.copy,
      frosted: report.glasses.frosted,
      groups: report.groups.map((g) => `${g.path}:${g.members}`).join(' '),
      problems: report.problems.length,
      errors: errors.length,
    })
    for (const problem of report.problems) console.log(`[${mode}] problem: ${problem}`)
    for (const error of errors) console.log(`[${mode}] page error: ${error}`)
    failed ||= errors.length > 0 || report.problems.length > 0
    await session.close()
  }
}

table(rows)
console.log(`Screenshots: ${args.out}/smoke`)
process.exit(failed ? 1 : 0)
