import path from "path";
import fs from "fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import svgr from "vite-plugin-svgr";
const p = (s: string) => path.resolve(__dirname, "../packages", s);
export default defineConfig({
  root: __dirname, base: "./", envDir: path.resolve(__dirname, "env-none"),
  define: { "import.meta.env.VITE_APP_ENABLE_TRACKING": '"false"', "import.meta.env.PKG_NAME": '"@excalidraw/excalidraw"', "import.meta.env.PKG_VERSION": '"0.18.1"' },
  resolve: { alias: [
    { find: /^@excalidraw\/excalidraw$/, replacement: p("excalidraw/index.tsx") },
    { find: /^@excalidraw\/excalidraw\/(.*?)/, replacement: p("excalidraw/$1") },
    { find: /^@excalidraw\/utils$/, replacement: p("utils/index.ts") },
    { find: /^@excalidraw\/utils\/(.*?)/, replacement: p("utils/$1") },
    { find: /^@excalidraw\/math$/, replacement: p("math/index.ts") },
    { find: /^@excalidraw\/math\/(.*?)/, replacement: p("math/$1") },
  ] },
  build: { outDir: path.resolve(__dirname, "../demo-out"), emptyOutDir: true, assetsInlineLimit: 1e9, cssCodeSplit: false, modulePreload: false, sourcemap: false, chunkSizeWarningLimit: 1e6,
    rollupOptions: { output: { inlineDynamicImports: true } } },
  plugins: [
    { name: "no-cjk-font", enforce: "pre", load(id) { if (id.endsWith("/fonts/Xiaolai/index.ts")) return "export const XiaolaiFontFaces = [];"; } },
    react(), svgr(),
    { name: "single-file", enforce: "post", generateBundle(_, b) {
      // licences of everything bundled
      const pk = new Map<string, string>();
      for (const id of (this as any).getModuleIds()) {
        const m = id.replace(/^\0/, "").match(/^(.*\/node_modules\/(?:@[^/]+\/)?[^/?]+)/); if (!m || pk.has(m[1])) continue;
        try { const j = JSON.parse(fs.readFileSync(m[1] + "/package.json", "utf8")); const f = fs.readdirSync(m[1]).find((x) => /^(licen[cs]e|copying)/i.test(x) && fs.statSync(m[1] + "/" + x).isFile());
          pk.set(m[1], `${j.name} ${j.version} (${typeof j.license === "string" ? j.license : j.license?.type || "see project"})\n` + (f ? fs.readFileSync(m[1] + "/" + f, "utf8").trim() : "No licence file in the package. " + (j.homepage || j.repository?.url || ""))); } catch {}
      }
      const root = path.resolve(__dirname, "..");
      const notices = "Excalidraw 0.18.1, with the gravity mod, made with ModJolt\n" + fs.readFileSync(root + "/LICENSE", "utf8").trim() + "\n\n----------\n\nFonts: Excalifont, Virgil, Assistant, Nunito, Lilita One, Cascadia Code and Liberation Sans are under the SIL Open Font License 1.1 (below), by their authors; Comic Shanns is MIT.\n\n" + fs.readFileSync(__dirname + "/OFL.txt", "utf8").trim() + "\n\n----------\n\n" + [...new Set(pk.values())].sort().join("\n\n----------\n\n") + "\n";
      fs.mkdirSync(root + "/demo-out", { recursive: true }); setTimeout(() => fs.writeFileSync(root + "/demo-out/THIRD-PARTY-NOTICES.txt", notices), 0);
      const html = b["index.html"] as any; let css = "", js = "";
      for (const [k, v] of Object.entries(b) as any) { if (k.endsWith(".css")) { css += v.source; delete b[k]; } else if (v.type === "chunk") { js += v.code.replace(/"__VITE_PRELOAD__"/g, "void 0"); delete b[k]; } }
      let h = String(html.source).replace(/<script type="module"[^>]*src=[^>]*><\/script>/, "").replace(/<link rel="stylesheet"[^>]*>/, "");
      html.source = h.replace("</head>", () => "<style>" + css.replace(/<\/style/gi, "<\\/style") + "</style></head>").replace("</body>", () => '<script type="module">' + js.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "\\x3C!--") + "</script>\n<!-- Licences of the bundled software\n\n" + notices.replace(/--+>?/g, "==") + "\n--></body>");
    } },
  ],
});
