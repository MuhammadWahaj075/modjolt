import React, { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Excalidraw,
  MainMenu,
  convertToExcalidrawElements,
  serializeAsJSON,
  restore,
} from "@excalidraw/excalidraw";
import "./demo.css";

const KEY = "modjolt-excalidraw-demo";
const TABLE =
  "Plan\tSeats\tSupport\nFree\t3\tCommunity\nTeam\t25\tEmail\nCompany\tUnlimited\tPhone";

// Text is measured when it is created, so the hand-drawn font has to be ready first.
const starter = async () => {
  for (let i = 0; i < 100; i++) {
    const faces = await document.fonts.load("20px Excalifont", "Copy these").catch(() => []);
    if (faces.length) {
      break;
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  return convertToExcalidrawElements([
    { type: "text", x: 80, y: 40, text: "Things people asked Excalidraw for", fontSize: 28 },
    { type: "rectangle", x: 80, y: 130, width: 150, height: 90, backgroundColor: "#a5d8ff", fillStyle: "solid", roundness: { type: 3, value: 16 } as any, label: { text: "small\ncorners" } },
    { type: "rectangle", x: 280, y: 130, width: 150, height: 90, backgroundColor: "#b2f2bb", fillStyle: "solid", roundness: { type: 3 } as any, label: { text: "normal" } },
    { type: "rectangle", x: 480, y: 130, width: 150, height: 90, backgroundColor: "#ffec99", fillStyle: "solid", roundness: { type: 3, value: 64 } as any, label: { text: "large\ncorners" } },
    { type: "arrow", x: 80, y: 280, width: 150, height: 0, strokeWidth: 2, customData: { arrowheadSize: "S" } } as any,
    { type: "arrow", x: 280, y: 280, width: 150, height: 0, strokeWidth: 2 },
    { type: "arrow", x: 480, y: 280, width: 150, height: 0, strokeWidth: 2, customData: { arrowheadSize: "L" } } as any,
    { type: "text", x: 80, y: 305, text: "small, normal and large arrowheads", fontSize: 20 },
    { type: "text", x: 80, y: 365, text: "Copy cells from any spreadsheet and paste them here:", fontSize: 20 },
  ] as any);
};

const saved = () => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || "null");
    return s && s.elements?.length ? restore(s, null, null) : null;
  } catch {
    return null;
  }
};

const Demo = () => {
  const [api, setApi] = useState<any>(null);
  const [open, setOpen] = useState(window.innerWidth > 900);
  const [initial] = useState(
    () => saved() || { appState: { gridModeEnabled: true, gridType: "dots" } as any },
  );
  // The starter drawing is added once the editor has registered its fonts: text is measured when created.
  useEffect(() => {
    if (!api || api.getSceneElements().length) {
      return;
    }
    starter().then((elements) => {
      api.updateScene({ elements });
      api.scrollToContent(elements, { fitToViewport: true, viewportZoomFactor: 0.8, maxZoom: 1 });
      // keep the drawing clear of the panel that opens on the left
      if (window.innerWidth > 900) {
        requestAnimationFrame(() => api.updateScene({ appState: { scrollX: 160, scrollY: 60, zoom: { value: 1 } } as any }));
      }
    });
  }, [api]);

  // A real paste event, so the table comes from the mod's own code path.
  const pasteTable = useCallback(async () => {
    const narrow = window.innerWidth <= 900;
    if (narrow) {
      // the panel covers half of a phone: bring the empty area below the drawing into view
      api.updateScene({ appState: { scrollX: 20 - 80 * 0.5, scrollY: 100 - 365, zoom: { value: 0.7 } } as any });
      await new Promise((r) => setTimeout(r, 100));
    }
    const data = new DataTransfer();
    data.setData("text/plain", TABLE);
    const c = document.querySelector("canvas.interactive")!;
    const r = c.getBoundingClientRect();
    document.dispatchEvent(
      new PointerEvent("pointermove", { clientX: r.left + r.width * 0.5, clientY: r.top + r.height * (narrow ? 0.52 : 0.8) }),
    );
    document.querySelector<HTMLElement>(".excalidraw[tabindex], .excalidraw-container[tabindex]")?.focus();
    document.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, clipboardData: data }));
  }, [api]);
  const grid = (gridType: string) => () =>
    api?.updateScene({ appState: { gridType, gridModeEnabled: true } as any });

  return (
    <div className="demo">
      <header>
        <strong>Excalidraw + 5 mods</strong>
        <span>Unofficial modified copy of Excalidraw 0.18.1. Not made or endorsed by the Excalidraw team.</span>
        <button onClick={() => setOpen(!open)}>{open ? "Hide" : "What's new here"}</button>
      </header>
      <main>
        <Excalidraw
          excalidrawAPI={(a: any) => {
            (window as any).excalidrawDemo = a; // for tests
            setApi(a);
          }}
          initialData={initial as any}
          aiEnabled={false}
          onChange={(els: any, st: any, files: any) => {
            try {
              localStorage.setItem(KEY, serializeAsJSON(els, st, files, "local"));
            } catch {}
          }}
        >
          <MainMenu>
            <MainMenu.DefaultItems.LoadScene />
            <MainMenu.DefaultItems.SaveAsImage />
            <MainMenu.DefaultItems.Export />
            <MainMenu.DefaultItems.ClearCanvas />
            <MainMenu.DefaultItems.ToggleTheme />
            <MainMenu.DefaultItems.ChangeCanvasBackground />
          </MainMenu>
        </Excalidraw>
        {open && (
          <aside>
            <h2>Try them</h2>
            <section>
              <h3>Paste a spreadsheet as a table</h3>
              <p>Copy cells in Google Sheets or Excel, then paste here.</p>
              <button onClick={pasteTable}>Paste a sample</button>
            </section>
            <section>
              <h3>Dot paper</h3>
              <button onClick={grid("dots")}>Dots</button>
              <button onClick={grid("isometric")}>Isometric</button>
              <button onClick={grid("lines")}>Lines (stock)</button>
            </section>
            <section>
              <h3>Arrowhead size</h3>
              <p>Select an arrow. Small, medium and large are in its panel.</p>
            </section>
            <section>
              <h3>Corner radius</h3>
              <p>Select a rounded rectangle. The sizes are in its panel.</p>
            </section>
            <footer>
              Runs on your computer. Your drawing stays in this browser.
              <a href="https://github.com/modjolt/modjolt" target="_blank" rel="noopener">Built with ModJolt</a>
              Excalidraw is MIT licensed. Licences of the bundled software are at the end of this file.
            </footer>
          </aside>
        )}
      </main>
    </div>
  );
};

createRoot(document.getElementById("root")!).render(<Demo />);
