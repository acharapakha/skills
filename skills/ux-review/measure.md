# Measuring a page

How to drive the browser for the `ux-review` skill, and how to measure. Pins
are exact versions. When you set up a project, check each tool's latest
release and bump the pin if it is newer.

## Run folder

Each run gets its own folder inside the project:
`.ux-review/<YYYYMMDD>-<slug>/`. It holds `report.md`, `shots/` and
`measures/`. Add `.ux-review/` to the project's `.gitignore`. Playwright MCP
writes files only inside the workspace root, so keep the folder under the
project root.

Name screenshots `shots/<screen>-<width>-<state>.png`, for example
`shots/orders-375-empty.png`. Save snippet output with `browser_evaluate`'s
`filename` parameter, for example `measures/axe-1440.json`.

## Profile per project

Each project gets its own browser profile. A persistent profile can be used
by only one browser instance at a time, so Playwright and DevTools each get
their own.

```bash
# Once per machine: axe-core, injected into every page by Playwright MCP.
npm install --prefix ~/.cache/ux-review axe-core@4.14.1

# Once per project, from its root: register the driver. Local scope, the
# default, keeps it to this project.
claude mcp add ux-<project> -- npx -y @playwright/mcp@0.0.88 --headless \
  --user-data-dir ~/.cache/ux-review/profiles/<project> \
  --init-script ~/.cache/ux-review/node_modules/axe-core/axe.min.js
```

- **Headed for sign-in:** drop `--headless` while the run is in
  `waiting-for-sign-in`, so the human has a window to sign in.
- **Clean each session:** use `--isolated --storage-state <file>` instead of
  `--user-data-dir`. The profile stays in memory and loads its cookies from
  the file.
- **Docker:** `mcr.microsoft.com/playwright/mcp` gives more isolation, but
  runs headless Chromium only.

Tools used:

- `browser_navigate`, `browser_snapshot` (with `boxes: true` for geometry),
  `browser_click`, `browser_type` and `browser_press_key`
- `browser_resize`, `browser_emulate_media`, `browser_take_screenshot`
- `browser_evaluate` (`function` plus `filename`)
- `browser_console_messages` and `browser_network_requests`

## Chrome DevTools MCP (performance, Lighthouse in a session)

```bash
claude mcp add ux-<project>-devtools -- npx -y chrome-devtools-mcp@1.17.0 \
  --no-usage-statistics --no-performance-crux --headless \
  --user-data-dir ~/.cache/ux-review/profiles/<project>-devtools
```

Both privacy flags are required. Without them, Google receives usage
statistics and trace URLs (sent to CrUX).

- **Load:** navigate with `navigate_page`, then call `performance_start_trace`
  with `reload: true, autoStop: true`. Read LCP and CLS from the summary.
  Call `performance_analyze_insight` for each insight the summary lists.
- **Interaction (INP):** start a trace with `reload: false`, perform the
  slowest step of the task, then call `performance_stop_trace`.
- **Lighthouse on a signed-in page:** `lighthouse_audit` with `mode:
  "snapshot"` audits the page as it is. It covers accessibility,
  best-practices and SEO, but not performance.
- **Throttling:** `emulate` with `cpuThrottlingRate: 4` and `networkConditions:
  "Slow 4G"` approximates a mid-range phone.

## Lighthouse CLI (pages without sign-in)

```bash
npx -y lighthouse@13.9.1 <url> --only-categories=accessibility,best-practices \
  --output=json --output-path=.ux-review/<run>/measures/lighthouse-a11y.json \
  --chrome-flags="--headless=new" --no-enable-error-reporting --quiet
npx -y lighthouse@13.9.1 <url> --only-categories=performance \
  --output=json --output-path=.ux-review/<run>/measures/lighthouse-perf-1.json \
  --chrome-flags="--headless=new" --no-enable-error-reporting --quiet
jq '.categories | map_values(.score)' <report.json>
jq '[.audits[] | select(.score != null and .score < 1) | {id, title, displayValue}]' <report.json>
```

