---
name: vaso
description: Add a liquid glass (refraction, dispersion, frosted) effect to React UI with the vaso component. Use for glass buttons, toolbars, pills, lenses and panels over live page content; not for plain CSS blur cards.
---

# Vaso

Use `vaso` when the user wants Apple-style liquid glass in a React app: controls,
toolbars, tab bars, lenses or panels that bend the content behind them.

Read https://vaso-react.vercel.app/llms.txt before implementing. It is the current
reference for props, defaults and browser behavior.

## Usage

- Install with `npm add vaso` and import `{ Vaso }`. It is a client component; in
  frameworks with server components, use it from a `'use client'` file.
- Wrap the content: `<Vaso variant="clear" outset={4}>…</Vaso>`. The glass
  sizes itself to its children. Without children, give it `width` and `height`
  and position it over the content it should refract.
- Leave `radius` out when the element already has a CSS radius (`rounded-full`);
  the glass follows it.
- Use `outset` to make the glass larger than the content without changing layout.
- To turn an existing button, card or component into glass without a wrapper, use
  `<Vaso asChild>` around it.
- Always set a `variant` (`clear`, `frosted`, `lens`) or a `refraction`: the default is flat
  glass with no refraction. Props next to a variant win over it. Tuning by hand, controls: refraction 1–1.5, frost 0.3–1. Lenses: 2–3. Panels:
  refraction 0.2–0.5, frost 4–8. Before 1.2 these were `depth` and `blur`. Negative refraction makes a concave lens.

## Readable text

- Text on glass over a photo or unknown content: `tone="dark"` (white text) or `tone="light"` (black text). It shades
  the glass enough for WCAG AA. For a brand color use `tint`, with some transparency, and check the contrast.

## Merging, press and light

- Glass that should merge (a button peeling off a toolbar, highlights that touch): put the `<Vaso>` pieces in one
  `<VasoGroup smooth={…}>` and move them with CSS. Don't build blob shapes by hand.
- Tactile controls: `<Vaso pressable ripple>`. Rim that follows the cursor: `light="pointer"`.
- Glass that travels (a tab pill, a draggable lens): add `elastic` instead of animating its width by hand.
- Softer or stiffer reactions to all three: `fluidity`, 0 to 2, default 1.
- Fading glass in or out (dialogs, menus, toasts): animate the `opacity` prop, not CSS `opacity`, which blanks the
  glass. The prop leaves the content alone; fade that with CSS.
- Animate position and scale with CSS transforms on a wrapper; they cost nothing. `<Vaso>` forwards `ref`.

## Make sure it shows

- Glass needs something behind it to bend: text, imagery, a gradient. Over a flat
  color it reads as a rim only; tell the user, or add a backdrop.
- An ancestor with `filter`, `opacity` < 1, `mask`, `clip-path`, `mix-blend-mode`
  or `backdrop-filter` limits what the glass can see in Chromium. Keep those off
  the glass's ancestors, or put the backdrop content inside that ancestor.
- Safari and Firefox are supported through a backdrop copy with no extra setup.

## Performance

- Dispersion costs one displacement pass per band. Use `dispersion={false}` or a
  low value on large glass, or when many glass elements are on screen.
- Keep the number of glass elements on screen modest; each is its own layer.

Use plain CSS `backdrop-filter: blur()` instead when the user only wants a frosted
blur without refraction.
