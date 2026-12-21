// Read-only view of one repo folder. Every path in and out is relative to the root,
// and nothing outside the root is read, even through a symlink.

import { lstatSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const MAX_BYTES = 1_000_000;

export interface Repo {
  /** True if the relative path is a file inside the root. */
  isFile(path: string): boolean;
  /** True if the relative path is a directory inside the root. */
  isDir(path: string): boolean;
  /** File text, or null if missing, outside the root or over 1 MB. */
  read(path: string): string | null;
  /** Sorted entry names of a directory, or [] if missing or outside the root. */
  list(path: string): string[];
}

export function openRepo(rootDir: string): Repo {
  const root = realpathSync(rootDir);

  function resolveInside(path: string): string | null {
    const full = join(root, path);
    try {
      lstatSync(full);
      const real = realpathSync(full);
      const rel = relative(root, real);
      if (rel === "" || (!rel.startsWith(`..${sep}`) && rel !== ".." && !rel.startsWith(sep))) return real;
      return null;
    } catch {
      return null;
    }
  }

  return {
    isFile(path) {
      const real = resolveInside(path);
      return real !== null && statSync(real).isFile();
    },
    isDir(path) {
      const real = resolveInside(path);
      return real !== null && statSync(real).isDirectory();
    },
    read(path) {
      const real = resolveInside(path);
      if (real === null) return null;
      const st = statSync(real);
      if (!st.isFile() || st.size > MAX_BYTES) return null;
      return readFileSync(real, "utf8");
    },
    list(path) {
      const real = resolveInside(path);
      if (real === null || !statSync(real).isDirectory()) return [];
      return readdirSync(real).sort();
    },
  };
}