- **Performance:** run it on its own, because it is throttled. Scores vary
  between runs, so when a score decides something, run it 5 times and report
  the median (Lighthouse's variability guide).
- **Error reporting:** `--no-enable-error-reporting` stops the first-run
  prompt and sends nothing.

## In-page snippets

Pass each snippet as `browser_evaluate`'s `function`, and save the output
with `filename`. They read the page and change nothing, except that the
focus snippet moves focus.

### axe-core (WCAG 2.0 to 2.2 A and AA, plus best practices)

You must name the WCAG 2.2 tag. axe-core leaves its 2.2 rules, such as
`target-size`, off by default.

```js
async () => {
  const r = await axe.run(document, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] },
    resultTypes: ["violations", "incomplete"],
  });
  const brief = (list) =>
    list.map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      helpUrl: v.helpUrl,
      count: v.nodes.length,
      nodes: v.nodes.slice(0, 10).map((n) => ({ target: n.target.join(" "), summary: n.failureSummary })),
    }));
  return {
    url: location.href,
    axe: r.testEngine.version,
    violations: brief(r.violations),
    incomplete: brief(r.incomplete),
  };
};
```

`incomplete` items are the ones axe could not decide. Judge each one.

### Sideways scroll (run at 375 and 320)

```js
() => {
  const vw = document.documentElement.clientWidth;
  const name = (el) =>
    el.tagName.toLowerCase() + (el.id ? `#${el.id}` : "") + [...el.classList].map((c) => `.${c}`).join("");
  const offenders = [...document.querySelectorAll("body *")]
    .map((el) => ({ el, r: el.getBoundingClientRect() }))
    .filter(({ r }) => r.width > 0 && (r.right > vw + 1 || r.left < -1))
    .slice(0, 20)
    .map(({ el, r }) => ({ el: name(el), left: Math.round(r.left), right: Math.round(r.right) }));
  return {
    viewport: vw,
    scrollWidth: document.documentElement.scrollWidth,
    sidewaysScroll: document.documentElement.scrollWidth > vw,
    offenders,
  };
};
```

When `sidewaysScroll` is true, the page scrolls sideways: that is a finding.
An offender inside its own scroll container, such as a wide table in a
scroller, is allowed by 1.4.10 only when its content needs two dimensions.

### Target sizes

```js
() => {
  const sel =
    "a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=checkbox], [role=radio], [role=tab], [role=menuitem], [role=switch], [tabindex]:not([tabindex='-1'])";
  const name = (el) =>
    el.tagName.toLowerCase() + (el.id ? `#${el.id}` : "") + [...el.classList].map((c) => `.${c}`).join("");
  return [...document.querySelectorAll(sel)]
    .map((el) => ({ el, r: el.getBoundingClientRect() }))
    .filter(({ r }) => r.width > 0 && r.height > 0 && (r.width < 44 || r.height < 44))
    .map(({ el, r }) => ({
      el: name(el),
      label: (el.getAttribute("aria-label") || el.textContent || el.getAttribute("placeholder") || "")
        .trim()
        .slice(0, 40),
      width: Math.round(r.width),
      height: Math.round(r.height),
      under24: r.width < 24 || r.height < 24,
      inlineInText: el.tagName === "A" && getComputedStyle(el).display === "inline",
    }));
};
```

The snippet lists every target smaller than 44×44, which is the WCAG 2.5.5
(AAA) size and a common touch guideline. Use the project's own minimum if it
sets one.

A target under 24×24 fails 2.5.8 (AA) only when its spacing does not make up
for the size. axe-core's `target-size` rule decides that, so cite axe for
2.5.8. Links inside a sentence (`inlineInText`) are exempt.

### Focus visibility

Press Tab once first, so the page is in keyboard mode. Then run:

```js
() => {
  const sel = "a[href], button, input:not([type=hidden]), select, textarea, summary, [tabindex]:not([tabindex='-1'])";
  const props = [
    "outlineStyle",
    "outlineWidth",
    "outlineColor",
    "boxShadow",
    "borderTopColor",
    "borderTopWidth",
    "backgroundColor",
    "color",
    "textDecorationLine",
  ];
  const name = (el) =>
    el.tagName.toLowerCase() + (el.id ? `#${el.id}` : "") + [...el.classList].map((c) => `.${c}`).join("");
  const look = (el) => {
    const cs = getComputedStyle(el);
    return Object.fromEntries(props.map((p) => [p, cs[p]]));
  };
  const out = [];
  for (const el of document.querySelectorAll(sel)) {
    if (el.disabled || el.getClientRects().length === 0) continue;
    el.blur();
    const before = look(el);
    el.focus();
    const after = look(el);
    const changed = props.filter((p) => before[p] !== after[p]);
    out.push({
      el: name(el),
      focusVisible: el.matches(":focus-visible"),
      changed: Object.fromEntries(changed.map((p) => [p, `${before[p]} -> ${after[p]}`])),
    });
  }
  return { noVisibleChange: out.filter((o) => Object.keys(o.changed).length === 0).map((o) => o.el), all: out };
};
```

- **`noVisibleChange`:** these elements change none of the listed styles on
  focus. A ring drawn by a pseudo-element or a parent is missed, so confirm
  each one with a screenshot before you report it as a 2.4.7 failure.
- **Indicator contrast:** check each focus indicator colour against its
  surroundings with `contrast --ui`.
- **Focus order and obscuring:** Tab through the task with
  `browser_press_key` and take a snapshot after each Tab. Check that the
  order follows the task, and that no sticky header or overlay hides the
  focused element (2.4.11).

### Reduced motion

Call `browser_emulate_media` with `reducedMotion: "reduce"`, reload the
page, then run:

```js
() => ({
  reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
  running: document
    .getAnimations()
    .filter((a) => a.playState === "running")
    .map((a) => ({
      name: a.animationName ?? a.transitionProperty ?? a.constructor.name,
      target: a.effect?.target
        ? a.effect.target.tagName.toLowerCase() + [...a.effect.target.classList].map((c) => `.${c}`).join("")
        : null,
      iterations: a.effect?.getTiming().iterations,
    })),
});
```

Any animation still running under `reduce` is a finding, unless it is
essential. Looping animations (`iterations: Infinity`) come first.

### Colour pairs for the contrast tool

Edit `selectors` to name the elements under review: body text, muted text,
links, buttons, inputs and focus rings. Then run it and save the output to
`measures/pairs.json`.

```js
() => {
  const selectors = ["body", "a", "button", "input"]; // the elements under review
  const opaque = (c) => c !== "transparent" && !/^rgba\(.*,\s*0\)$/.test(c);
  const bgOf = (el) => {
    for (let n = el; n; n = n.parentElement) {
      const bg = getComputedStyle(n).backgroundColor;
      if (opaque(bg)) return bg;
    }
    return "rgb(255, 255, 255)";
  };
  const pairs = [];
  for (const s of selectors) {
    for (const [i, el] of [...document.querySelectorAll(s)].slice(0, 5).entries()) {
      const cs = getComputedStyle(el);
      const px = parseFloat(cs.fontSize);
      const large = px >= 24 || (Number(cs.fontWeight) >= 700 && px >= 18.66);
      const around = el.parentElement ? bgOf(el.parentElement) : "rgb(255, 255, 255)";
      const at = `${s}[${i}]`;
      if (el.textContent.trim())
        pairs.push({ label: `${at} text`, fg: cs.color, bg: bgOf(el), kind: large ? "large" : "text" });
      if (parseFloat(cs.borderTopWidth) > 0 && opaque(cs.borderTopColor))
        pairs.push({ label: `${at} border`, fg: cs.borderTopColor, bg: around, kind: "ui" });
      if (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0)
        pairs.push({ label: `${at} outline`, fg: cs.outlineColor, bg: around, kind: "ui" });
    }
  }
  return pairs;
};
```

```bash
npx -y @acharapakha/contrast@0.1.0 --pairs .ux-review/<run>/measures/pairs.json
```

The tool exits 1 if any pair fails AA. axe-core already checks text contrast
in the page. These pairs add what axe does not check:

- **Non-text contrast (1.4.11):** borders of inputs and buttons, and focus
  rings.
- **Design tokens:** palette pairs taken from the project's design rules.
- **Undecided backgrounds:** text over images or gradients, which axe marks
  `incomplete`. Read the colours from a screenshot and pass the pair by hand.

The snippet takes the first opaque ancestor background. It sees no images or
gradients, so check those against the screenshot.
