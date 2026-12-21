# @acharapakha/contrast

The WCAG 2.x contrast ratio of a foreground colour on a background colour, with
AA and AAA pass/fail for normal text, large text and UI components. It needs no
browser: it reads colours as text and does the arithmetic, so the same input
always gives the same result.

```bash
npx -y @acharapakha/contrast@0.1.0 '#777' '#fff'           # normal text
npx -y @acharapakha/contrast@0.1.0 '#777' '#fff' --large   # large text
npx -y @acharapakha/contrast@0.1.0 '#93a1a1' '#073642' --ui # UI component, graphic, focus ring
npx -y @acharapakha/contrast@0.1.0 --pairs pairs.json      # many pairs, one gate
```

```
#777 on #fff: 4.47:1 (normal text)
  AA  FAIL (needs 4.5:1)
  AAA FAIL (needs 7:1)
```

| Kind                                                          | AA    | AAA   | WCAG 2.2     |
| ------------------------------------------------------------- | ----- | ----- | ------------ |
| normal text (default)                                         | 4.5:1 | 7:1   | 1.4.3, 1.4.6 |
| `--large`: at least 18pt (24px), or 14pt bold (about 18.67px) | 3:1   | 4.5:1 | 1.4.3, 1.4.6 |
| `--ui`: UI components and graphics                            | 3:1   | none  | 1.4.11       |

**Colours:** hex with 3, 4, 6 or 8 digits (the `#` is optional, which helps in
shells where `#` starts a comment), `rgb()`/`rgba()` and `hsl()`/`hsla()` in the
comma or the space-and-slash syntax. Named colours, `oklch()`, `color()` and
hue units other than degrees fail with a reason; convert them first (a
browser's `getComputedStyle` gives `rgb()`).

**Alpha:** a translucent foreground is composited over the background. A
translucent background is composited over white, and the output says so,
because the real backdrop may differ: check against it when you know it.

**Ratio:** verdicts use the exact ratio, never a rounded one. The displayed
ratio is truncated to two decimals, as axe-core reports it, so a ratio that
misses a threshold never displays as meeting it: #777 on white is 4.478…, shown
as 4.47, and 4.4987 shows as 4.49, not 4.50.
Luminance follows the WCAG 2.2 definition (sRGB, 0.04045 threshold).

**`--pairs <file.json>`:** a JSON array of
`{"fg": "...", "bg": "...", "kind": "text" | "large" | "ui", "label": "..."}`
(`kind` defaults to `text`; unknown keys are an error). Every pair is reported.

**`--format json`:** the compared colours after compositing, the displayed and
exact ratio, the AA and AAA thresholds and verdicts, and notes.

**Exit codes:** 0 if every pair passes AA, 1 if any fails AA, 2 on bad input
(the reason goes to stderr).

Used by the `ux-review` skill in [acharapakha/skills](https://github.com/acharapakha/skills). MIT.
