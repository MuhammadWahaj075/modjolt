// Records the drawing to a short video file, in the browser. Nothing is uploaded.
const TYPES = ["video/mp4;codecs=avc1.4d0028", "video/mp4", "video/webm;codecs=vp9", "video/webm"];
export const videoType = () =>
  typeof MediaRecorder === "undefined" || !HTMLCanvasElement.prototype.captureStream
    ? undefined
    : TYPES.find((type) => MediaRecorder.isTypeSupported(type));

const BAR = 44;

/** starts recording; the returned function stops it and gives the file */
export const record = (isDark: () => boolean) => {
  const source = document.querySelector<HTMLCanvasElement>("canvas.excalidraw__canvas.static")!;
  const scale = Math.min(1, 1280 / source.width);
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  const canvas = document.createElement("canvas");
  canvas.width = even(source.width * scale);
  const height = even(source.height * scale);
  canvas.height = height + BAR;
  const c = canvas.getContext("2d")!;
  let frame = 0;
  const draw = () => {
    // the canvas can be replaced or resized while recording
    const now = document.querySelector<HTMLCanvasElement>("canvas.excalidraw__canvas.static") || source;
    const fit = Math.min(canvas.width / now.width, height / now.height);
    const [w, h] = [now.width * fit, now.height * fit];
    c.fillStyle = isDark() ? "#121212" : "#fff";
    c.fillRect(0, 0, canvas.width, height);
    c.filter = isDark() ? "invert(93%) hue-rotate(180deg)" : "none";
    c.drawImage(now, (canvas.width - w) / 2, (height - h) / 2, w, h);
    c.filter = "none";
    c.fillStyle = "#1b1b1f";
    c.fillRect(0, height, canvas.width, BAR);
    c.fillStyle = "#fff";
    c.textBaseline = "middle";
    const text = "Excalidraw with gravity (unofficial mod)  ·  github.com/modjolt/excalidraw-gravity";
    let size = 18;
    do {
      c.font = `${size}px system-ui, sans-serif`;
    } while (c.measureText(text).width > canvas.width - 24 && --size > 8);
    c.textAlign = "center";
    c.fillText(text, canvas.width / 2, height + BAR / 2);
    frame = requestAnimationFrame(draw);
  };
  draw();
  const type = videoType()!;
  const recorder = new MediaRecorder(canvas.captureStream(60), { mimeType: type, videoBitsPerSecond: 6e6 });
  const parts: Blob[] = [];
  recorder.ondataavailable = (event) => event.data.size && parts.push(event.data);
  const done = new Promise<File>((resolve) => {
    recorder.onstop = () => {
      cancelAnimationFrame(frame);
      const plain = type.split(";")[0];
      resolve(new File(parts, `my-architecture-falling.${plain.split("/")[1]}`, { type: plain }));
    };
  });
  recorder.start();
  return () => {
    recorder.state !== "inactive" && recorder.stop();
    return done;
  };
};
