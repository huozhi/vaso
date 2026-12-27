// Writes site/public/spec.md, the plain text version of /spec, from the definition and results the page renders too.
// `pnpm build:site` and `validation/spec.mjs --record` run it, so edit the JSON in site/spec, not the Markdown.

import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const file = (path) => fileURLToPath(new URL(path, import.meta.url))
const read = (name) => JSON.parse(readFileSync(file(`../site/spec/${name}`), 'utf8'))

export function writeSpecMarkdown() {
  const spec = read('definition.json')
  const subjects = read('subjects.json')
  const results = read('results.json')
  const sheet = read('sheet.json')
  const nameOf = (id) => subjects.find((subject) => subject.id === id).name
  const shown = (value) => (value && typeof value === 'object' ? Object.values(value).join(' / ') : value ?? '–')
  const cell = (check) => (check ? `${check.pass ? 'pass' : '**fail**'} (${shown(check.value)})` : 'n/a')
  const row = (cells) => `| ${cells.join(' | ')} |`
  const grid = (head, rows) => [row(head), row(head.map(() => '---')), ...rows.map(row)].join('\n')
  const lines = [
    `# Liquid glass spec ${spec.version}`,
    `> ${spec.summary}`,
    'For people, with live scenes: https://vaso-react.vercel.app/spec',
    '## Method',
    METHOD,
    '## Checks',
    'A check passes or fails. The ones marked *content* only apply to glass that carries text or controls.',
    ...spec.checks.map((check) =>
      [
        `### ${check.id}: ${check.title}${check.needs === 'content' ? ' (*content*)' : ''}`,
        check.requirement,
        `Measured: ${check.how}${check.threshold === undefined ? '' : ` Threshold: ${check.threshold}${check.unit === '' ? '' : check.unit === '%' ? '%' : ` ${check.unit}`}.`}`,
      ].join('\n\n'),
    ),
    '## Measurements',
    'Reported without a verdict: how strongly glass bends is a matter of style.',
    spec.measures.map((measure) => `- **${measure.title}** (${measure.id}, ${measure.unit}): ${measure.meaning}`).join('\n'),
    '## Test an implementation',
    HOW_TO,
    '## Test sheet',
    `Every kind of glass over one busy backdrop, at https://vaso-react.vercel.app/spec/sheet (${sheet.width} × ${sheet.height} px). ${sheet.why} Look at each case and say whether it is what's expected. *Known* marks what Vaso gets wrong today.`,
    grid(['Case', 'Glass', 'x, y, width, height', 'Expected', 'Known'], sheet.cases.map((item) => [item.id, `\`${item.code}\``, item.box.join(', '), item.expect, item.known ?? ''])),
    'In motion:',
    grid(['Moment', 'What happens', 'Expected', 'Known'], sheet.motion.map((moment) => [moment.id, moment.title, moment.expect, moment.known ?? ''])),
    'Pictures to compare with: `https://vaso-react.vercel.app/spec/<name>-<engine>.webp`, where `<name>` is `rest` or a moment, and `<engine>` is `chromium` or `webkit`.',
    `\`node validation/sheet.mjs --modes chromium,webkit,firefox\` takes the same pictures and compares engines case by case. It fails when a case differs by more than ${sheet.tolerance} of 255 per channel on average; that catches missing glass, not every detail, so look at the pictures too.`,
    `To test another implementation, build the same sheet with it: the backdrop is \`${sheet.backdrop}\`, each element carries \`data-spec-case="<case>"\`, their container \`data-spec-sheet\`, and the group member to press \`data-spec-press\`. Then pass the page with \`--page\`.`,
    '## Review by eye',
    'Open a scene, take a screenshot, and answer each point with yes or no and what you see. Scenes are at `https://vaso-react.vercel.app/spec/stage?glass=<glass>&backdrop=<scene>`, where `<glass>` is ' +
      `${subjects.map((subject) => `\`${subject.id}\``).join(', ')}. Drag the glass to see it move.`,
    ...spec.scenes.map((scene) => [`### ${scene.id}: ${scene.title}`, scene.look.map((point) => `- ${point}`).join('\n')].join('\n\n')),
    '## Results',
    ...subjects.map((subject) => {
      const own = results.filter((result) => result.subject === subject.id)
      return [
        `### ${nameOf(subject.id)} (\`${subject.code}\`)`,
        grid(
          ['', ...own.map((result) => `${result.engine} ${result.version}, ${result.date}`)],
          [
            ...spec.checks.map((check) => [check.id, ...own.map((result) => cell(result.checks[check.id]))]),
            ...spec.measures.map((measure) => [`${measure.title} (${measure.unit})`, ...own.map((result) => shown(result.measures[measure.id]))]),
          ],
        ),
      ].join('\n\n')
    }),
    '`refracts` lists image / canvas / CSS backdrops.',
    '## Limits',
    spec.limits.map((limit) => `- ${limit}`).join('\n'),
  ]
  writeFileSync(file('../site/public/spec.md'), `${lines.join('\n\n')}\n`)
}

const METHOD = `Screenshots of the glass over test patterns are enough to work out what it does.

1. Photograph it over pure black and pure white. Every pixel is \`gain × backdrop + offset\`, so these two give both, and with them tint, highlights and shadow can be taken out of any other shot.
2. Photograph it over a horizontal and a vertical ramp, where each gray stands for a position. The gray seen at a pixel, corrected with step 1, says which point of the backdrop that pixel shows.
3. The distance between where a pixel is and where it looks is the refraction there. Doing it for red and blue separately gives the dispersion, and a hard edge gives the blur.`

const HOW_TO = `Mark three elements on any page that shows the glass:

- \`data-spec-glass\` on the glass
- \`data-spec-backdrop\` on the element behind it, reaching at least 80 px past the glass on every side. Its children are replaced by the test patterns
- \`data-spec-content\` on the text or control on the glass, if it has any

Then, in a checkout of https://github.com/huozhi/vaso:

\`\`\`sh
pnpm install && pnpm add -D playwright
npx playwright install chromium webkit firefox
node validation/spec.mjs --page http://localhost:5173/demo --modes chromium,webkit,firefox --json
\`\`\`

It exits with 1 when a check fails. Without \`--page\` it tests Vaso on the local site (\`pnpm dev\`).`

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) writeSpecMarkdown()
