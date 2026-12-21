// Expands a static strategy.matrix into its combinations, following GitHub's rules:
// the product of the dimensions, minus exclude (partial matches), then each include
// entry is merged into every combination whose original values it does not overwrite,
// or added as a new combination when it fits none.

import { InputError } from "./errors.ts";

export type Combo = Readonly<Record<string, unknown>>;

export function expandStaticMatrix(where: string, matrix: Readonly<Record<string, unknown>>): Combo[] {
  const dims = Object.entries(matrix).filter(([key]) => key !== "include" && key !== "exclude");
  for (const [key, values] of dims) {
    if (!Array.isArray(values)) throw new InputError(`${where}: matrix dimension "${key}" is not a list`);
  }
  let combos: Combo[] = [];
  if (dims.length > 0) {
    combos = [{}];
    for (const [key, values] of dims) {
      combos = combos.flatMap((c) => (values as unknown[]).map((v) => ({ ...c, [key]: v })));
    }
  }
  const exclude = entries(where, "exclude", matrix.exclude);
  combos = combos.filter((c) => !exclude.some((e) => matches(c, e, Object.keys(e))));

  const original = dims.map(([key]) => key);
  for (const entry of entries(where, "include", matrix.include)) {
    const shared = Object.keys(entry).filter((k) => original.includes(k));
    let merged = false;
    combos = combos.map((c) => {
      if (!matches(c, entry, shared)) return c;
      merged = true;
      return { ...c, ...entry };
    });
    if (!merged) combos.push({ ...entry });
  }
  return combos;
}

function entries(where: string, key: string, value: unknown): Combo[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.every((e) => typeof e === "object" && e !== null && !Array.isArray(e))) {
    throw new InputError(`${where}: matrix "${key}" must be a list of mappings`);
  }
  return value as Combo[];
}

function matches(combo: Combo, entry: Combo, keys: readonly string[]): boolean {
  return keys.every((k) => JSON.stringify(combo[k]) === JSON.stringify(entry[k]));
}
