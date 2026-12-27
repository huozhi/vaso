'use client'

import { Analytics } from '@vercel/analytics/react'
import { useState } from 'react'
import { CodeBlock } from '../components/code-block'
import { SiteFooter } from '../components/site-footer'
import { SpecSheet } from '../components/spec-sheet'
import { type BackdropId, type GlassId, SpecStage } from '../components/spec-stage'
import spec from '../spec/definition.json'
import results from '../spec/results.json'
import sheet from '../spec/sheet.json'
import subjects from '../spec/subjects.json'

import '../styles/globals.css'
import '../styles/page.css'
import '../styles/studio.css'
import '../styles/spec.css'

type Check = { pass: boolean; value: unknown }
type Result = { subject: string; engine: string; version: string; date: string; checks: Record<string, Check>; measures: Record<string, number | null> }

const all = results as unknown as Result[]
const shown = (value: unknown) => (value && typeof value === 'object' ? Object.values(value).join(' / ') : String(value ?? '–'))

const MARKUP = `<div data-spec-backdrop>…</div>
<YourGlass data-spec-glass>
  <span data-spec-content>Label</span>
</YourGlass>`

const COMMAND = `node validation/spec.mjs --page http://localhost:5173/demo \\
  --modes chromium,webkit,firefox --json`

function Choice<T extends string>({ label, options, value, onChange }: { label: string; options: { id: T; name: string }[]; value: T; onChange: (value: T) => void }) {
  return (
    <div className="spec-choice" role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option.id} type="button" aria-pressed={option.id === value} onClick={() => onChange(option.id)}>
          {option.name}
        </button>
      ))}
    </div>
  )
}

