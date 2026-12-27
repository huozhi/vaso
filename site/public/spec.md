# Liquid glass spec 0.1

> What a liquid glass has to do on the web, and how to check it from pixels alone. It never looks inside an implementation, so it works on any of them.

For people, with live scenes: https://vaso-react.vercel.app/spec

## Method

Screenshots of the glass over test patterns are enough to work out what it does.

1. Photograph it over pure black and pure white. Every pixel is `gain × backdrop + offset`, so these two give both, and with them tint, highlights and shadow can be taken out of any other shot.
2. Photograph it over a horizontal and a vertical ramp, where each gray stands for a position. The gray seen at a pixel, corrected with step 1, says which point of the backdrop that pixel shows.
3. The distance between where a pixel is and where it looks is the refraction there. Doing it for red and blue separately gives the dispersion, and a hard edge gives the blur.

## Checks

A check passes or fails. The ones marked *content* only apply to glass that carries text or controls.

### refracts: Bends what is behind it

Near its rim, the glass shows a different part of the backdrop than a plain pane would. A blur is not refraction. It has to hold for image, canvas and CSS backdrops, in every engine.

Measured: Decode which point of the backdrop each rim pixel shows. The 90th percentile shift must reach the threshold on all three backdrops. Threshold: 3 px.

### follows: Stays in step with the backdrop

When the page behind the glass moves, the glass shows the new place. Implementations that refract a copy of the page fail this when the copy goes stale.

Measured: Move the backdrop 40 px and decode the middle of the glass again. It must have moved 40 px, within the threshold. Threshold: 2.5 px.

### single: Keeps one of everything

A control behind the glass exists once for the keyboard and for assistive technology, however many copies are drawn.

Measured: Put a button in the backdrop and count the ones that are exposed or can be tabbed to. There must be one. Threshold: 1.

### sharp: Leaves its content alone (*content*)

Text and icons on the glass are neither blurred nor bent.

Measured: Draw 2 px black and white bars as content. Every bar must come back within the threshold of pure black or white. Threshold: 12 / 255.

### clickable: Lets clicks reach its content (*content*)

No layer of the glass sits between the pointer and a control on it.

Measured: The element under the middle of the content must be the content.

### legible: Keeps its text readable over anything (*content*)

Text on the glass keeps the WCAG AA contrast over the worst backdrop there is for it, not just the one in the demo.

Measured: Measure the glass over pure black and pure white, and take the lower contrast with the content's text color. Threshold: 4.5 : 1.

### calm: Respects reduced transparency (*content*)

With prefers-reduced-transparency, detail behind glass that carries content no longer shows through.

Measured: With the setting on, put 8 px black and white stripes behind the glass. At most this share of their contrast may be left. Threshold: 15%.

## Measurements

Reported without a verdict: how strongly glass bends is a matter of style.

- **Rim shift** (rim, px): How far light is bent at the rim. Around 1 px is noise: no refraction.
- **Centre shift** (centre, px): How far the flat middle moves the backdrop. Near 0 keeps what is behind it in place.
- **Dispersion** (dispersion, px): How far red and blue come apart at the rim.
- **Blur** (blur, px): Standard deviation of the frost in the middle.
- **Asymmetry** (asymmetry, px): How much the left half bends differently from the right.

## Test an implementation

Mark three elements on any page that shows the glass:

- `data-spec-glass` on the glass
- `data-spec-backdrop` on the element behind it, reaching at least 80 px past the glass on every side. Its children are replaced by the test patterns
- `data-spec-content` on the text or control on the glass, if it has any

Then, in a checkout of https://github.com/huozhi/vaso:

```sh
pnpm install && pnpm add -D playwright
npx playwright install chromium webkit firefox
node validation/spec.mjs --page http://localhost:5173/demo --modes chromium,webkit,firefox --json
```

It exits with 1 when a check fails. Without `--page` it tests Vaso on the local site (`pnpm dev`).

## Test sheet

