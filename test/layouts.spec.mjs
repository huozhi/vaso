// Glass over pages built in all kinds of ways, each against a flat picture of itself (see flat.mjs). When a page looks
// wrong through the glass, add how it's built to PAGES

import { test } from '@playwright/test'
import { expectFlat } from './flat.mjs'

// What's behind the glass, or [that, options]:
//   scroll, inner   how far the window, or the element `.s`, is scrolled before the glass is added
//   later           how far `.s` is scrolled afterwards
//   before, run     runs in the page before the glass is added, or afterwards
//   known           a bug that's still there in Safari. The test is then expected to fail, and complains once it
//                   passes: take the mark out with the fix
const G = '<div id="glass"></div>'
const F = '<div id="glass" style="position:fixed"></div>'
const fill = 'background:linear-gradient(120deg,#8cf,#fc8 60%,#c4f)'
const T = 'font:700 60px/1.1 Arial;margin:0'
const words = `<p style="${T};color:#fff">Glass <span style="color:#c00">over</span> words and <span style="color:#060">more</span></p>`
const box = (inner, css = '') => `<div style="position:relative;height:400px;overflow:hidden;${fill};${css}">${inner}${G}</div>`
const PAGES = {
  'floating bar': `<header style="position:fixed;inset:0 0 auto">${G}</header><main><section>${words.repeat(4).replaceAll('style="', 'style="background:#036;')}</section></main>`,
  'floating bar with a logo': `<header style="position:fixed;inset:0 0 auto">${G}<b>Logo</b></header><main><section>${words.repeat(4).replaceAll('style="', 'style="background:#036;')}</section></main>`,
  'words beside the glass': `<div>A word${G}</div><section>${words.repeat(3).replaceAll('style="', 'style="background:#036;')}</section>`,
  'glass in a grid cell': `<div style="display:grid;grid-template-columns:1fr 1fr"><div>Menu${G}</div><div>${words.repeat(3).replaceAll('style="', 'style="background:#036;')}</div></div>`,
  'margin in a scaled box': `<div style="transform:scale(.8)"><div style="margin:30px 13px;width:252px;height:187px;${fill}"></div></div>${G}`,
  'glass past the edge of its card': `<div style="height:180px;background:#fd6">A card${G}</div>${words.repeat(3).replaceAll('style="', 'style="background:#036;')}`,
  'above the glass, still taking up room': `<div style="position:relative;z-index:9;height:60px;background:#fd6"></div>${words.repeat(3).replaceAll('style="', 'style="background:#036;')}${G}`,
  'higher z-index, in a lower layer': `<header style="position:fixed;inset:0 0 auto;z-index:2">${G}</header><main style="position:relative;z-index:1"><div style="position:relative;z-index:50">${words.repeat(3).replaceAll('style="', 'style="background:#036;')}</div></main>`,
  'transformed content after the glass': `<div style="isolation:isolate">${G}</div><div style="position:relative;z-index:-1">${words.repeat(3).replaceAll('style="', 'style="background:#036;')}</div>`,
  'glass in something faded': `<div style="height:400px;opacity:.6;${fill}">${words.repeat(3)}${G}</div>`,
  'percentage of an automatic height': `<main><div style="position:relative;top:20%;height:120px;${fill}">${words}</div>${words.repeat(3).replaceAll('style="', 'style="background:#036;')}</main>${G}`,
  'glass moved off its card': [`<div style="position:relative;width:460px;height:270px;background:#fd6">${G}</div>${words.repeat(3).replaceAll('style="', 'style="background:#036;')}`, { run: () => { document.getElementById('glass').style.top = '330px' } }],
  'placed in an ancestor with a filter': `<div style="height:60px"></div><div style="width:500px;height:300px;filter:drop-shadow(0 0 0 #000)"><div style="position:absolute;right:0;bottom:0;width:50%;height:60%;${fill}"></div>${G}</div>${words}`,
  'sticky content under later content': `<div style="position:sticky;top:0;height:150px;background:#fd6"><div style="position:relative;z-index:3;height:170px;width:300px;background:#c4f"></div></div><div style="position:relative;margin-top:-40px;height:200px;${fill}">${words}</div>${G}`,
  'body with a color': `<style>body{background:#fd6;min-height:100vh}</style>${words}${G}`,
  'plain box': box(words.repeat(3)),
  'body, colors': `<div style="height:500px;${fill}">${words.repeat(3)}</div>${G}`,
  'body, absolute': `<div style="position:absolute;inset:0;${fill}">${words.repeat(3)}</div>${G}`,
  'body, margin': `<h1 style="${T};margin:70px 0;color:#c00">Margin</h1><div style="height:400px;${fill}">${words}</div>${G}`,
  'fixed background': [`<div style="position:fixed;inset:0;${fill}"></div><div style="position:relative;height:1600px">${words.repeat(9)}</div>${F}`, { scroll: 130 }],
  'id': `<style>#a{height:400px;${fill}}#a p{color:#c00!important}</style><main style="position:relative"><div id="a">${words.repeat(3)}</div>${G}</main>`,
  'body > child': `<style>body>.a{height:420px;color:#c00;${fill}}body>.a b{${T};display:block}</style><div class="a"><b>One two three</b><b>One two three</b><b>One two three</b></div>${G}`,
  'body::before': `<style>body::before{content:"";position:absolute;inset:0 0 100px 0;${fill}}</style><div style="position:relative">${words.repeat(3)}</div>${G}`,
  'body::before, fixed': [`<style>body::before{content:"";position:fixed;inset:-40px;transform:rotate(4deg);z-index:-1;${fill}}</style><div style="position:relative;height:1600px">${words.repeat(9)}</div>${F}`, { scroll: 130 }],
  'body::after, words': `<style>body::after{content:"After words";position:absolute;left:60px;top:120px;padding:10px;${T};color:#c00;background:#fd6}</style><div style="height:400px;${fill}">${words}</div>${G}`,
  'glass in a scroller': [`<div class="s" style="position:relative;height:500px;overflow:auto;${fill}"><div id="glass" style="position:sticky;top:60px;left:100px"></div>${words.repeat(20)}</div>`, { later: 300 }],
  'glass over a far scroll': [`<div style="position:relative;height:400px"><div class="s" style="height:400px;overflow:auto;${fill}">${Array.from({ length: 40 }, (_, i) => `<p style="${T};color:#fff">Line ${i} of many</p>`).join('')}</div>${G}</div>`, { later: 1500 }],
  'scroller in a scroller': [`<div style="position:relative;height:400px;overflow:auto"><div class="s" style="height:350px;overflow:auto;${fill}">${words.repeat(9)}</div><p style="${T}">After</p><p style="${T}">After</p>${G}</div>`, { later: 90 }],
  'dark by body class': [`<style>.dark .t{background:#012;color:#fd6}body.dark>section>.u{color:#c00}</style><section style="position:relative"><div class="t" style="${T};height:200px">Dark by class Dark by class</div><div class="u" style="${T};height:200px;background:#8cf">Dark by class Dark by class</div>${G}</section>`, { run: () => { document.body.className = 'dark' } }],
  'gaps between': `<style>.g>:not(:last-child){margin-bottom:30px}.g>p+p{border-top:8px solid #036}</style><section class="g" style="position:relative;height:400px;${fill}">${words.repeat(3)}${G}</section>`,
  'has': `<style>section:has(>p) p{color:#036!important;background:#fd6}</style><section style="position:relative;height:400px;${fill}">${words.repeat(3)}${G}</section>`,
  'layers and media': `<style>@layer a,b;@layer b{main>section>p{color:#060!important}}@layer a{main>section>p{background:#036;color:#c00}}@media (max-width:10px){main>section>p{display:none}}</style><main><section style="position:relative;height:400px;${fill}">${words.repeat(3)}${G}</section></main>`,
  'zoomed page': `<div style="zoom:1.25;position:relative;height:320px;${fill}">${words.repeat(3)}</div>${G}`,
  'body, nested css': `<style>body{&>.a{height:420px;${fill}}}</style><div class="a">${words.repeat(3)}</div>${G}`,
  'main > section > p': `<style>main>section>p{color:#060!important;background:#fd6}</style><main><section style="position:relative;height:400px;${fill}">${words.repeat(3)}${G}</section></main>`,
  'nth-child': `<style>.n p:nth-child(even){background:#036}.n p:last-child{background:#630}</style><div class="n" style="position:relative;height:400px;${fill}">${G}${words.repeat(4)}</div>`,
  'nth-child source': `<style>.n>div:nth-child(2){background:#036}</style><div class="n"><div>x</div><div style="position:relative;height:400px">${words.repeat(3)}${G}</div></div>`,
  'adjacent sibling': `<style>#glass+p,.k~p{color:#036!important;background:#fd6}</style><div style="position:relative;height:400px;${fill}">${G}${words.repeat(3)}</div>`,
  'scrolled box': [`<div style="position:relative;height:400px"><div class="s" style="height:400px;overflow:auto;${fill}">${words.repeat(20)}</div>${G}</div>`, { inner: 333 }],
  'scrolled later': [`<div style="position:relative;height:400px"><div class="s" style="height:400px;overflow:auto;${fill}">${words.repeat(20)}</div>${G}</div>`, { later: 222 }],
  'carousel': [`<div style="position:relative;height:400px"><div class="s" style="height:400px;overflow:hidden;${fill}">${words.repeat(20)}</div>${G}</div>`, { later: 222 }],
  'glass in flow': `<section style="background:#eee;padding:20px"><p style="${T}">Above it</p><div id="glass" style="position:relative;left:0;top:0"></div><p style="${T};background:#8cf">Below it</p><p style="${T}">Below it</p></section>`,
  'glass in a line': `<section style="background:#cde;padding:70px 20px;font:40px/1.2 Arial">Some text <button id="glass" style="position:relative;left:0;top:0;width:auto;height:auto;font:30px Arial;padding:20px 50px;border:0;background:none">Go</button> goes on<p style="${T};background:#fd6">Below it</p></section>`,
  'typed text': [box(`<input value="old" style="${T};width:700px"><br><textarea style="${T};width:700px;height:200px">old</textarea>`), { run: () => { document.querySelector('input').value = 'typed text here'; document.querySelector('textarea').value = 'typed text here\ntyped text here' } }],
  'select': [box(`<br><br><select style="${T};width:700px"><option>First one<option>Second choice</select>`), { run: () => { document.querySelector('select').selectedIndex = 1 } }],
  'checks': [box(`<style>input{appearance:none;width:200px;height:200px;background:#fff}input:checked{background:#c00}</style><input type="checkbox"><input type="radio" name="r" checked><input type="radio" name="r"><input type="checkbox">`), { run: () => { document.querySelectorAll('input')[0].click(); document.querySelectorAll('input')[2].click() } }],
  'details': box(`<details open name="d" style="${T}"><summary>Open</summary>${words.repeat(2)}</details><details name="d"><summary>Closed</summary>${words}</details>`),
  'table': box(`<table style="${T};width:100%;border-collapse:collapse">${'<tr><td style="border:4px solid #036">One<td style="background:#fd6">Two<td>Three'.repeat(5)}</table>`),
  'columns': box(`<div style="columns:3;font:22px Arial">${'Some words that fill the columns of this page. '.repeat(24)}</div>`),
  'sticky header': [`<div style="${fill}"><header style="position:sticky;top:0;background:#036;color:#fff;${T};padding:20px">Sticky head</header>${words.repeat(20)}</div>${F}`, { scroll: 260 }],
  'svg with ids': box(`<svg width="800" height="400"><defs><linearGradient id="g1"><stop stop-color="#c00"/><stop offset="1" stop-color="#06c"/></linearGradient><circle id="c1" r="60"/></defs><rect width="800" height="200" fill="url(#g1)"/><use href="#c1" x="260" y="200" fill="#fd6"/></svg>`),
  'text gradient': box(`<h1 style="font:900 130px/1 Arial;margin:60px 0 0;background:linear-gradient(90deg,#c00,#06c);background-clip:text;-webkit-background-clip:text;color:transparent">Gradient</h1>`),
  'blend and opacity': box(`<div style="mix-blend-mode:multiply;background:#fd6;height:150px"></div><div style="opacity:.5;background:#036;height:150px">${words}</div>`),
  'transformed content': box(`<div style="transform:rotate(-8deg) scale(1.2);background:#036">${words.repeat(2)}</div>`),
  'transformed page': `<div style="transform:scale(.8);transform-origin:0 0;position:relative;height:500px;${fill}">${words.repeat(4)}</div>${G}`,
  'all scaled': box(words.repeat(3), 'transform:scale(.8);transform-origin:0 0'),
  'css variables': `<style>:root{--a:#c00}section{--a:#060}.v{color:var(--a)}</style><section style="position:relative;height:400px;${fill}"><p class="v" style="${T}">Variable color here</p><p class="v" style="${T}">Variable color here</p><p class="v" style="${T}">Variable color here</p>${G}</section>`,
  'container query': `<style>.c{container-type:inline-size}@container (min-width:700px){.q{color:#c00;font-size:8cqw!important}}</style><section class="c" style="position:relative;height:400px;${fill}"><p class="q" style="${T}">Container here</p><p class="q" style="${T}">Container here</p>${G}</section>`,
  'container around': `<style>.c{container-type:inline-size}@container (min-width:700px){.q{color:#c00;font-size:8cqw!important}}</style><div class="c"><section style="position:relative;height:400px;${fill}"><p class="q" style="${T}">Container here</p><p class="q" style="${T}">Container here</p>${G}</section></div>`,
  'counters': box(`<style>.l p{counter-increment:n}.l p::before{content:counter(n) ". "}</style><div class="l">${words.repeat(3)}</div>`),
  'viewport units': `<div style="height:80vh;font:700 9vw/1.1 Arial;color:#fff;${fill}">Viewport units here and more of it</div>${G}`,
  'right to left': `<div dir="rtl" style="position:relative;height:400px;${fill}">${words.repeat(3)}${G}</div>`,
  'dark by class': [`<style>.dark .t{background:#012;color:#fd6}</style><section style="position:relative"><div class="t" style="${T};height:400px">Dark by class Dark by class Dark by class</div>${G}</section>`, { run: () => { document.documentElement.className = 'dark' } }],
  'shadow dom': [box('<div class="host" style="height:300px"></div>'), { before: () => { document.querySelector('.host').attachShadow({ mode: 'open' }).innerHTML = '<p style="font:700 60px Arial;color:#c00;background:#fd6">Shadow content here and here</p>' } }],
  'shadow dom that changes': [box('<div class="host" style="height:300px"><i>Slotted</i></div>'), { before: () => { document.querySelector('.host').attachShadow({ mode: 'open' }).innerHTML = '<style>p{font:700 60px Arial;color:#c00}.on{background:#fd6}</style><p>Shadow content</p><section></section><slot></slot>'; document.querySelector('.host').shadowRoot.querySelector('section').attachShadow({ mode: 'open' }).innerHTML = '<b style="font:700 50px Arial">Nested here</b>' }, run: () => { document.querySelector('.host').shadowRoot.querySelector('p').className = 'on' } }],
  'custom element': [box('<my-card title="Card" style="display:block;height:300px"></my-card>'), { before: () => { customElements.define('my-card', class extends HTMLElement { connectedCallback() { this.attachShadow({ mode: 'open' }).innerHTML = `<p style="font:700 60px Arial;color:#c00;background:#fd6">${this.title} content here</p>` } }) } }],
}

for (const [name, page] of Object.entries(PAGES)) {
  const [html, { known, ...options } = {}] = [page].flat()
  test(name, async ({ page, browserName }) => {
    test.fail(browserName === 'webkit' && !!known, known)
    await expectFlat(page, html, options)
  })
}
