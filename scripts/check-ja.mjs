/** Check source dictionaries without evaluating plugin or user code. */
import { mergeLabels } from "./japaneseEditor.mjs";
import ts from "typescript";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

const read = (path) => readFileSync(path, "utf8");
const json = (path) => JSON.parse(read(path));
const errors = [];
const report = [];
const exclusions = json("scripts/ja-exclusions.json");
const excluded = new Set(exclusions.plugin);
const japanese = /[ぁ-んァ-ヶ一-龯]/u;
const parse = (file, source) =>
  ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);

function dictionary(lang, ref) {
  const file = "src/lang/locale/" + lang + ".ts";
  const source = ref
    ? execFileSync("git", ["show", ref + ":" + file], { encoding: "utf8" })
    : read(file);
  const tree = parse(file, source);
  const properties = tree.statements.find(ts.isExportAssignment).expression
    .properties;
  const values = new Map();
  for (const prop of properties) {
    const key = prop.name.text;
    if (values.has(key)) errors.push(lang + " duplicate: " + key);
    values.set(key, prop.initializer);
  }
  return values;
}

// Preserve substitutions even when sentences are reordered or concatenated.
function render(node) {
  if (ts.isStringLiteralLike(node)) return node.text;
  if (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.PlusToken
  )
    return render(node.left) + render(node.right);
  if (ts.isTemplateExpression(node))
    return (
      node.head.text +
      node.templateSpans
        .map((s) => render(s.expression) + s.literal.text)
        .join("")
    );
  if (ts.isConditionalExpression(node))
    return (
      render(node.condition) + render(node.whenTrue) + render(node.whenFalse)
    );
  return "⟦" + node.getText().replace(/\s+/g, "") + "⟧";
}
function tokens(text) {
  return JSON.stringify([
    (
      text.match(/⟦[^⟧]+⟧|\{\{?[\w!()-]+\}\}?|%[sd]|https?:\/\/[^\s<>"']+/g) ??
      []
    ).sort(),
    text.match(/<\/?[a-z][^>]*>/gi) ?? [],
    text.match(/!?\[\[[^\]]+\]\]|\]\([^)]+\)|\*\*|`/g) ?? [],
  ]);
}

const en = dictionary("en");
const ja = dictionary("ja");
const baseline = process.argv.indexOf("--compare");
if (baseline !== -1) {
  const old = dictionary("en", process.argv[baseline + 1]);
  for (const [key, node] of en) {
    if (!old.has(key)) console.info("+", key);
    else if (render(old.get(key)) !== render(node)) console.info("~", key);
  }
  for (const key of old.keys()) if (!en.has(key)) console.info("-", key);
}
for (const [key, node] of en) {
  if (!ja.has(key)) {
    errors.push("missing: " + key);
    continue;
  }
  const a = render(node),
    b = render(ja.get(key));
  if (excluded.has(key)) {
    if (a !== b || !b.trim()) errors.push("review exclusion: " + key);
  } else if (a === b || !japanese.test(b)) errors.push("untranslated: " + key);
  if (tokens(a) !== tokens(b))
    errors.push("tokens: " + key + " " + tokens(a) + " => " + tokens(b));
}
for (const key of [...ja.keys(), ...excluded])
  if (!en.has(key)) errors.push("obsolete: " + key);
// Read the shipped development JSON modules, never execute the dependency.
const engine = read(
  "node_modules/@zsviczian/excalidraw/dist/obsidian/excalidraw.development.js",
);
function editorDictionary(lang) {
  const marker = '"locales/' + lang + '.json"(exports, module) {';
  const start = engine.indexOf(marker);
  const end = engine.indexOf("\n      };", start);
  if (start < 0 || end < 0)
    throw Error("Review editor language module: " + lang);
  const source =
    engine.slice(engine.indexOf("module.exports = ", start) + 17, end) + "\n}";
  const tree = parse(lang + ".js", "export default " + source);
  function unpack(node) {
    if (ts.isStringLiteralLike(node)) return node.text;
    if (!ts.isObjectLiteralExpression(node))
      throw Error("Unexpected locale entry: " + node.getText());
    const result = {};
    for (const prop of node.properties) {
      if (Object.hasOwn(result, prop.name.text))
        errors.push("duplicate editor key: " + prop.name.text);
      result[prop.name.text] = unpack(prop.initializer);
    }
    return result;
  }
  return unpack(tree.statements[0].expression);
}
function flatten(data, prefix = "", result = new Map()) {
  for (const [key, value] of Object.entries(data)) {
    if (typeof value === "string") result.set(prefix + key, value);
    else flatten(value, prefix + key + ".", result);
  }
  return result;
}
const sourceEditor = flatten(editorDictionary("en"));
const baseEditor = editorDictionary("ja-JP");
const overrides = json("src/lang/editor.ja.json");
const editor = flatten(mergeLabels(baseEditor, overrides));
const keepEditor = new Set(exclusions.editor);
for (const key of [...flatten(overrides).keys(), ...keepEditor])
  if (!sourceEditor.has(key)) errors.push("obsolete editor key: " + key);
for (const [key, original] of sourceEditor) {
  const text = editor.get(key);
  if (
    !text ||
    (keepEditor.has(key)
      ? text !== original
      : !japanese.test(text) || text === original)
  )
    errors.push("review editor translation: " + key);
  else if (tokens(original) !== tokens(text))
    errors.push("editor placeholders: " + key);
}

const store = json("ea-scripts/script-store.json");
const labels = json("src/lang/scriptStore.ja.json");
for (const { name } of [...store.scripts, ...store.categories])
  if (!japanese.test(labels[name] ?? "")) errors.push("script label: " + name);

// Inventory high-confidence literal UI calls. Keep line numbers out of the baseline.
const literals = new Set();
for (const path of readdirSync("src", { recursive: true }).sort()) {
  if (
    !/\.tsx?$/.test(path) ||
    path.endsWith(".d.ts") ||
    path.startsWith("lang/")
  )
    continue;
  const tree = parse(path, read("src/" + path));
  function visit(node) {
    if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
      const name = node.expression.getText(tree).split(".").at(-1);
      const arg = node.arguments?.[0];
      if (
        /^(Notice|setTitle|setText|setName|setDesc|setButtonText|setTooltip|setPlaceholder|setAriaLabel)$/.test(
          name,
        ) &&
        arg &&
        (ts.isStringLiteralLike(arg) || ts.isTemplateExpression(arg))
      ) {
        const value = ts.isTemplateExpression(arg) ? arg.head.text : arg.text;
        if (/[A-Za-z]{3}/.test(value) && !exclusions.shortcuts.includes(value))
          literals.add(path + " " + name + " " + value.trim());
      }
    }
    if (
      ts.isJsxAttribute(node) &&
      /^(title|aria-label|placeholder)$/.test(node.name.getText(tree)) &&
      node.initializer &&
      ts.isStringLiteral(node.initializer) &&
      /[A-Za-z]{3}/.test(node.initializer.text)
    ) {
      literals.add(path + " " + node.getText(tree));
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
}
const digest = createHash("sha256");
for (const [key, value] of en)
  digest.update(JSON.stringify([key, render(value)]));
digest.update(JSON.stringify([...sourceEditor]));
report.push(
  "# 日本語化の検査結果",
  "",
  "英語 " +
    en.size +
    " 件、日本語辞書 " +
    ja.size +
    " 件、うち原文維持 " +
    excluded.size +
    " 件。",
  "描画エンジン " +
    sourceEditor.size +
    " 件、うち原文維持 " +
    keepEditor.size +
    " 件。日本語の追加・調整 " +
    flatten(overrides).size +
    " 件。",
  "標準スクリプト概要 " +
    store.scripts.length +
    " 件、カテゴリ " +
    store.categories.length +
    " 件。",
  "英語辞書の照合値 `" + digest.digest("hex") + "`",
  "",
  "## 直接記述の確認候補（" + literals.size + " 件）",
  "",
  "通知と主要な UI 設定メソッドの文字列リテラルを抽出。動的な組み立て、JSX 本文、外部コンテンツは別途確認してください。",
  "",
  ...Array.from(literals, (line) => "- " + line),
  "",
);
const file = "docs/JA-REPORT.md";
const output = report.join("\n");
if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else if (process.argv.includes("--write")) writeFileSync(file, output);
else if (read(file) !== output) {
  console.error(
    "英語辞書または直接記述の差分を確認し、node scripts/check-ja.mjs --write でレポートを更新してください。",
  );
  process.exitCode = 1;
}
console.info(report.slice(2, 5).join("\n"));