function Scenes() {
  const [glass, setGlass] = useState<GlassId>('vaso-control')
  const [backdrop, setBackdrop] = useState<BackdropId>('photo')
  const scene = spec.scenes.find((scene) => scene.id === backdrop)!
  return (
    <div className="spec-scenes">
      <div>
        <SpecStage glass={glass} backdrop={backdrop} />
        <Choice<GlassId> label="Glass" value={glass} onChange={setGlass} options={subjects.map(({ id, name }) => ({ id: id as GlassId, name }))} />
        <Choice<BackdropId> label="Backdrop" value={backdrop} onChange={setBackdrop} options={spec.scenes.map(({ id, title }) => ({ id: id as BackdropId, name: title }))} />
      </div>
      <div className="spec-look">
        <h3>{scene.title}</h3>
        <ul>
          {scene.look.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
        <p>
          Drag the glass and look again. <a href={`/spec/stage?glass=${glass}&backdrop=${backdrop}`}>Open this scene on its own</a> to take a screenshot.
        </p>
      </div>
    </div>
  )
}

const ENGINES = ['Chromium', 'WebKit']

function Shots({ name, alt, width, height }: { name: string; alt: string; width: number; height: number }) {
  return (
    <div className="spec-shots">
      {ENGINES.map((engine) => (
        <figure key={engine}>
          <figcaption>{engine}</figcaption>
          <a href={`/spec/${name}-${engine.toLowerCase()}.webp`}>
            <img src={`/spec/${name}-${engine.toLowerCase()}.webp`} alt={`${alt} in ${engine}`} width={width} height={height} loading="lazy" />
          </a>
        </figure>
      ))}
    </div>
  )
}

const Known = ({ text }: { text?: string }) => (text ? <span className="spec-known">{text}</span> : null)

function Sheet() {
  return (
    <>
      <p className="spec-lead">
        Every kind of glass over one busy backdrop. {sheet.why} This one is live: press, move and close the glass, or{' '}
        <a href="/spec/sheet">open it on its own</a>.
      </p>
      <div className="spec-sheet-frame">
        <SpecSheet />
      </div>
      <dl className="spec-cases">
        {sheet.cases.map((item) => (
          <div key={item.id}>
            <dt><code>{item.code}</code></dt>
            <dd>{item.expect} <Known text={(item as { known?: string }).known} /></dd>
          </div>
        ))}
      </dl>
      <div className="spec-moment">
        <h3>The same sheet in each engine</h3>
        <p>Every case should look alike in all of them.</p>
        <Shots name="rest" alt="The test sheet" width={sheet.width} height={sheet.height} />
      </div>
      {sheet.motion.map((moment) => (
        <div className="spec-moment" key={moment.id}>
          <h3>{moment.title}</h3>
          <p>{moment.expect} <Known text={(moment as { known?: string }).known} /></p>
          <Shots name={moment.id} alt={moment.title} width={moment.crop[2]} height={moment.crop[3]} />
        </div>
      ))}
    </>
  )
}

function CheckRow({ check }: { check: (typeof spec.checks)[number] }) {
  const engines = [...new Set(all.map((result) => result.engine))]
  return (
    <article id={check.id} className="spec-check">
      <div>
        <h3>{check.title}</h3>
        <p>{check.requirement}</p>
        <p className="spec-how">
          {check.how}
          {check.threshold !== undefined && ` Threshold: ${check.threshold}${check.unit === '%' ? '%' : check.unit && ` ${check.unit}`}.`}
        </p>
      </div>
      <table>
        <thead>
          <tr>
            <th scope="col"><code>{check.id}</code></th>
            {engines.map((engine) => <th scope="col" key={engine}>{engine}</th>)}
          </tr>
        </thead>
        <tbody>
          {subjects.map((subject) => (
            <tr key={subject.id}>
              <th scope="row">{subject.name}</th>
              {engines.map((engine) => {
                const result = all.find((result) => result.subject === subject.id && result.engine === engine)?.checks[check.id]
                return (
                  <td key={engine} className={result && !result.pass ? 'spec-fail' : undefined}>
                    {result ? <>{result.pass ? 'Pass' : 'Fail'} <small>{shown(result.value)}</small></> : <small>n/a</small>}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  )
}

const title = 'Liquid glass spec — Vaso'

export default function Page() {
  return (
    <>
      <title>{title}</title>
      <meta name="description" content={spec.summary} />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={spec.summary} />
      <link rel="alternate" type="text/markdown" href="/spec.md" />

      <div className="root studio" data-theme="light">
        <div className="shell">
          <main>
            <header className="intro">
              <div>
                <a className="spec-back" href="/">Vaso</a>
                <h1>Liquid glass spec</h1>
                <p>{spec.summary}</p>
              </div>
              <a className="install" href="/spec.md">Markdown for agents</a>
            </header>

            <section id="sheet" className="studio-section">
              <h2>Test sheet</h2>
              <Sheet />
            </section>

            <section id="scenes" className="studio-section">
              <h2>One at a time</h2>
              <Scenes />
            </section>

            <section id="method" className="studio-section">
              <h2>Measure it</h2>
              <ol className="spec-method">
                <li>
                  <strong>Take the glass apart.</strong> Photograph it over pure black and pure white. Every pixel is the
                  backdrop times a gain plus an offset, so these two shots give both, and tint, highlights and shadow
                  can be taken out of any other shot.
                </li>
                <li>
                  <strong>Ask each pixel where it looks.</strong> Photograph it over a ramp where each gray stands for a
                  position. The gray at a pixel says which point of the backdrop it shows.
                </li>
                <li>
                  <strong>Compare.</strong> The distance between where a pixel is and where it looks is the refraction
                  there. A blur alone leaves it at zero. Red and blue apart give the dispersion.
                </li>
              </ol>
            </section>

            <section id="checks" className="studio-section">
              <h2>Checks</h2>
              {spec.checks.map((check) => <CheckRow key={check.id} check={check} />)}
              <p className="spec-note">
                The first check lists image, canvas and CSS backdrops. CSS blur is there to show that the spec can tell the
                difference. n/a: the glass carries no content, or the engine can't switch the setting in a test.
              </p>
            </section>

            <section id="measurements" className="studio-section">
              <h2>Measurements</h2>
              <p className="spec-lead">No verdict here. How strongly glass bends is a matter of style.</p>
              <div className="spec-scroll">
                <table className="spec-table">
                  <thead>
                    <tr>
                      <th scope="col">Glass</th>
                      <th scope="col">Engine</th>
                      {spec.measures.map((measure) => <th scope="col" key={measure.id}>{measure.title}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {all.map((result) => (
                      <tr key={result.subject + result.engine}>
                        <th scope="row">{subjects.find((subject) => subject.id === result.subject)?.name}</th>
                        <td>{result.engine} {result.version.split('.').slice(0, 2).join('.')}</td>
                        {spec.measures.map((measure) => (
                          <td key={measure.id}>{result.measures[measure.id] === null ? '–' : `${result.measures[measure.id]} ${measure.unit}`}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <dl className="spec-terms">
                {spec.measures.map((measure) => (
                  <div key={measure.id}>
                    <dt>{measure.title}</dt>
                    <dd>{measure.meaning}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section id="yours" className="studio-section">
              <h2>Test your own</h2>
              <p className="spec-lead">
                Mark the glass, what's behind it, and its label if it has one, on any page. The backdrop should reach 80 px
                past the glass on every side, and its children are replaced by the test patterns.
              </p>
              <div className="spec-codes">
                <CodeBlock filename="Your page" code={MARKUP} />
                <CodeBlock filename="In a checkout of huozhi/vaso" code={COMMAND} />
              </div>
              <p className="spec-note">
                An agent can do all of this from <a href="/spec.md">spec.md</a>: run the command, open the scenes, and
                answer the questions under Test sheet and One at a time.
              </p>
            </section>

            <section id="limits" className="studio-section">
              <h2>What it can't tell</h2>
              <ul className="spec-limits">
                {spec.limits.map((limit) => <li key={limit}>{limit}</li>)}
              </ul>
            </section>
          </main>
          <SiteFooter />
        </div>
      </div>
      <Analytics mode={process.env.NODE_ENV === 'production' ? 'production' : 'development'} />
    </>
  )
}
