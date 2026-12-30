import test from "node:test";
import assert from "node:assert/strict";
import { checkRelease } from "../check-release.mjs";

const check = (version, { tag, id = "excalidraw-enhanced", beta = version } = {}) =>
  checkRelease({ manifest: { id, version }, betaManifest: { version: beta }, tag });

test("release versions map to the tag and prerelease flag BRAT will read", () => {
  assert.deepEqual(check("2.30.1"), { tag: "2.30.1", prerelease: false });
  assert.deepEqual(check("2.30.2-ja.1", { tag: "2.30.2-ja.1" }), { tag: "2.30.2-ja.1", prerelease: false });
  assert.deepEqual(check("2.31.0-beta.2"), { tag: "2.31.0-beta.2", prerelease: true });
});

test("releases that BRAT would misinstall or fail to order are rejected", () => {
  assert.throws(() => check("2.30.1", { id: "obsidian-excalidraw-plugin" }), /separate plugin id/);
  assert.throws(() => check("2.30.2", { beta: "2.30.1" }), /versions differ/);
  assert.throws(() => check("2.30.2", { tag: "2.30.1" }), /tag must equal/);
  assert.throws(() => check("2.30.1", { tag: "v2.30.1" }), /without a v prefix/);
  for (const version of ["2.30", "2.30.1.1", "2.30.1-1", "2.30.2-ja", "2.30.2-ja.0"]) {
    assert.throws(() => check(version), /Use x\.y\.z/);
  }
});
