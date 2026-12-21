import { readFileSync } from "node:fs";

const changes = JSON.parse(
  readFileSync(new URL("../src/lang/editor.ja.json", import.meta.url), "utf8"),
);

// The editor reads both named exports and the default JSON export. Copy only
// affected branches, leaving the package and every other locale untouched.
export function mergeLabels(base, patch) {
  const result = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    result[key] =
      typeof value === "string" ? value : mergeLabels(base?.[key], value);
  }
  return result;
}

export function localizeEditor(source) {
  // Both published builds contain this import map. Avoid depending on
  // minified variable names or the production locale compression format.
  const entry =
    /"\.\/locales\/ja-JP\.json":\s*\(\)\s*=>\s*Promise\.resolve\(\)\.then\(.*?\)(?=,\s*"\.\/locales\/)/gs;
  if (source.match(entry)?.length !== 1) {
    throw new Error("Review ja-JP import in @zsviczian/excalidraw");
  }
  return source.replace(
    entry,
    (loader) =>
      loader +
      `.then(locale => {
    const data = (${mergeLabels})(locale.default, ${JSON.stringify(changes)});
    return { ...data, default: data };
  })`,
  );
}
