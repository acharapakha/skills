// @ts-check
// Boundary gate for dependency-cruiser: domains, features and modules.
//
// A UNIT is one immediate child folder of a layer folder (e.g. src/domains/billing).
// A unit's ROOT FILES are its public entry points; everything in its subfolders is
// private. The layer rules say which units may depend on which:
//
//   feature ──> domain ──> module        (a feature may also use modules)
//   domain ─X─> another domain           (domains are isolated)
//   domain ─X─> feature, module ─X─> domain or feature
//
// The rules are path patterns with back-references ($1), so adding a domain needs no
// edit here. The only lines to edit are the three layer folders below.

/** Layer folders, relative to the folder depcruise runs from. Regex fragments. */
const DOMAINS = "src/domains";
const FEATURES = "src/features";
const MODULES = "src/modules";

// --- derived patterns (no need to edit) -----------------------------------------
const LAYERS = `(?:${DOMAINS}|${FEATURES}|${MODULES})`;
/** Inside a unit's subfolder: private to that unit. Root files are not matched. */
const UNIT_INTERNALS = `^${LAYERS}/[^/]+/[^/]+/`;
/** A unit's tests/ folder. */
const UNIT_TESTS = `^${LAYERS}/[^/]+/tests/`;

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-domain-to-domain",
      comment: "Domains are isolated: a domain never imports another domain. A feature composes them.",
      severity: "error",
      from: { path: `^${DOMAINS}/([^/]+)/` },
      to: { path: `^${DOMAINS}/`, pathNot: `^${DOMAINS}/$1/` },
    },
    {
      name: "no-domain-to-feature",
      comment: "A domain knows nothing of the features that use it.",
      severity: "error",
      from: { path: `^${DOMAINS}/` },
      to: { path: `^${FEATURES}/` },
    },
    {
      name: "no-module-to-domain-or-feature",
      comment: "Modules are black-box building blocks: they depend only on other modules and packages.",
      severity: "error",
      from: { path: `^${MODULES}/` },
      to: { path: `^(?:${DOMAINS}|${FEATURES})/` },
    },
    {
      name: "entry-point-only-from-outside",
      comment: "Code outside the layers may import a unit's entry points (its root files), never its subfolders.",
      severity: "error",
      from: { pathNot: `^${LAYERS}/` },
      to: { path: UNIT_INTERNALS },
    },
    {
      name: "entry-point-only-across-units",
      comment: "A unit's own files import each other freely; other units are reached only through their entry points.",
      severity: "error",
      from: { path: `^(${LAYERS}/[^/]+)/`, pathNot: UNIT_TESTS },
      to: { path: UNIT_INTERNALS, pathNot: "^$1/" },
    },
    {
      name: "tests-through-entry-points",
      comment:
        "A unit's tests/ use entry points like any caller, plus their own fixtures; never internals, not even their own.",
      severity: "error",
      from: { path: `^(${LAYERS}/[^/]+)/tests/` },
      to: { path: UNIT_INTERNALS, pathNot: "^$1/tests/" },
    },
    {
      name: "tests-folder-is-private",
      comment: "A unit's tests/ folder is reachable only from tests.",
      severity: "error",
      from: { pathNot: UNIT_TESTS },
      to: { path: UNIT_TESTS },
    },
    {
      name: "no-circular",
      comment: "No dependency cycles (type-only imports excepted).",
      severity: "error",
      from: {},
      to: { circular: true, viaOnly: { dependencyTypesNot: ["type-only"] } },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.json" },
    enhancedResolveOptions: {
      extensions: [".ts", ".tsx", ".js", ".jsx", ".json"],
    },
  },
};
