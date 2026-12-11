// Checks for the mod "html-void-no-slash". Run from the app's root:
//   node $APEX_CHECKS/check.mjs <cli|rc|api|default|others>
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(here, "fixtures");
const root = process.cwd();
const bin = path.join(root, "bin", "prettier.cjs");
const mode = process.argv[2];

// A clean folder (no config of ours, none of the app's) holding copies of the fixtures.
const work = fs.mkdtempSync(path.join(os.tmpdir(), "void-no-slash-"));
process.on("exit", () => fs.rmSync(work, { recursive: true, force: true }));
for (const name of fs.readdirSync(fixtures)) {
  fs.copyFileSync(path.join(fixtures, name), path.join(work, name));
}

function prettier(args) {
  return execFileSync(process.execPath, [bin, ...args], {
    cwd: work,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}
function fail(message, detail = "") {
  console.error(`FAIL: ${message}\n${detail}`);
  process.exit(1);
}
function has(output, text, what) {
  if (!output.includes(text)) fail(`${what}: expected to find ${JSON.stringify(text)}`, output);
}
function hasNot(output, pattern, what) {
  const match = output.match(pattern);
  if (match) fail(`${what}: did not expect ${JSON.stringify(match[0])}`, output);
}
// Two outputs are "the same apart from the slash" when they are equal once
// every tag end (">" or "/>", with the whitespace before it) is reduced to ">".
const tagEnds = (text) => text.replaceAll(/\s*\/?>/g, ">");

const VOID = /<(br|img|input|hr|meta|link)\b[^>]*\/>/;

function assertHtmlWithoutSlash(output, defaultOutput, what) {
  hasNot(output, VOID, what);
  has(output, '<meta charset="utf-8">', what);
  has(output, '<link rel="stylesheet" href="style.css">', what);
  has(output, "line one<br>line two<br>three", what);
  has(output, '<img src="a.png" alt="x">', what);
  has(output, '<input type="text" name="q" disabled>', what);
  has(output, "<hr>", what);
  // a tag too long for one line closes with ">" alone on its own line
  has(output, '      loading="lazy"\n    >\n', what);
  // foreign content and custom elements keep what they had
  has(output, '<circle cx="5" cy="5" r="4" />', what);
  has(output, '<path d="M0 0L10 10" />', what);
  has(output, "<my-widget />", what);
  has(output, '<div class="box"></div>', what);
  if (tagEnds(output) !== tagEnds(defaultOutput)) {
    fail(`${what}: something other than the slash changed`, `--- with\n${output}\n--- default\n${defaultOutput}`);
  }
}

switch (mode) {
  case "cli": {
    const defaultOutput = prettier(["void.html"]);
    const output = prettier(["--no-html-void-element-slash", "void.html"]);
    assertHtmlWithoutSlash(output, defaultOutput, "command line");
    // formatting the result again changes nothing
    fs.writeFileSync(path.join(work, "again.html"), output);
    const again = prettier(["--no-html-void-element-slash", "again.html"]);
    if (again !== output) fail("command line: second run changed the output", again);
    // the option is documented in --help
    has(prettier(["--help"]), "--no-html-void-element-slash", "--help");

    // Vue: real HTML void elements lose the slash, components and SVG keep it
    const vue = prettier(["--no-html-void-element-slash", "comp.vue"]);
    has(vue, "<br>", "vue");
    has(vue, '<img :src="url" alt="x">', "vue");
    has(vue, '<Link to="/home" />', "vue");
    has(vue, '<Input v-model="value" />', "vue");
    has(vue, '<my-input v-model="value" />', "vue");
    has(vue, '<circle cx="5" cy="5" r="4" />', "vue");
    if (tagEnds(vue) !== tagEnds(prettier(["comp.vue"]))) fail("vue: something other than the slash changed", vue);
    break;
  }
  case "rc": {
    const defaultOutput = prettier(["void.html"]);
    fs.writeFileSync(path.join(work, ".prettierrc"), '{ "htmlVoidElementSlash": false }\n');
    assertHtmlWithoutSlash(prettier(["void.html"]), defaultOutput, ".prettierrc");
    // --check agrees with what --write produced
    prettier(["--write", "void.html"]);
    prettier(["--check", "void.html"]);
    // the command line can switch it back on over the config file
    fs.copyFileSync(path.join(fixtures, "void.html"), path.join(work, "void.html"));
    const back = prettier(["--html-void-element-slash", "void.html"]);
    if (back !== defaultOutput) fail("--html-void-element-slash did not restore the default", back);
    break;
  }
  case "api": {
    const api = await import(pathToFileURL(path.join(root, "src", "index.js")).href);
    const source = fs.readFileSync(path.join(fixtures, "void.html"), "utf8");
    const defaultOutput = await api.format(source, { parser: "html" });
    const output = await api.format(source, { parser: "html", htmlVoidElementSlash: false });
    assertHtmlWithoutSlash(output, defaultOutput, "format()");
    const info = await api.getSupportInfo();
    const option = info.options.find((o) => o.name === "htmlVoidElementSlash");
    if (!option || option.default !== true || option.type !== "boolean") {
      fail("getSupportInfo() does not list htmlVoidElementSlash (boolean, default true)", JSON.stringify(option));
    }
    break;
  }
  case "default": {
    // Without the option nothing changes: byte-for-byte what the unmodified release printed.
    for (const name of ["void.html", "comp.vue", "other.js", "other.css"]) {
      const expected = fs.readFileSync(path.join(here, "expected-default", name), "utf8");
      const output = prettier([name]);
      if (output !== expected) fail(`default output of ${name} changed`, `--- got\n${output}\n--- expected\n${expected}`);
    }
    break;
  }
  default:
    fail(`unknown mode ${mode}`);
}
console.log(`ok: ${mode}`);
