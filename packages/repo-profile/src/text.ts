// Small deterministic parsers. JSONC is parsed fully; TOML and YAML are only
// scanned for what detection needs (table names, simple keys, list items).

/** Parses JSON with comments and trailing commas. Returns null when it is not valid. */
export function parseJsonc(text: string): unknown {
  let out = "";
  let i = 0;
  let inString = false;
  while (i < text.length) {
    const c = text[i];
    const next = text[i + 1];
    if (inString) {
      out += c;
      if (c === "\\") {
        out += next ?? "";
        i += 2;
        continue;
      }
      if (c === '"') inString = false;
      i++;
      continue;
    }
    if (c === '"') {
      inString = true;
      out += c;
      i++;
    } else if (c === "/" && next === "/") {
      while (i < text.length && text[i] !== "\n") i++;
    } else if (c === "/" && next === "*") {
      i += 2;
      while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i++;
      i += 2;
    } else {
      out += c;
      i++;
    }
  }
  try {
    return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"));
  } catch {
    return null;
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Names of the TOML tables in a file, e.g. "tool.ruff", "workspace". */
export function tomlTables(text: string): Set<string> {
  const tables = new Set<string>();
  for (const line of text.split("\n")) {
    const m = /^\s*\[\[?\s*([A-Za-z0-9_.\-"]+?)\s*\]\]?\s*(#.*)?$/.exec(line);
    if (m?.[1]) tables.add(m[1].replaceAll('"', ""));
  }
  return tables;
}

/** The string value of a top-level-looking `key = "value"` line in TOML, if any. */
export function tomlString(text: string, key: string): string | null {
  const re = new RegExp(`^\\s*${key.replace(/[.-]/g, "\\$&")}\\s*=\\s*["']([^"']*)["']`, "m");
  return re.exec(text)?.[1] ?? null;
}

/** Items of a YAML block list under a top-level key, e.g. `packages:` in pnpm-workspace.yaml. */
export function yamlList(text: string, key: string): string[] {
  const items: string[] = [];
  let inside = false;
  for (const line of text.split("\n")) {
    if (new RegExp(`^${key}\\s*:\\s*$`).test(line)) {
      inside = true;
      continue;
    }
    if (!inside) continue;
    const m = /^\s+-\s*["']?([^"'#]+?)["']?\s*(#.*)?$/.exec(line);
    if (m?.[1]) items.push(m[1]);
    else if (/^\S/.test(line)) break;
  }
  return items;
}

/** Action references from `uses:` lines of a GitHub Actions workflow. */
export function workflowUses(text: string): string[] {
  const uses = new Set<string>();
  for (const m of text.matchAll(/^\s*-?\s*uses:\s*["']?([^\s"'#]+)/gm)) if (m[1]) uses.add(m[1]);
  return [...uses].sort();
}

/** Plain target names of a Makefile (no pattern rules, no special targets). */
export function makeTargets(text: string): string[] {
  const targets = new Set<string>();
  for (const m of text.matchAll(/^([A-Za-z0-9][A-Za-z0-9_.\-/]*)\s*:(?!=)/gm)) if (m[1]) targets.add(m[1]);
  return [...targets].sort();
}
