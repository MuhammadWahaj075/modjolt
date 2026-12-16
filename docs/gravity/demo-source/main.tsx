import React, { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  CaptureUpdateAction,
  Excalidraw,
  MainMenu,
  convertToExcalidrawElements,
} from "@excalidraw/excalidraw";
import "./demo.css";

const [BLUE, GREEN, YELLOW, RED, VIOLET, GREY] = [
  "#a5d8ff", "#b2f2bb", "#ffec99", "#ffc9c9", "#d0bfff", "#e9ecef",
];
const box = (id: string, text: string, x: number, y: number, width: number, height: number, backgroundColor: string, more = {}) => ({
  id, type: "rectangle", x, y, width, height, backgroundColor, fillStyle: "solid", strokeWidth: 2,
  label: { text, fontSize: 20 }, ...more,
});
const rope = (from: string, to: string, x: number, y: number, dx: number, dy: number) => ({
  id: `${from}-${to}`, type: "arrow", x, y, width: Math.abs(dx), height: dy, strokeWidth: 2,
  points: [[0, 0], [dx, dy]], start: { id: from }, end: { id: to },
});

const SCENES = {
  production: {
    button: "Production",
    hint: "Erase the arrow above payments. Or throw something at the database.",
    elements: [
      box("internet", "production", 100, 40, 800, 46, GREY, { locked: true }),
      box("web", "web app", 120, 170, 220, 64, BLUE),
      box("pay", "payments", 425, 170, 150, 64, GREEN),
      box("api", "public API", 660, 170, 220, 64, BLUE),
      box("auth", "auth", 80, 330, 110, 60, VIOLET),
      box("cdn", "CDN", 260, 330, 100, 60, YELLOW),
      box("db", "Postgres", 430, 325, 140, 70, RED),
      box("queue", "queue", 620, 330, 110, 60, YELLOW),
      box("cache", "Redis", 800, 330, 110, 60, RED),
      box("cron", "cron job\nnobody owns", 420, 490, 160, 70, GREY),
      rope("internet", "web", 230, 91, 0, 74),
      rope("internet", "pay", 500, 91, 0, 74),
      rope("internet", "api", 770, 91, 0, 74),
      rope("web", "auth", 160, 239, -25, 86),
      rope("web", "cdn", 300, 239, 10, 86),
      rope("pay", "db", 500, 239, 0, 81),
      rope("api", "queue", 700, 239, -25, 86),
      rope("api", "cache", 840, 239, 15, 86),
      rope("db", "cron", 500, 400, 0, 85),
      rope("cdn", "db", 365, 360, 60, 0),
    ],
  },
  tower: {
    button: "Dependencies",
    hint: "Everything leans on one small red block. Erase it.",
    elements: [
      box("ground", "your laptop", 120, 570, 760, 40, GREY, { locked: true }),
      box("std", "the language", 330, 480, 150, 90, GREY, { locked: true }),
      box("small", "", 600, 480, 36, 90, RED),
      box("build", "build tool", 350, 420, 300, 60, YELLOW),
      box("framework", "framework", 335, 350, 330, 70, BLUE),
      box("state", "state library", 340, 290, 180, 60, VIOLET),
      box("router", "router", 530, 290, 130, 60, GREEN),
      box("ui", "component kit", 350, 230, 300, 60, YELLOW),
      box("app", "your app", 420, 150, 160, 80, GREEN),
      { type: "text", x: 646, y: 512, text: "← one maintainer,\n   since 2014", fontSize: 18, id: "note" },
    ],
  },
} as const;
type Name = keyof typeof SCENES;

// Text is measured when it is created, so the hand-drawn font has to be ready first.
const fontReady = async () => {
  for (let i = 0; i < 100; i++) {
    const faces = await document.fonts.load("20px Excalifont", "production").catch(() => []);
    if (faces.length) {
      return;
    }
    await new Promise((r) => setTimeout(r, 50));
  }
};

const Demo = () => {
  const [api, setApi] = useState<any>(null);
  const [scene, setScene] = useState<Name>("production");
  const [on, setOn] = useState(false);

  const show = useCallback(
    async (name: Name) => {
      setScene(name);
      await fontReady();
      const { width, height } = api.getAppState();
      const zoom = Math.min(1.15, (width - 24) / 830, (height - 150) / 600);
      api.updateScene({
        elements: convertToExcalidrawElements(SCENES[name].elements as any, { regenerateIds: false }),
        appState: {
          gravityEnabled: false,
          selectedElementIds: {},
          zoom: { value: zoom },
          scrollX: width / zoom / 2 - 500,
          scrollY: 84 / zoom - 30,
        } as any,
        captureUpdate: CaptureUpdateAction.NEVER,
      });
      api.history.clear();
    },
    [api],
  );
  useEffect(() => {
    api && show("production");
  }, [api, show]);

  return (
    <div className="demo">
      <header>
        <strong>Excalidraw with gravity</strong>
        <button className="main" aria-pressed={on} onClick={() => api?.updateScene({ appState: { gravityEnabled: !on } as any })}>
          {on ? "Gravity is on" : "Turn on gravity"}
        </button>
        {(Object.keys(SCENES) as Name[]).map((name) => (
          <button key={name} aria-pressed={scene === name} onClick={() => show(name)}>
            {SCENES[name].button}
          </button>
        ))}
        <p>{on ? SCENES[scene].hint : "A normal Excalidraw drawing, until you press the button."}</p>
      </header>
      <main>
        <Excalidraw
          excalidrawAPI={(a: any) => {
            (window as any).excalidrawDemo = a; // for tests
            setApi(a);
          }}
          aiEnabled={false}
          onChange={(_: any, state: any) => setOn(!!state.gravityEnabled)}
        >
          <MainMenu>
            <MainMenu.DefaultItems.LoadScene />
            <MainMenu.DefaultItems.SaveAsImage />
            <MainMenu.DefaultItems.Export />
            <MainMenu.DefaultItems.ClearCanvas />
            <MainMenu.DefaultItems.ToggleTheme />
          </MainMenu>
        </Excalidraw>
      </main>
      <footer>
        Unofficial modified copy of Excalidraw 0.18.1, not made or endorsed by the Excalidraw team. Runs on your computer.{" "}
        <a href="https://github.com/modjolt/excalidraw-gravity" target="_blank" rel="noopener">The mod</a>
      </footer>
    </div>
  );
};

createRoot(document.getElementById("root")!).render(<Demo />);
