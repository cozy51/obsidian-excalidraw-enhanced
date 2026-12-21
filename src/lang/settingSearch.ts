import type { SettingDefinitionItem } from "../types/obsidianDeclarativeSettings";

/** Preserve user-facing names and existing aliases, including ambiguous labels. */
export function addEnglishAliases<K extends string>(
  items: SettingDefinitionItem<K>[],
  english: Record<string, string>,
  translated: Record<string, string>,
): void {
  const index = new Map<string, string[]>();
  for (const [key, name] of Object.entries(translated)) {
    const original = english[key];
    if (!original || original === name) continue;
    const names = index.get(name) ?? [];
    names.push(original);
    index.set(name, names);
  }

  function visit(rows: SettingDefinitionItem<K>[]) {
    for (const row of rows) {
      if ("type" in row) {
        if (row.items) visit(row.items);
        continue;
      }
      const names = index.get(row.name);
      if (names) row.aliases = [...new Set([...(row.aliases ?? []), ...names])];
    }
  }
  visit(items);
}
