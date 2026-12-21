# UI prototype

Several **structurally different** variants of one screen, switchable in the
browser, so the choice is made by looking at real pages rather than
imagined ones. The variants are judged in a real browser with the
`ux-review` skill; the winner's decision goes into the spec, and its code is
rewritten properly when folded in.

## Where the variants live

- **On an existing page (default).** Render the variants on the page's own
  route, gated by a `?variant=` search parameter. Data loading, parameters
  and auth stay as they are; only the rendered subtree changes. A screen
  that would naturally sit inside an existing page is mounted there too: a
  page in context exposes design problems an empty one hides.
- **On a new route (last resort).** Only when nothing existing could host
  it. Follow the project's routing convention and put `prototype` in the
  path.

## Steps

1. **State the question and the count.** One line at the top of the switcher
   file: the screen, the route and the number of variants. Default three,
   at most five. Done when the line names all three.

2. **Draft the variants.** Each one serves the screen's purpose with the
   data it really has, in the project's own components and design system,
   exported under a clear name (`VariantA`, `VariantB`, …). Variants differ
   in layout, information hierarchy or primary action, not in colour or
   copy. Each covers its empty, loading and error states. Done when no two
   variants share a layout.

3. **Wire the switcher.** One typed switch on the route, in the project's
   framework:

   ```tsx
   const VARIANTS = { A: VariantA, B: VariantB, C: VariantC } as const;
   type VariantKey = keyof typeof VARIANTS;
   const isVariantKey = (v: string | null): v is VariantKey => v !== null && v in VARIANTS;

   const requested = params.get("variant");
   const key: VariantKey = isVariantKey(requested) ? requested : "A";
   const Variant = VARIANTS[key];
   return <><Variant {...data} /><PrototypeSwitcher keys={Object.keys(VARIANTS)} current={key} /></>;
   ```

   The switcher is a fixed bar, visibly not part of the design: previous
   and next buttons that wrap around, the current key and name, and the
   `←`/`→` keys (ignored while a text field has focus). Switching updates
   the URL through the router, so each variant has its own link. The bar
   renders only outside production builds. Done when every variant is
   reachable by link and by keyboard.

4. **Judge in a real browser.** Run the `ux-review` skill on each variant:
   real clicks through the screen's task, the decision the user must make
   there, and the measurable checks it runs (contrast, accessibility).
   Done when each variant has findings and one is chosen, or a combination
   ("the header of B with the list of C") is written down.

5. **Capture and clean up.** Record the verdict and why, as the skill
   describes. Main gets the winning design, rewritten to the repo's
   standards with tests; the variants and the switcher stay on the
   `prototype/` branch. Done when main holds no variant or switcher code.

Variants are read-only: any mutation goes to a stub, because the question is
the screen, not the backend.