Every kind of glass over one busy backdrop, at https://vaso-react.vercel.app/spec/sheet (900 × 620 px). Stripes show every bend, and the colors under them show blur, tint and misplaced copies. Look at each case and say whether it is what's expected. *Known* marks what Vaso gets wrong today.

| Case | Glass | x, y, width, height | Expected | Known |
| --- | --- | --- | --- | --- |
| control | `variant="control"` | 20, 20, 200, 50 | Stripes stay sharp in the middle and bend at the rim. The label is sharp. |  |
| panel | `variant="panel"` | 240, 20, 200, 120 | Stripes melt into soft color, with no trace of them in the middle. The label is sharp. |  |
| lens-percent | `variant="lens", border-radius: 50%` | 460, 20, 120, 120 | Stripes wrap around the rim of a ball, evenly on all sides. |  |
| lens-pixels | `variant="lens", border-radius: 60px` | 600, 20, 120, 120 | The same ball as its neighbor: both radii describe the same circle. |  |
| tint | `tint="rgb(0 90 255 / 0.35)"` | 20, 160, 200, 50 | Blue all the way to the rim, with the stripes still visible through it. |  |
| tone-dark | `tone="dark"` | 240, 160, 200, 50 | Smoky glass, white label. |  |
| tone-light | `tone="light"` | 460, 160, 200, 50 | Milky glass, black label. |  |
| as-child | `asChild around a <button>` | 20, 240, 200, 50 | One button, with nothing drawn over its label and no browser button style. |  |
| own-box | `its own background and border` | 240, 240, 200, 50 | The red background and the green border belong to the glass and bend with it. No second outline next to the border. | Fails in both engines: the glass is placed inside the border but sized with it, so it hangs over to the right and below. |
| button | `component="button"` | 460, 240, 200, 50 | The same as the asChild button. A gray box means a button is nested in a button. |  |
| group-tint | `<VasoGroup tint>` | 20, 330, 228, 60 | Two shapes joined by a smooth neck, in one even tint, with a rim that follows the outline. |  |
| group-dark | `<VasoGroup tone="dark">` | 340, 330, 228, 60 | The same shape, smoky, with a white label. |  |
| elastic | `elastic` | 20, 430, 110, 52 | At rest, an ordinary pill. |  |
| appear | `appear` | 20, 520, 200, 60 | Open, an ordinary glass. |  |

In motion:

| Moment | What happens | Expected | Known |
| --- | --- | --- | --- |
| moving | elastic, on its way right | The pill trails to the left, and is a little thinner than at rest. The stripes and colors inside match the ones right outside. | Fails in WebKit: during a CSS transition the picture inside lags behind the glass. It is exaggerated here by a slow, software-rendered browser, and not measured in Safari yet. |
| pressed | group member, held down | The pressed half is slightly larger, with a small lens under the finger. The neck holds. |  |
| ripple | group member, just tapped | The stripes wobble slightly in a ring around the tap. The glass never flashes or disappears. |  |
| closed | appear, closed | The glass is gone without a trace: no rim, no shadow. Its content is the page's to hide. |  |

Pictures to compare with: `https://vaso-react.vercel.app/spec/<name>-<engine>.webp`, where `<name>` is `rest` or a moment, and `<engine>` is `chromium` or `webkit`.

`node validation/sheet.mjs --modes chromium,webkit,firefox` takes the same pictures and compares engines case by case. It fails when a case differs by more than 8 of 255 per channel on average; that catches missing glass, not every detail, so look at the pictures too.

To test another implementation, build the same sheet with it: the backdrop is `repeating-linear-gradient(45deg, #0003 0 10px, #fff3 10px 20px), conic-gradient(from 20deg at 30% 40%, #07c, #fd8, #e54, #4b7, #07c)`, each element carries `data-spec-case="<case>"`, their container `data-spec-sheet`, and the group member to press `data-spec-press`. Then pass the page with `--page`.

## Review by eye

Open a scene, take a screenshot, and answer each point with yes or no and what you see. Scenes are at `https://vaso-react.vercel.app/spec/stage?glass=<glass>&backdrop=<scene>`, where `<glass>` is `vaso-control`, `vaso-lens`, `css-blur`. Drag the glass to see it move.

