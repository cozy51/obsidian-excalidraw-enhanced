/** Checks the production artifact's runtime bootstrap and offline asset contract. Build first. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createContext, runInContext } from "node:vm";
import { parseAst } from "rollup/parseAst";

const root = new URL("../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const separate = process.env.ENHANCED_SEPARATE === "1";
const output = separate ? "dist/excalidraw-enhanced" : "dist";
const code = read(`${output}/main.js`);
const ast = parseAst(code);

function visit(node, callback) {
  if (!node || typeof node !== "object") return;
  if (typeof node.type === "string") callback(node);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach((child) => visit(child, callback));
    else if (value && typeof value === "object") visit(value, callback);
  }
}

function declaration(name) {
  const matches = ast.body.filter(
    (node) =>
      node.type === "VariableDeclaration" &&
      node.declarations.some((item) => item.id.name === name),
  );
  assert.equal(matches.length, 1, `Expected one injected ${name} declaration`);
  return matches[0];
}

// Execute only the shipped bootstrap in a browser-like realm. No Obsidian or
// network is available: synchronous inflation must supply the private runtime.
const context = createContext({
  atob,
  TextDecoder,
  Uint8Array,
  console,
  document: {},
});
runInContext("window = globalThis;", context);
runInContext(
  code.slice(
    declaration("INITIAL_TIMESTAMP").start,
    declaration("deliberateCreateElement").end,
  ),
  context,
);
const runtimeSource = runInContext("unpackExcalidraw()", context);

function fontAssets(source) {
  const assets = new Set();
  visit(parseAst(source), (node) => {
    if (
      node.type === "Literal" &&
      typeof node.value === "string" &&
      /^data:(?:font\/|application\/(?:font|x-font))[^,]*;base64,[A-Za-z0-9+/]+=*$/.test(
        node.value,
      )
    ) {
      // Compare font bytes, excluding MIME prefixes used by dynamic font loaders.
      // Hashes also keep a failed assertion from printing megabytes of Base64.
      const bytes = Buffer.from(
        node.value.slice(node.value.indexOf(",") + 1),
        "base64",
      );
      assets.add(createHash("sha256").update(bytes).digest("hex"));
    }
  });
  return [...assets].sort();
}

test("private React uses browser scheduling when Electron exposes Node setImmediate", () => {
  let nodeImmediateReads = 0,
    messageChannels = 0;
  const nodeImmediate = () => {
    throw Error("Node event-loop scheduling is unsafe during popout teardown");
  };
  const sandbox = {
    atob,
    TextDecoder,
    Uint8Array,
    console,
    document: {},
    MessageChannel: class {
      constructor() {
        messageChannels++;
        this.port1 = {};
        this.port2 = { postMessage() {} };
      }
    },
  };
  const getNodeImmediate = () => {
    nodeImmediateReads++;
    return nodeImmediate;
  };
  Object.defineProperty(sandbox, "setImmediate", {
    configurable: true,
    get: getNodeImmediate,
  });
  const realm = createContext(sandbox);
  runInContext("window = globalThis;", realm);
  runInContext(
    code.slice(
      declaration("INITIAL_TIMESTAMP").start,
      declaration("deliberateCreateElement").end,
    ),
    realm,
  );
  assert.equal(
    nodeImmediateReads,
    0,
    "The private runtime must not capture Electron's Node scheduler",
  );
  assert.ok(
    messageChannels > 0,
    "The actual React scheduler must select browser MessageChannel",
  );
  assert.equal(
    Object.getOwnPropertyDescriptor(sandbox, "setImmediate").get,
    getNodeImmediate,
    "Host globals must remain untouched",
  );
});

test("production bootstrap supplies matching private React and JSX runtimes", () => {
  const reactVersion = JSON.parse(
    read("node_modules/react/package.json"),
  ).version;
  const domVersion = JSON.parse(
    read("node_modules/react-dom/package.json"),
  ).version;
  assert.equal(runInContext("React.version", context), reactVersion);
  assert.equal(runInContext("ReactDOM.version", context), domVersion);
  for (const expression of [
    "React.createElement",
    "ReactDOM.createRoot",
    "ReactDOM.flushSync",
    "ReactJSXRuntime.jsx",
    "ReactJSXRuntime.jsxs",
    "ReactJSXDevRuntime.jsxDEV",
  ]) {
    assert.equal(
      runInContext(`typeof ${expression}`, context),
      "function",
      expression,
    );
  }
  assert.equal(runInContext("window.React", context), undefined);
  assert.equal(runInContext("window.ReactDOM", context), undefined);
  const dependencies = new Set();
  visit(ast, (node) => {
    if (
      node.type === "CallExpression" &&
      node.callee.type === "Identifier" &&
      node.callee.name === "require"
    )
      dependencies.add(node.arguments[0]?.value);
  });
  for (const dependency of [
    "react",
    "react-dom",
    "react-dom/client",
    "@zsviczian/excalidraw",
  ]) {
    assert.ok(
      !dependencies.has(dependency),
      `Runtime dependency must be bundled: ${dependency}`,
    );
  }
});

test("compressed Excalidraw retains every published offline font asset", () => {
  const original = read(
    "node_modules/@zsviczian/excalidraw/dist/obsidian/excalidraw.production.min.js",
  );
  const expected = fontAssets(original);
  assert.ok(
    expected.length > 0,
    "Published artifact must contain offline fonts",
  );
  assert.deepEqual(fontAssets(runtimeSource), expected);
  assert.ok(!runtimeSource.includes("//# sourceMappingURL="));
  assert.ok(!code.includes("//# sourceMappingURL="));
});

test("all maintained language payloads inflate and parse synchronously", () => {
  const languages = runInContext(
    "Object.keys(PLUGIN_LANGUAGES).sort()",
    context,
  );
  assert.deepEqual(Array.from(languages), ["es", "ja", "ru", "zh-cn", "zh-tw"]);
  for (const language of languages) {
    const source = runInContext(
      `unpackBase64Deflate(PLUGIN_LANGUAGES[${JSON.stringify(language)}])`,
      context,
    );
    assert.ok(source.startsWith("x="), `Invalid locale payload: ${language}`);
    assert.doesNotThrow(
      () => parseAst(source),
      `Invalid locale syntax: ${language}`,
    );
  }
});

test("production main.js remains below the release size target", () => {
  const bytes = Buffer.byteLength(code);
  assert.ok(
    bytes < 5 * 1024 * 1024,
    `${fileURLToPath(new URL(`${output}/main.js`, root))}: ${bytes} bytes`,
  );
});

test("Japanese payload maps every key to its source value and settings stay searchable", async () => {
  const { default: ts } = await import("typescript");
  const languages = runInContext("PLUGIN_LANGUAGES", context);
  const globals = {
    PLUGIN_VERSION: JSON.parse(read("manifest.json")).version,
    PLUGIN_LANGUAGES: languages,
    window: {
      unpackBase64Deflate: runInContext("unpackBase64Deflate", context),
    },
    console,
  };
  const sandbox = createContext(globals);
  const deps = {
    "src/constants/constants": {
      LOCALE: "ja",
      DEVICE: { isDesktop: true, isMacOS: false },
      FRONTMATTER_KEYS: new Proxy({}, { get: (_, name) => ({ name }) }),
      CJK_FONTS: "CJK",
    },
    "src/constants/constSettingsTags": {
      TAG_AUTOEXPORT: "auto",
      TAG_MDREADINGMODE: "read",
      TAG_PDFEXPORT: "pdf",
    },
    "src/constants/safeUrls": { URLs: new Proxy({}, { get: (_, key) => key }) },
    "src/utils/modifierKeyLabels": {
      labelALT: () => "Alt",
      labelCTRL: () => "Ctrl",
      labelMETA: () => "Meta",
      labelSHIFT: () => "Shift",
    },
    "src/utils/ErrorHandler": {
      errorHandler: { safeEval: (code) => runInContext(code, sandbox) },
    },
  };
  function load(path) {
    const { outputText } = ts.transpileModule(
      read("src/lang/" + path + ".ts"),
      {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
        },
      },
    );
    const exports = {};
    runInContext("(function(exports, require) {" + outputText + "})", sandbox)(
      exports,
      (name) => deps[name],
    );
    return exports;
  }
  const english = (deps["./locale/en"] = load("locale/en"));
  const japanese = load("locale/ja").default;
  const helpers = load("helpers");
  const labels = helpers.getJapaneseSettingsLabels();
  assert.deepEqual(labels.translated, japanese);
  // The runtime uses English property order, so verify the actual Rollup output too.
  let bundledKeys;
  visit(ast, (node) => {
    if (
      node.type === "ObjectExpression" &&
      node.properties.length === Object.keys(japanese).length
    ) {
      bundledKeys = node.properties.map((p) => p.key.name ?? p.key.value);
    }
  });
  assert.deepEqual(bundledKeys, Object.keys(english.default));
  assert.equal(helpers.t("SETTINGS_TOOLBAR_COPY"), "設定をコピー");
  assert.equal(helpers.t("PEN_SETTINGS_STROKE_WIDTH"), "線の太さ");
  const row = {
    name: helpers.t("AUTOSAVE_INTERVAL_DESKTOP_NAME"),
    aliases: ["既存の候補"],
  };
  load("settingSearch").addEnglishAliases(
    [{ type: "page", items: [row] }],
    labels.english,
    labels.translated,
  );
  assert.ok(row.name.includes("自動保存"));
  assert.deepEqual(
    [...row.aliases],
    ["既存の候補", "Interval for autosave on Desktop"],
  );
  delete labels.translated.BASIC_HEAD;
  assert.equal(helpers.t("BASIC_HEAD"), "Basic");
  for (const locale of ["en", "unknown", "ru", "es", "zh", "zh-tw"]) {
    deps["src/constants/constants"].LOCALE = locale;
    const other = load("helpers");
    assert.equal(other.getJapaneseSettingsLabels(), null);
    assert.equal(
      other.t("BASIC_HEAD") === "Basic",
      ["en", "unknown"].includes(locale),
    );
  }
});

test("Enhanced ships the expected manifest, style sheet and Japanese editor labels", () => {
  const manifest = JSON.parse(read(`${output}/manifest.json`));
  const id = separate ? "excalidraw-enhanced" : "obsidian-excalidraw-plugin";
  assert.deepEqual(manifest, { ...JSON.parse(read("manifest.json")), id });
  assert.ok(code.includes(JSON.stringify(id)));
  assert.ok(code.includes(id + ":crop-image"));
  assert.ok(code.includes(id + ":help"));
  assert.ok(code.includes("Native root: " + id + "."));
  if (separate) assert.ok(!code.includes("obsidian-excalidraw-plugin:"));
  assert.equal(manifest.name, "Excalidraw Enhanced");
  assert.match(read(`${output}/styles.css`), /excalidraw-settings/);
  for (const label of [
    "不透明度",
    "最前面へ移動",
    "均等配置",
    "塗りつぶし形式",
  ]) {
    assert.ok(runtimeSource.includes(label), label);
  }
});

test("the production editor applies Japanese additions without mutating the imported locale", () => {
  const patch = JSON.parse(read("src/lang/editor.ja.json"));
  let apply;
  visit(parseAst(runtimeSource), (node) => {
    if (node.type !== "Property" || node.key.value !== "./locales/ja-JP.json")
      return;
    const call = node.value.body;
    assert.equal(call.callee.property.name, "then");
    const fn = call.arguments[0];
    apply = runInContext(
      "(" + runtimeSource.slice(fn.start, fn.end) + ")",
      context,
    );
  });
  const original = { labels: { strokeWidth: "線の太さ", opacity: "透明度" } };
  const result = apply({ default: original });
  assert.equal(result.labels, result.default.labels);
  assert.equal(result.labels.strokeWidth, "線の太さ");
  assert.equal(original.labels.opacity, "透明度");
  function check(expected, actual) {
    for (const [key, value] of Object.entries(expected)) {
      if (typeof value === "string") assert.equal(actual[key], value);
      else check(value, actual[key]);
    }
  }
  check(patch, result);
});
