// Tests of the pin finder and the verdict rules; the registry is replaced by a stub.

import assert from "node:assert/strict";
import { test } from "node:test";
import { findToolRefs, judge, type Lookup } from "./tool-refs.ts";

// Why: skills pin tools in several runner forms; each must be found, duplicates once.
test("finds pins in npx, npx -y, pnpm dlx and bunx forms, once each", () => {
  const text = [
    "npx -y @acharapakha/ledger@0.1.0 cite",
    "npx @acharapakha/ledger@0.1.0 add",
    "pnpm dlx some-tool@2.3.4-beta.1 run",
    "bunx other@1.0.0",
    "Run npx -y @acharapakha/ledger@0.1.0.", // sentence-ending period is not part of the version
    "npx skills@latest add x", // a tag, not a pinned version
  ].join("\n");
  assert.deepEqual(findToolRefs(text), [
    { pkg: "@acharapakha/ledger", version: "0.1.0" },
    { pkg: "some-tool", version: "2.3.4-beta.1" },
    { pkg: "other", version: "1.0.0" },
  ]);
});

const ref = { pkg: "@acharapakha/x", version: "0.2.0" };
const stub =
  (answer: ReturnType<Lookup>): Lookup =>
  () =>
    answer;

// Why: these are the four outcomes CI acts on; a wrong level either blocks good pushes or ships broken skills.
test("published is ok; own unpublished version warns; unknown package or failed lookup is an error", () => {
  const local = new Map([["@acharapakha/x", "0.2.0"]]);
  assert.equal(judge(ref, stub("published"), local).level, "ok");
  assert.equal(judge(ref, stub("missing"), local).level, "warning");
  assert.equal(judge(ref, stub("missing"), new Map()).level, "error");
  assert.equal(judge(ref, stub("unknown"), local).level, "error");
});
