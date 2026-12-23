"use strict";
function median(values) {
  const a = values.slice().sort((a, b) => a - b),
    n = a.length;
  return n ? (a[Math.floor((n - 1) / 2)] + a[Math.floor(n / 2)]) / 2 : 0;
}
function rank(items) {
  const rows = items
    .filter(
      (i) =>
        i &&
        i.viewCount != null &&
        Number.isFinite(+i.viewCount) &&
        +i.viewCount >= 0,
    )
    .map((i) => ({
      title: String(i.title || ""),
      views: +i.viewCount,
      videoId: i.videoId,
    }))
    .sort((a, b) => b.views - a.views);
  if (!rows.length) throw Error("Faltan vídeos con vistas.");
  const baseline = median(rows.map((i) => i.views));
  return {
    baseline,
    rows: rows.map((i) => ({
      ...i,
      index: baseline ? i.views / baseline : null,
    })),
  };
}
function detector(threshold) {
  let last = null,
    prev = 0;
  return (data, t) => {
    let sum = 0,
      light = 0;
    for (let k = 0; k < data.length; k += 4) {
      for (let j = k; j < k + 3; j++)
        if (last) sum += Math.abs(data[j] - last[j]);
      light += 0.2126 * data[k] + 0.7152 * data[k + 1] + 0.0722 * data[k + 2];
    }
    const delta = (sum * 4) / (3 * data.length),
      cut =
        !last ||
        (delta >=
          threshold *
            Math.max(0.4, Math.min(1, (light * 4) / data.length / 64)) &&
          t - prev >= 0.5);
    last = data.slice();
    if (cut) prev = t;
    return { cut, delta, brightness: (light * 4) / data.length };
  };
}
function metrics(shots, duration) {
  shots.forEach((v, j) => (v.end = shots[j + 1]?.start ?? duration));
  return {
    duration,
    shots,
    medianSeconds: median(shots.map((i) => i.end - i.start)),
    cutsPerMinute: (60 * (shots.length - 1)) / duration,
  };
}
if (typeof module !== "undefined") module.exports = { rank, detector, metrics };
if (typeof document !== "undefined") {
  const $ = (id) => document.getElementById(id);
  const create = (name, txt = "") => {
    let e = document.createElement(name);
    e.textContent = txt;
    return e;
  };
  let result = [],
    urls = [],
    cancel = false;
  function display(items) {
    const { baseline, rows } = rank(items);
    $("stats").textContent =
      rows.length +
      " vídeos · Mediana de vistas " +
      baseline.toLocaleString("es-CO") +
      "\nÍndice calculado sobre esta muestra, sin ajustar por antigüedad.\n";
    for (const i of rows.slice(0, 50)) {
      const link = create("a", i.title);
      if (/^[a-zA-Z0-9_-]{11}$/.test(i.videoId))
        link.href = "https://www.youtube.com/watch?v=" + i.videoId;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      $("stats").append(
        create("br"),
        link,
        document.createTextNode(
          " · " +
            i.views.toLocaleString("es-CO") +
            " · " +
            (i.index == null ? "sin base" : i.index.toFixed(2) + "×"),
        ),
      );
    }
  }
  $("meta").onchange = async () => {
    try {
      const obj = JSON.parse(await $("meta").files[0].text());
      display(obj.videos || obj);
    } catch {
      $("stats").textContent = "Revisa el JSON de vídeos.";
    }
  };
  $("lookup").onclick = async () => {
    const ref = $("ref").value.trim(),
      key = $("key").value.trim();
    if (!key || !ref) {
      $("stats").textContent = "Falta la referencia o la clave.";
      return;
    }
    $("lookup").disabled = true;
    try {
      const api = async (resource, args) => {
        const u = new URL("https://www.googleapis.com/youtube/v3/" + resource);
        u.search = new URLSearchParams({ ...args, key });
        const r = await fetch(u, {
          credentials: "omit",
          referrerPolicy: "no-referrer",
        });
        if (!r.ok)
          throw Error(
            "YouTube devolvió HTTP " +
              r.status +
              ". Revisa la clave y la cuota.",
          );
        return (await r.json()).items;
      };
      let ids;
      if (ref.startsWith("@")) {
        const [c] = await api("channels", {
          part: "contentDetails",
          forHandle: ref,
        });
        if (!c) throw Error("Canal sin resultados.");
        ids = (
          await api("playlistItems", {
            part: "contentDetails",
            playlistId: c.contentDetails.relatedPlaylists.uploads,
            maxResults: 25,
          })
        ).map((i) => i.contentDetails.videoId);
      } else {
        const id = ref.match(
          /(?:youtu\.be\/|[?&]v=|shorts\/|embed\/|^)([\w-]{11})(?:[?&#/]|$)/,
        )?.[1];
        if (!id) throw Error("Usa un @canal o enlace de vídeo válido.");
        ids = [id];
      }
      const rows = await api("videos", {
        part: "snippet,statistics",
        id: ids.join(","),
      });
      display(
        rows.map((v) => ({
          videoId: v.id,
          title: v.snippet.title,
          viewCount: v.statistics.viewCount,
        })),
      );
    } catch (e) {
      $("stats").textContent = e.message;
    } finally {
      $("lookup").disabled = false;
      $("key").value = "";
    }
  };
  function event(v, type) {
    return new Promise((ok, fail) => {
      const end = () => {
        clearTimeout(timer);
        v.removeEventListener(type, done);
        v.removeEventListener("error", err);
      };
      const done = () => {
          end();
          ok();
        },
        err = () => {
          end();
          fail(
            Error("No se pudo decodificar el vídeo. Prueba MP4 H.264 o WebM."),
          );
        };
      const timer = setTimeout(err, 18000);
      v.addEventListener(type, done);
      v.addEventListener("error", err);
    });
  }
  async function scan(file, index, total, threshold) {
    const v = create("video");
    v.muted = true;
    v.playsInline = true;
    v.controls = true;
    const url = URL.createObjectURL(file);
    urls.push(url);
    const ready = event(v, "loadeddata");
    v.src = url;
    await ready;
    if (!Number.isFinite(v.duration) || v.duration <= 0)
      throw Error("Duración desconocida.");
    const panel = create("section"),
      summary = create("output"),
      grid = create("div");
    grid.className = "shots";
    panel.append(create("h2", file.name), v, summary, grid);
    $("reports").append(panel);
    const c = create("canvas");
    c.width = 64;
    c.height = 36;
    const ctx = c.getContext("2d", { willReadFrequently: true }),
      check = detector(threshold),
      shots = [];
    const thumb = create("canvas");
    thumb.width = 144;
    thumb.height = 81;
    const tc = thumb.getContext("2d"),
      scale = Math.min(144 / v.videoWidth, 81 / v.videoHeight),
      w = v.videoWidth * scale,
      h = v.videoHeight * scale;
    v.controls = false;
    for (let k = 0; k / 4 < v.duration; k++) {
      if (cancel) throw Error("Análisis detenido.");
      const t = k / 4;
      if (k) {
        const done = event(v, "seeked");
        v.currentTime = t;
        await done;
      }
      ctx.drawImage(v, 0, 0, 64, 36);
      const d = check(ctx.getImageData(0, 0, 64, 36).data, t);
      if (d.cut) {
        shots.push({
          start: t,
          brightness: +d.brightness.toFixed(2),
          change: +d.delta.toFixed(2),
        });
        tc.drawImage(v, (144 - w) / 2, (81 - h) / 2, w, h);
        const btn = create("button", t.toFixed(2) + " s"),
          im = create("img");
        im.alt = "";
        im.src = thumb.toDataURL("image/jpeg", 0.67);
        btn.prepend(im);
        btn.onclick = () => {
          if (!$("run").disabled) {
            v.pause();
            v.currentTime = t;
          }
        };
        grid.append(btn);
      }
      $("bar").value = (index + t / v.duration) / total;
      $("msg").textContent =
        file.name + " · " + Math.round((t / v.duration) * 100) + " %";
    }
    v.controls = true;
    v.currentTime = 0;
    const analysis = {
      file: file.name,
      width: v.videoWidth,
      height: v.videoHeight,
      threshold,
      ...metrics(shots, v.duration),
    };
    summary.textContent =
      analysis.width +
      " × " +
      analysis.height +
      " · " +
      shots.length +
      " planos estimados · " +
      analysis.medianSeconds.toFixed(2) +
      " s de mediana · " +
      analysis.cutsPerMinute.toFixed(1) +
      " cortes/min";
    return analysis;
  }
  $("stop").onclick = () => (cancel = true);
  $("run").onclick = async () => {
    const files = [$("a").files[0], $("b").files[0]].filter(Boolean);
    if (
      !files.length ||
      !$("threshold").value ||
      !$("threshold").checkValidity()
    ) {
      $("msg").textContent = "Selecciona un vídeo y un umbral entre 4 y 100.";
      return;
    }
    const threshold = +$("threshold").value;
    result = [];
    cancel = false;
    urls.forEach((u) => URL.revokeObjectURL(u));
    urls = [];
    $("run").disabled = $("save").disabled = $("csv").disabled = true;
    $("stop").disabled = false;
    $("reports").replaceChildren();
    $("diff").textContent = "";
    $("bar").value = 0;
    try {
      for (const f of files)
        result.push(await scan(f, result.length, files.length, threshold));
      $("bar").value = 1;
      $("msg").textContent =
        "Análisis terminado. Pulsa una miniatura para revisar el corte.";
      if (result.length == 2) {
        const [a, b] = result;
        const diff = b.cutsPerMinute - a.cutsPerMinute;
        $("diff").textContent =
          "El segundo montaje tiene " +
          Math.abs(diff).toFixed(1) +
          " cortes por minuto " +
          (diff >= 0 ? "más" : "menos") +
          " que el primero. Diferencia de mediana en segundos " +
          (b.medianSeconds - a.medianSeconds).toFixed(2) +
          ".";
      } else $("diff").textContent = "Añade un segundo archivo para comparar.";
      $("save").disabled = $("csv").disabled = false;
    } catch (e) {
      $("msg").textContent = e.message;
    } finally {
      $("run").disabled = false;
      $("stop").disabled = true;
    }
  };
  function save(data, ext) {
    const a = create("a");
    a.href = URL.createObjectURL(
      new Blob([data], {
        type: ext === "json" ? "application/json" : "text/csv",
      }),
    );
    a.download = "VideoScope-Planos." + ext;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  $("save").onclick = () => save(JSON.stringify(result, null, 2), "json");
  $("csv").onclick = () =>
    save(
      [
        "video,plano,inicio,fin,brillo,cambio",
        ...result.flatMap((r, i) =>
          r.shots.map((s, j) =>
            [i + 1, j + 1, s.start, s.end, s.brightness, s.change].join(","),
          ),
        ),
      ].join("\n"),
      "csv",
    );
}
