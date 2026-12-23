// Analyze local files with the exact same detector as the PWA.
const { execFileSync } = require("node:child_process");
const { detector, metrics } = require("./docs/planos.js");
const files = process.argv.slice(2);
if (!files.length) throw Error("Indica un archivo de vídeo");
const results = files.map((file) => {
  const path = require("node:path").resolve(file);
  const info = JSON.parse(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=width,height:format=duration",
      "-of",
      "json",
      path,
    ]),
  );
  const duration = +info.format.duration;
  const bytes = execFileSync(
    "ffmpeg",
    [
      "-loglevel",
      "error",
      "-threads",
      "2",
      "-i",
      path,
      "-an",
      "-vf",
      "fps=4,scale=64:36",
      "-pix_fmt",
      "rgba",
      "-f",
      "rawvideo",
      "-",
    ],
    { maxBuffer: 256 * 1024 * 1024 },
  );
  const size = 64 * 36 * 4,
    check = detector(26),
    shots = [];
  for (let i = 0; i < bytes.length; i += size) {
    const t = i / size / 4,
      d = check(bytes.subarray(i, i + size), t);
    if (d.cut)
      shots.push({
        start: t,
        brightness: +d.brightness.toFixed(2),
        change: +d.delta.toFixed(2),
      });
  }
  return {
    file: require("node:path").basename(file),
    ...info.streams[0],
    threshold: 26,
    ...metrics(shots, duration),
  };
});
console.log(JSON.stringify(results, null, 2));
