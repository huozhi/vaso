# Vaso

A beautiful liquid glass distortion effect component for React that creates stunning visual magnification and warping effects.

![image](./site/opengraph-image.png)

## Installation

```bash
npm add vaso
```

<details>
<summary>Install the agent skill</summary>

```sh
npx skills add huozhi/vaso --skill vaso
```

The skill teaches compatible coding agents when and how to use Vaso. The full agent reference is at
[vaso-react.vercel.app/llms.txt](https://vaso-react.vercel.app/llms.txt).

</details>

## Quick Start

```tsx
import { Vaso } from 'vaso'

function App() {
  return (
    <Vaso variant="control" radius={16} outset={12}>
      <p>This text sits on liquid glass</p>
    </Vaso>
  )
}
```

## API Reference

### Props

| Prop | Type | Default | Range | Description |
|------|------|---------|-------|-------------|
| `variant` | `'control' \| 'panel' \| 'lens'` | - | - | A starting point for `depth`, `blur`, `dispersion` and `specular`: buttons and toolbars, cards and dialogs, or magnifiers. Any of those props wins over it |
| `children` | `React.ReactNode` | - | - | Content rendered on top of the glass, always sharp. Without children, set `width` and `height` to size the glass |
| `component` | `string \| React.ComponentType` | `'div'` | - | The element or component to render as the glass root, e.g. `'span'` for inline glass |
| `asChild` | `boolean` | `false` | - | Turn the only child into the glass instead of wrapping it in another element |
| `width` | `number` | `undefined` | - | Explicit width of the glass element (overrides child element size) |
| `height` | `number` | `undefined` | - | Explicit height of the glass element (overrides child element size) |
| `outset` | `number \| { x, y, top, right, bottom, left }` | `0` | - | Extends the glass beyond the element without affecting layout. A number applies to every side; sides take precedence over axes |
| `px` / `py` | `number` | `0` | - | **Deprecated**, use `outset={{ x, y }}` |
| `radius` | `number` | inherited | `0-∞` | Border radius of the glass. Defaults to the element's computed `border-radius`, so classes like `rounded-full` just work |
| `depth` | `number` | `0` | `-5.0 to 5.0` | Refraction strength at the bezel (negative values create a concave, compressing glass) |
| `blur` | `number` | `0.1` | `0-10` | Backdrop blur in pixels |
| `dispersion` | `number \| false` | `0.5` | `0-3.0` | Spectral (rainbow) dispersion along the refracting edge, like Figma's glass. Scales with the glass size and fades out as `depth` approaches 0 |
| `specular` | `number \| false` | `0.5` | `0-1.0` | Intensity of the specular rim highlight |
| `light` | `number \| 'pointer'` | top left | `0-360` | Where the light comes from: an angle in degrees (0 above, 90 right), or `'pointer'` to follow the cursor |
| `tint` | `string` | - | - | A color laid over the glass. Any CSS color, variables included, usually with some transparency |
| `tone` | `'light' \| 'dark'` | - | - | Shades the glass and sets the text color to match, at a contrast of 4.5:1 or more over any backdrop. `dark` is smoky glass with white text. `tint` replaces the shade, `style.color` the text color |
| `pressable` | `boolean` | `false` | - | Swell under a press or the Space and Enter keys, with a small lens forming under the finger. Settles without overshoot with reduced motion |
| `ripple` | `boolean` | `false` | - | Send a ripple through the glass from every tap. Off with reduced motion |
| `elastic` | `boolean \| number` | `false` | - | Stretch like a drop while the glass moves, whatever moves it. A number scales the effect. Off with reduced motion |
| `appear` | `boolean` | `false` | - | Grow the glass in on mount, and dissolve it while it has `data-state="closed"` (Radix) or `data-closed` (Base UI). Only fades with reduced motion |

`<Vaso>` forwards `ref` to its root element.

With `prefers-reduced-transparency`, glass that carries content stops refracting and frosts over. Glass without content
of its own, like a lens, stays clear.

### `<VasoGroup>`

Glass that merges. Every `<Vaso>` inside becomes part of one glass, and members that come close flow into each
other like drops of water. Move members however you like (CSS transitions, transforms, an animation library); the
group follows them every frame.

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `smooth` | `number` | `24` | Width of the liquid neck between members, in px. `0` joins them without blending |
| `variant`, `depth`, `blur`, `dispersion`, `specular`, `light`, `tint`, `tone` | | | As on `<Vaso>`, for the whole group (`depth` defaults to `1`) |
| `overflow` | `number` | `64` | How far past the group's box members may reach and still be glass |

Members keep their own `outset`, `radius`, `pressable`, `ripple` and `elastic`; a ripple runs on into the members it has merged with. The group's props decide how the glass looks, so the other glass props (`depth`, `blur`, `tint`, ...) belong on the group; setting them on a member logs a warning in development. In Safari and Firefox the
group refracts a copy of the backdrop, like a single `<Vaso>` does there.

### Browser Support

The refraction is rendered with an SVG filter inside `backdrop-filter`, which is currently only supported by Chromium based browsers (Chrome, Edge, Arc, Opera, ...).

Safari and Firefox don't render those, so Vaso refracts a copy of what's behind the glass instead, with no extra setup:

- It clones the nearest ancestor with visible content (text, images, video, canvas or a background), leaving out every glass layer and anything stacked above this glass.
- The clone is kept aligned every frame, so dragging, scrolling and transitions stay in sync. Videos and canvases are mirrored into it frame by frame.
- DOM changes re-clone it, swapping only once the new clone's images and videos have loaded. Style changes (themes, late stylesheets) refresh it without cloning.
- Transparent areas are filled with the color behind the content, so nothing shows through twice.

Limits: sources larger than 400 elements aren't cloned (the glass keeps its blur and rim instead), and CSS that depends on an ancestor outside the cloned element may style the copy differently. Glass far outside the viewport pauses its copy until it scrolls back near it.

## Without React: `vaso/core`

The glass itself has no framework dependency. `createGlass` turns any element into glass; the `<Vaso>` component
is a thin wrapper around it, so both behave the same, including the Safari and Firefox fallback.

```js
import { createGlass } from 'vaso/core'

const glass = createGlass(document.querySelector('.toolbar'), { depth: 1.2, blur: 0.5, outset: 4 })

glass.update({ depth: 2 }) // merges into the current options; cheap enough for every animation frame
glass.destroy() // removes everything the glass added

// Merging glass: one group, any number of members
const group = createGlassGroup(document.querySelector('.bar'), { smooth: 32, depth: 1.2 })
const member = group.add(document.querySelector('.search-button'))
member.remove()
```

Options are the props above, without `component`, `asChild` and `children`. `tone` only shades the glass here; `toneStyle(tone)`
returns the matching text styles. `createGlassGroup` works in every browser, with the same backdrop copy as `createGlass` in Safari and Firefox. The element's own content stays on top of
the glass.

## Examples

### Glass around content

The glass sizes itself to its children. `outset` lets it reach past them without moving anything.

```tsx
<Vaso radius={24} depth={1.2} blur={0.5} dispersion={0.6} outset={{ x: 8, y: 4 }}>
  <button>Share</button>
</Vaso>
```

### The element itself

`asChild` makes the glass out of your own element or component, so there's no extra wrapper to style. The child has to
take `ref`, `style` and `children`, which DOM elements and shadcn/ui components do.

```tsx
<Vaso asChild variant="control" pressable>
  <button onClick={share}>Share</button>
</Vaso>
```

### Lens with an explicit size

Without children, give the glass a size and place it over whatever it should refract.

```tsx
<div style={{ position: 'relative' }}>
  <img src="/photo.jpg" />
  <Vaso
    width={120}
    height={120}
    radius={60}
    depth={2.5}
    style={{ position: 'absolute', left: 40, top: 40 }}
  />
</div>
```

### Concave lens

A negative `depth` compresses what's behind the glass instead of magnifying it.

```tsx
<Vaso width={60} height={60} radius={30} depth={-4} dispersion={1.5} />
```

### Radius from CSS

Leave out `radius` and the glass follows the element's own `border-radius`.

```tsx
<Vaso className="rounded-full" depth={1.4} outset={4}>
  <span>Dark</span>
</Vaso>
```

### Merging glass

Members that touch melt into one shape. Here a button sits beside a bar; widen it in CSS and it flows out of it.

```tsx
<VasoGroup smooth={32} depth={1.2}>
  <Vaso className="toolbar">…</Vaso>
  <Vaso className="search-button">…</Vaso>
</VasoGroup>
```

### Press and ripple

```tsx
<Vaso pressable ripple light="pointer" radius={44} depth={1.4} blur={1.2}>
  <Player />
</Vaso>
```

### Frosted panel

A high `blur` with a bright rim reads as frosted glass. `tone` keeps the text readable whatever is behind it.

```tsx
<Vaso variant="panel" tone="dark" radius={20}>
  <div className="p-4">Settings</div>
</Vaso>
```

### Glass that moves

`elastic` glass follows its own position, so any motion stretches it.

```tsx
<Vaso elastic variant="control" style={{ transform: `translateX(${x}px)`, transition: 'transform 0.4s' }} />
```

### Dialogs and menus

`appear` grows the glass in and out. Use it instead of fading the glass element: an `opacity` below 1 on the glass or
an ancestor hides the page from it, so the glass goes blank until the fade ends.

```tsx
<Dialog.Content asChild>
  <Vaso className="dialog" variant="panel" tone="light" appear>…</Vaso>
</Dialog.Content>
```

```css
/* Radix and Base UI remove the dialog once its own CSS animation ends; this one only keeps it around that long */
.dialog[data-state='closed'], .dialog[data-closed] { animation: hold 0.3s }
@keyframes hold { to { --hold: 1 } }
```

## Development

`pnpm dev` builds the package, watches it and serves the demo site on http://localhost:3000.
[`validation/`](./validation) has browser checks for it: smoke tests, cross-browser comparisons, performance and A/B
regressions, in Chromium, WebKit and Firefox.

## License

MIT

