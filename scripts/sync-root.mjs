import { readFileSync, writeFileSync } from "node:fs";
import { strict as assert } from "node:assert";

const dir = "dist/excalidraw-enhanced";
const files = ["main.js", "manifest.json", "styles.css"];
const artifacts = files.map(name => [name, readFileSync(`${dir}/${name}`)]);
assert.equal(JSON.parse(artifacts[1][1]).id, "excalidraw-enhanced");
for (const [name, bytes] of artifacts) {
  if (process.argv.includes("--check")) {
    assert.ok(bytes.equals(readFileSync(name)), `Stale ${name}: run npm run build:root`);
  } else {
    writeFileSync(name, bytes);
  }
}
