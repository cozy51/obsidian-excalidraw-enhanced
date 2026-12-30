import { appendFileSync, readFileSync } from "node:fs";
import { strict as assert } from "node:assert";
import { pathToFileURL } from "node:url";

/**
 * Checks that a release can be installed and updated by BRAT, which orders
 * releases by tag and installs into the folder named by the manifest id.
 * An omitted tag defaults to the manifest version.
 */
export function checkRelease({ manifest, betaManifest, tag }) {
  const version = manifest.version;
  assert.equal(manifest.id, "excalidraw-enhanced", "Releases must use the separate plugin id");
  assert.match(
    version,
    /^\d+\.\d+\.\d+(?:-(?:ja|beta)\.[1-9]\d*)?$/,
    "Use x.y.z, x.y.z-ja.N or x.y.z-beta.N",
  );
  // rollup.config.mjs takes PLUGIN_VERSION from manifest-beta.json.
  assert.equal(betaManifest.version, version, "manifest.json and manifest-beta.json versions differ");
  assert.equal(tag || version, version, "The tag must equal the manifest version, without a v prefix");
  return { tag: version, prerelease: version.includes("-beta.") };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const read = (name) => JSON.parse(readFileSync(name, "utf8"));
  const { tag, prerelease } = checkRelease({
    manifest: read("manifest.json"),
    betaManifest: read("manifest-beta.json"),
    tag: process.argv[2],
  });
  const output = `tag=${tag}\nprerelease=${prerelease}\n`;
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, output);
  process.stdout.write(output);
}