### photo: Photo

- The rim reads as a thick, curved edge, not as an outline.
- Corners bend as smoothly as the sides, without seams.
- Colors split only at the rim, and never into separate ghost images.

### text: Text

- Lines behind the middle stay where they are and stay readable if the glass is clear.
- No letter shows twice.
- The label on the glass doesn't fight with the text behind it.

### stripes: Fine stripes

- Lines curve near the rim and stay unbroken.
- No tearing, blocks or shimmer.

### edge: Light meets dark

- The label is readable on both halves.
- The rim is visible on both halves.

### flat: Flat color

- The glass is still recognizable by its rim and shadow.
- It adds no color of its own unless it is tinted.

### ramp: Ramp

- This is what the measurement reads: each gray stands for a position.
- Grays that bend at the rim are refraction. An even ramp is a plain pane.

## Results

### Vaso, dark control (`<Vaso variant="control" tone="dark">`)

|  | Chromium 159.0.8154.112, 2026-12-27 | WebKit GTK 2.52.6, 2026-12-27 |
| --- | --- | --- |
| refracts | pass (5.1 / 5.1 / 5.3) | pass (4.7 / 4.7 / 4.7) |
| follows | pass (0.4) | pass (0) |
| single | pass (1) | pass (1) |
| sharp | pass (0) | pass (0) |
| clickable | pass (content) | pass (content) |
| legible | pass (5) | pass (5) |
| calm | pass (2) | n/a |
| Rim shift (px) | 5.1 | 4.7 |
| Centre shift (px) | 1.8 | 1.2 |
| Dispersion (px) | 5.3 | 1.8 |
| Blur (px) | 0 | 0.5 |
| Asymmetry (px) | 0.3 | 0 |

### Vaso, lens (`<Vaso variant="lens">`)

|  | Chromium 159.0.8154.112, 2026-12-27 | WebKit GTK 2.52.6, 2026-12-27 |
| --- | --- | --- |
| refracts | pass (10.8 / 10.8 / 10.6) | pass (9.7 / 9.7 / 9.7) |
| follows | pass (0.1) | pass (0.1) |
| single | pass (1) | pass (1) |
| sharp | n/a | n/a |
| clickable | n/a | n/a |
| legible | n/a | n/a |
| calm | n/a | n/a |
| Rim shift (px) | 10.8 | 9.7 |
| Centre shift (px) | 1.5 | 1 |
| Dispersion (px) | 3.8 | 1.6 |
| Blur (px) | 0 | 0 |
| Asymmetry (px) | 0.3 | 0 |

### CSS blur, for comparison (`backdrop-filter: blur(4px)`)

|  | Chromium 159.0.8154.112, 2026-12-27 | WebKit GTK 2.52.6, 2026-12-27 |
| --- | --- | --- |
| refracts | **fail** (1.5 / 1.5 / 1.6) | **fail** (1.1 / 1.1 / 1.1) |
| follows | pass (0) | pass (0.1) |
| single | pass (1) | pass (1) |
| sharp | pass (0) | pass (0) |
| clickable | pass (content) | pass (content) |
| legible | **fail** (1.4) | **fail** (1.4) |
| calm | **fail** (29) | n/a |
| Rim shift (px) | 1.5 | 1.1 |
| Centre shift (px) | 0.9 | 0.5 |
| Dispersion (px) | 0 | 0 |
| Blur (px) | 4.1 | 3.6 |
| Asymmetry (px) | 0.5 | 0 |

`refracts` lists image / canvas / CSS backdrops.

## Limits

- It says whether glass works, not whether it is beautiful. That is what the scenes are for, best judged side by side without knowing which is which.
- Positions are decoded from 8-bit grays, so shifts are accurate to about 1 px.
- WebKit results come from its Linux build (WebKitGTK), which shares Safari's engine but isn't Safari. Firefox hasn't been recorded yet.
- Video backdrops, motion, touch and frame rate aren't covered yet. Check those by hand on a real phone.
