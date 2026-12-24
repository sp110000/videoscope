"use strict";
const $ = (id) => document.getElementById(id),
  screenCanvas = $("screen"),
  ctx = screenCanvas.getContext("2d", { alpha: false }),
  W = 1280,
  H = 720;
let shots = [],
  selected = 0,
  time = 0,
  mode = "",
  downloadURL,
  abortExport = false;
const note = (s, error = false) => {
  $("status").textContent = s;
  $("status").classList.toggle("error", error);
};
const fail = (e) => note(e.message || String(e), true);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const clock = (t) =>
  Math.floor(t / 60) +
  ":" +
  String(Math.floor(t % 60)).padStart(2, "0") +
  "." +
  String(Math.floor((t % 1) * 10));
const fields = [
  "line",
  "name",
  "duration",
  "gesture",
  "camera",
  "strength",
  "size",
];
const start = (i) => shots.slice(0, i).reduce((a, b) => a + b.duration, 0),
  length = () => start(shots.length);
const dataURL = (blob) =>
  new Promise((ok, fail) => {
    let f = new FileReader();
    f.onload = () => ok(f.result);
    f.onerror = () => fail(f.error);
    f.readAsDataURL(blob);
  });
const waitFile = (e, type) =>
  new Promise((ok, fail) => {
    e.addEventListener(type, ok, { once: true });
    e.addEventListener(
      "error",
      () => fail(Error("Formato no compatible en este navegador.")),
      { once: true },
    );
  });
async function media(data) {
  if (!/^data:(image\/(png|jpeg|webp)|video\/(mp4|webm));base64,/.test(data))
    throw Error("Usa una imagen PNG, JPG o WebP, o un vídeo WebM o MP4.");
  const video = data.startsWith("data:video"),
    el = video ? document.createElement("video") : new Image();
  if (video) {
    el.muted = true;
    el.playsInline = true;
    el.preload = "auto";
  }
  const ready = waitFile(el, video ? "loadeddata" : "load");
  el.src = data;
  await ready;
  const w = el.videoWidth || el.width,
    h = el.videoHeight || el.height;
  if (w * h > 36000000) throw Error("Imagen demasiado grande.");
  const c = document.createElement("canvas");
  c.width = 160;
  c.height = 90;
  c.getContext("2d").drawImage(el, 0, 0, 160, 90);
  return { el, video, data, thumb: c.toDataURL("image/jpeg", 0.65) };
}
const make = (m) => ({
  m,
  name: "",
  line: "",
  duration: m.video ? clamp(m.el.duration || 4, 0.25, 300) : 4,
  camera: m.video ? "fixed" : "in",
  gesture: m.video ? "still" : "listen",
  strength: 0.8,
  size: 230,
  mouth: [480, 252],
  hand: [500, 415],
  offset: 0,
  voice: "",
  events: [],
});
function sceneGL() {
  const surface = document.createElement("canvas");
  surface.width = W;
  surface.height = H;
  const g = surface.getContext("webgl2", {
    alpha: false,
    antialias: false,
    preserveDrawingBuffer: true,
  });
  if (!g) return null;
  const prog = g.createProgram();
  function shader(type, source) {
    const s = g.createShader(type);
    g.shaderSource(s, source);
    g.compileShader(s);
    if (!g.getShaderParameter(s, g.COMPILE_STATUS))
      throw Error(g.getShaderInfoLog(s));
    g.attachShader(prog, s);
  }
  shader(
    g.VERTEX_SHADER,
    `#version 300 es
 precision highp float;
 layout(location=0) in vec2 st;
 uniform vec4 actor,action,cam,mood;
 uniform vec2 prop;
 out vec2 uv;
 out float cavity;
 mat2 rotate(float v){return mat2(cos(v),sin(v),-sin(v),cos(v));}
 float fall(vec2 v){return exp(-dot(v,v));}
 void main(){
 vec2 xy=st*vec2(960.,540.);uv=st;
 float h=actor.z;vec2 axis=actor.xy-vec2(0.,.2*h);
 vec2 local=(xy-axis)/h;
 float head=fall(local/vec2(.50,.63));
 float chest=fall((local-vec2(0.,.75))/vec2(.91,.95));
 float hand=fall((xy-prop)/vec2(99.,123.));
 float z=-h*(.34*head+.22*chest+.09*fall(local/vec2(.11,.19)))-hand*43.;
 vec3 p=vec3((xy-vec2(480.,270.))*(1.+z/1900.),z);
 vec2 lip=(xy-actor.xy)/h;
 lip=rotate(-actor.w)*lip;
 float jaw=tanh(lip.y*39.)*fall(lip/vec2(.131,.092));
 float open=action.w;
 p.y+=h*jaw*open*.046;
 p.x-=h*lip.x*fall(lip/vec2(.15,.06))*mood.z*.37;
 cavity=max(open,0.)*fall(lip/vec2(.073,.012));
 vec2 eye=abs(local-vec2(0.,-.09))-vec2(.16,0.);
 p.y+=h*.027*mood.w*fall(eye/vec2(.068,.032));
 vec3 neck=vec3(axis-vec2(480.,270.)+vec2(0.,.4*h),-h*.3);
 vec3 q=p-neck;
 q.xz=rotate(action.x*head)*q.xz;q.yz=rotate(action.y*head)*q.yz;
 q.xy=rotate(action.z*head)*q.xy;
 p=q+neck;
 vec2 hip=axis-vec2(480.,270.)+vec2(0.,1.15*h);
 p.xy=hip+rotate(mood.x*chest)*(p.xy-hip);
 vec2 wrist=prop-vec2(480.,270.)+vec2(0.,122.);
 p.xy=wrist+rotate(mood.y*hand)*(p.xy-wrist);
 p.z-=hand*abs(mood.y)*255.;
 float w=1.+p.z/1900.;
 gl_Position=vec4((p.xy/vec2(480.,-270.)+cam.xy)*cam.z,p.z*.001,w);
 }`,
  );
  shader(
    g.FRAGMENT_SHADER,
    `#version 300 es
 precision highp float;
 in vec2 uv;in float cavity;uniform sampler2D source;out vec4 pixel;
 void main(){vec3 c=texture(source,uv).rgb;pixel=vec4(mix(c,vec3(.095,.028,.023),clamp(cavity*.82,0.,.8)),1.);}`,
  );
  g.linkProgram(prog);
  if (!g.getProgramParameter(prog, g.LINK_STATUS))
    throw Error("WebGL no pudo iniciar.");
  g.useProgram(prog);
  const vertices = [],
    indices = [],
    cols = 160,
    rows = 90;
  for (let y = 0; y <= rows; y++)
    for (let x = 0; x <= cols; x++) {
      vertices.push(x / cols, y / rows);
      const v = y * (cols + 1) + x;
      if (y < rows && x < cols)
        indices.push(v, v + 1, v + cols + 1, v + 1, v + cols + 2, v + cols + 1);
    }
  const buffer = (type, values) => {
    g.bindBuffer(type, g.createBuffer());
    g.bufferData(type, values, g.STATIC_DRAW);
  };
  buffer(g.ARRAY_BUFFER, new Float32Array(vertices));
  buffer(g.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices));
  g.enableVertexAttribArray(0);
  g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
  g.bindTexture(g.TEXTURE_2D, g.createTexture());
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
  for (let k of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T])
    g.texParameteri(g.TEXTURE_2D, k, g.CLAMP_TO_EDGE);
  const uniform = Object.fromEntries(
    ["cam", "actor", "action", "mood", "prop"].map((k) => [
      k,
      g.getUniformLocation(prog, k),
    ]),
  );
  let previous;
  return (s, t, amp) => {
    if (previous !== s.m || s.m.video) {
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, s.m.el);
      previous = s.m;
    }
    const u = t / s.duration,
      b = Math.tanh(5 * (u - 0.5)),
      sil = s.gesture === "still",
      power = sil ? 0 : s.strength;
    let open = amp,
      round = 0;
    if (s.events.length) {
      open = 0;
      const v = t - s.offset;
      for (const [ph, a, h] of s.events) {
        if (a - 0.08 > v || h + 0.08 < v) continue;
        const w = Math.exp(
          -(((v - (a + h) / 2 + 0.022) / Math.max(0.043, (h - a) * 0.64)) ** 2),
        );
        if ("ou".includes(ph)) round = Math.max(round, w);
        open = Math.max(
          open,
          w *
            ("a".includes(ph)
              ? 0.99
              : "eoiu".includes(ph)
                ? 0.59
                : "bmpβ .^$ˈ".includes(ph)
                  ? 0
                  : 0.13),
        );
      }
    } else if (!s.voice && s.gesture === "talk")
      open = 0.22 + 0.54 * Math.abs(Math.sin(t * 13));
    const a =
      power *
      (s.gesture === "deny"
        ? 0.215 * Math.sin(7 * t)
        : 0.068 * b + 0.035 * Math.sin(t * 2.5));
    const pitch =
      power *
      (s.gesture === "nod"
        ? 0.18 * Math.sin(6 * t)
        : 0.034 * Math.sin(t * 3.6) + open * 0.035);
    const fixed = s.camera === "fixed";
    g.uniform4f(
      uniform.cam,
      s.camera === "pan" ? 0.087 * b : 0,
      0,
      fixed
        ? 1.02
        : s.camera === "pan"
          ? 1.14
          : 1.045 + 0.105 * (s.camera === "out" ? 1 - u : u),
      0,
    );
    g.uniform4f(uniform.actor, ...s.mouth, s.size, s.tilt || 0);
    g.uniform2f(uniform.prop, ...s.hand);
    g.uniform4f(
      uniform.action,
      a,
      pitch,
      power * 0.028 * Math.sin(2.25 * t),
      s.gesture === "listen" ? 0 : open * power,
    );
    g.uniform4f(
      uniform.mood,
      0.037 * b * power,
      power * (s.gesture === "reach" ? 0.207 : 0.018) * b,
      round * power,
      power * Math.exp(-1 * (((t - 0.86) % 3.31) / 0.068) ** 2),
    );
    g.clear(g.COLOR_BUFFER_BIT);
    g.drawElements(g.TRIANGLES, indices.length, g.UNSIGNED_SHORT, 0);
    ctx.drawImage(surface, 0, 0);
  };
}
let drawGL;
try {
  drawGL = sceneGL();
} catch (e) {
  console.warn(e);
}
function draw(s, t, amp = 0) {
  ctx.fillStyle = "#0a101a";
  ctx.fillRect(0, 0, W, H);
  if (!s) {
    ctx.fillStyle = "#74e1cc";
    ctx.font = "bold 44px system-ui";
    ctx.textAlign = "center";
    ctx.fillText("VideoScope", 640, 338);
    ctx.fillStyle = "#b7c6da";
    ctx.font = "25px system-ui";
    ctx.fillText("Añade un plano para empezar", 640, 395);
    return;
  }
  if (drawGL) drawGL(s, t, amp);
  else ctx.drawImage(s.m.el, 0, 0, W, H);
  if ($("subs").checked && s.line && t >= s.offset) {
    ctx.textAlign = "center";
    ctx.lineJoin = "round";
    ctx.lineWidth = 7;
    ctx.font = "bold 36px sans-serif";
    ctx.strokeStyle = "#111";
    ctx.fillStyle = "white";
    let lines = [""];
    for (const word of s.line.toUpperCase().split(/\s+/)) {
      let i = lines.length - 1;
      if (ctx.measureText(lines[i] + " " + word).width > 1110 && lines[i])
        lines.push(word);
      else lines[i] += (lines[i] ? " " : "") + word;
    }
    const count = Math.ceil(lines.length / 2),
      which = Math.min(
        count - 1,
        Math.floor(
          (Math.max(0, t - s.offset) / Math.max(0.1, s.duration - s.offset)) *
            count,
        ),
      );
    const part = lines.slice(which * 2, which * 2 + 2);
    part.forEach((l, i) => {
      let y = 650 - 43 * (part.length - 1 - i);
      ctx.strokeText(l, 640, y, 1110);
      ctx.fillText(l, 640, y, 1110);
    });
  }
}
async function unzip(file) {
  if (file.size > 400 * 1024 * 1024) throw Error("ZIP superior a 400 MB.");
  const buf = await file.arrayBuffer(),
    view = new DataView(buf),
    u = (i) => view.getUint16(i, true),
    d = (i) => view.getUint32(i, true),
    dec = new TextDecoder(),
    entries = new Map();
  let p = buf.byteLength - 22;
  while (p >= 0 && p > buf.byteLength - 65558 && d(p) !== 0x06054b50) p--;
  if (p < 0 || d(p) !== 0x06054b50) throw Error("Archivo ZIP inválido");
  let cursor = d(p + 16);
  for (let n = 0; n < u(p + 10); n++) {
    if (d(cursor) !== 0x02014b50) throw Error("Directorio ZIP incompleto");
    const filename = dec.decode(
      new Uint8Array(buf, cursor + 46, u(cursor + 28)),
    );
    entries.set(filename, cursor);
    cursor += 46 + u(cursor + 28) + u(cursor + 30) + u(cursor + 32);
  }
  let budget = 180 * 1024 * 1024;
  return async (name, type) => {
    const entry = entries.get("scene8/" + name);
    if (entry == null) throw Error("Falta " + name + " en el proyecto V8.");
    const pos = d(entry + 42),
      a = pos + 30 + u(pos + 26) + u(pos + 28),
      size = d(entry + 24),
      codec = u(entry + 10);
    if (
      ![0, 8].includes(codec) ||
      size > 16000000 ||
      size > budget ||
      d(pos) !== 0x04034b50
    )
      throw Error("Entrada no admitida.");
    let blob = new Blob([buf.slice(a, a + d(entry + 20))], { type });
    if (codec === 8) {
      const r = blob
          .stream()
          .pipeThrough(new DecompressionStream("deflate-raw"))
          .getReader(),
        parts = [];
      let total = 0;
      while (true) {
        const next = await r.read();
        if (next.done) break;
        total += next.value.length;
        if (total > size) {
          await r.cancel();
          throw Error("Tamaño ZIP incompatible.");
        }
        parts.push(next.value);
      }
      blob = new Blob(parts, { type });
    }
    if (blob.size !== size) throw Error("Entrada truncada");
    budget -= size;
    return type ? dataURL(blob) : blob.text();
  };
}
async function v8(file) {
  const read = await unzip(file),
    plan = JSON.parse(await read("montaje.json")),
    cast = JSON.parse(await read("cast.json")),
    lines = (await read("guion.txt")).trim().split(/\r?\n/);
  if (!Array.isArray(plan) || plan.length !== lines.length || plan.length > 500)
    throw Error("Montaje y guion no coinciden.");
  const views = [],
    result = [];
  for (let j = 0; j < 9; j++) {
    note("Preparando lámina " + (j + 1) + " de 9");
    const img = (await media(await read(j + ".png", "image/png"))).el,
      w = Math.floor(img.width / 2),
      h = Math.floor(img.height / 2);
    const c = document.createElement("canvas");
    c.width = 960;
    c.height = 540;
    for (let k = 0; k < 4; k++) {
      c.getContext("2d").drawImage(
        img,
        (k % 2) * w + 3,
        Math.floor(k / 2) * h + 3,
        w - 6,
        h - 6,
        0,
        0,
        960,
        540,
      );
      views.push(await media(c.toDataURL("image/jpeg", 0.96)));
    }
  }
  const hands = {
    0: [498, 353],
    3: [570, 453],
    8: [661, 348],
    12: [564, 390],
    18: [233, 430],
    19: [544, 322],
    20: [415, 288],
    24: [521, 431],
    26: [598, 403],
    34: [370, 216],
  };
  for (let i = 0; i < plan.length; i++) {
    const { shot, who, start, end, voice, events } = plan[i],
      s = make(views[shot]);
    const roles = { 0: "IL", 3: "IL", 8: "IL", 11: "ILR" }[shot] || who;
    const face = [5, 7, 15, 30, 35].includes(shot)
      ? null
      : cast[shot]?.[roles.indexOf(who)];
    Object.assign(s, {
      line: lines[i].replace(/^\d+\s+\S+\s+/, ""),
      name: { I: "Inés", R: "Rosa", L: "Leo" }[who] || who,
      duration: end - start,
      offset: voice - start,
      events: face ? events : [],
      voice: await read("voices/" + i + ".wav", "audio/wav"),
      camera: i % 3 ? "in" : "out",
      gesture: hands[shot] ? "reach" : face ? "talk" : "still",
      hand: hands[shot] || s.hand,
    });
    if (face) {
      s.mouth = [
        (face[10] + face[12]) / 2,
        (face[11] + face[13]) / 2 - 0.016 * face[3],
      ];
      s.size = face[3];
      s.tilt = Math.atan2(face[13] - face[11], face[12] - face[10]);
    }
    result.push(validate(s));
  }
  return result;
}
function validate(s) {
  if (
    !s.m ||
    !Number.isFinite(s.duration) ||
    s.duration < 0.25 ||
    s.duration > 300 ||
    !Number.isFinite(s.offset) ||
    s.offset < 0 ||
    s.offset > s.duration ||
    typeof s.name !== "string" ||
    typeof s.line !== "string" ||
    typeof s.voice !== "string" ||
    (s.voice && !/^data:audio\/[a-z0-9.+-]+;base64,/i.test(s.voice)) ||
    ![s.mouth, s.hand].every(
      (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite),
    ) ||
    !Number.isFinite(s.size) ||
    !Number.isFinite(s.strength) ||
    !Array.isArray(s.events) ||
    !s.events.every(
      (x) =>
        Array.isArray(x) &&
        typeof x[0] === "string" &&
        Number.isFinite(x[1]) &&
        Number.isFinite(x[2]),
    )
  )
    throw Error("Datos de plano inválidos.");
  return s;
}
async function restore(file) {
  if (file.size > 450 * 1024 * 1024) throw Error("El proyecto excede 450 MB.");
  const obj = JSON.parse(await file.text());
  if (
    obj.version !== 1 ||
    !Array.isArray(obj.media) ||
    !Array.isArray(obj.shots) ||
    obj.shots.length > 500
  )
    throw Error("Proyecto VideoScope inválido.");
  let images = [];
  for (const item of obj.media) images.push(await media(item));
  return obj.shots.map((s) => validate({ ...s, m: images[s.m] }));
}
function link(blob, name) {
  if (downloadURL) URL.revokeObjectURL(downloadURL);
  const a = $("download");
  a.hidden = false;
  a.download = name;
  a.href = downloadURL = URL.createObjectURL(blob);
  a.textContent = "Descargar " + name;
  a.click();
}
function save() {
  const assets = [...new Set(shots.map((s) => s.m))];
  const data = {
    version: 1,
    media: assets.map((m) => m.data),
    shots: shots.map((s) => ({ ...s, m: assets.indexOf(s.m) })),
  };
  link(
    new Blob([JSON.stringify(data)], { type: "application/json" }),
    "VideoScope-Proyecto.json",
  );
}
function updateClock() {
  $("clock").textContent = clock(time) + " / " + clock(length());
  $("scrub").max = length() || 1;
  $("scrub").value = time;
}
function select(i, position) {
  selected = clamp(i, 0, Math.max(0, shots.length - 1));
  const s = shots[selected];
  time = position ?? start(selected);
  for (const key of fields) {
    $(key).disabled = !s;
    if (s) $(key).value = s[key];
  }
  $("title").textContent = s
    ? "Plano " + String(selected + 1).padStart(2, "0")
    : "Ajustes del plano";
  $("voiceInfo").textContent = s?.voice
    ? s.events.length
      ? "Voz con tiempos de fonemas"
      : "Voz con sincronía por volumen"
    : "Sin voz";
  for (let j = 0; j < $("strip").children.length; j++)
    $("strip").children[j].classList.toggle("on", j === selected);
  const b = $("strip").children[selected];
  if (b)
    $("strip").scrollLeft = Math.max(
      0,
      b.offsetLeft - $("strip").offsetLeft - 60,
    );
  updateClock();
  if (s?.m.video) {
    const v = s.m.el;
    v.onseeked = () => {
      if (!mode && shots[selected] === s) draw(s, time - start(selected));
    };
    v.currentTime = Math.min(
      v.duration - 0.001,
      Math.max(0, time - start(selected)),
    );
  }
  draw(s, time - start(selected));
}
function refresh(i = selected) {
  $("strip").replaceChildren();
  $("total").textContent = shots.length + " planos";
  shots.forEach((s, j) => {
    const b = document.createElement("button"),
      im = new Image(),
      label = document.createElement("span");
    im.src = s.m.thumb;
    im.alt = "";
    label.textContent =
      j +
      1 +
      " · " +
      (s.name || "Plano") +
      " · " +
      s.duration.toFixed(1) +
      " s";
    b.append(im, label);
    b.onclick = () => {
      if (!mode) select(j);
    };
    $("strip").append(b);
  });
  select(i);
}
function busy(on) {
  for (const el of document.querySelectorAll("button,input,select,textarea"))
    if (!["cancel", "stopgen"].includes(el.id)) el.disabled = on;
  $("cancel").hidden = !on || !["play", "record"].includes(mode);
  $("progress").hidden = !on;
  if (!on) $("progress").value = 0;
}
async function job(fn) {
  if (mode) return;
  mode = "loading";
  busy(true);
  try {
    await fn();
  } catch (e) {
    fail(e);
  } finally {
    mode = "";
    busy(false);
  }
}
$("media").onchange = () =>
  job(async () => {
    const a = [];
    for (const file of $("media").files)
      a.push(make(await media(await dataURL(file))));
    const first = shots.length;
    shots.push(...a);
    refresh(first);
    $("media").value = "";
    note("Marca el centro de la boca en el visor para situar al personaje.");
  });
$("project").onchange = () =>
  job(async () => {
    const f = $("project").files[0];
    $("project").value = "";
    if (!f) return;
    const incoming = f.name.toLowerCase().endsWith(".zip")
      ? await v8(f)
      : await restore(f);
    if (!incoming.length) throw Error("El proyecto está vacío.");
    shots = incoming;
    refresh(0);
    note(
      "Proyecto abierto · " +
        shots.length +
        " planos. El ZIP importa voces individuales y permite reordenarlas.",
    );
  });
$("voice").onchange = () =>
  job(async () => {
    const s = shots[selected],
      f = $("voice").files[0];
    if (!s || !f) return;
    const data = await dataURL(f),
      ac = new AudioContext();
    try {
      const audio = await ac.decodeAudioData(await f.arrayBuffer());
      if (audio.duration > 299)
        throw Error("Divide la voz en fragmentos de menos de 299 s.");
      s.voice = data;
      s.duration = Math.max(s.duration, audio.duration + 0.1);
      s.events = [];
      s.offset = 0;
      s.gesture = "talk";
      refresh();
    } finally {
      await ac.close();
      $("voice").value = "";
    }
  });
$("mute").onclick = () => {
  let s = shots[selected];
  if (s) {
    s.voice = "";
    s.events = [];
    s.offset = 0;
    refresh();
  }
};
$("save").onclick = () => {
  if (shots.length) save();
  else note("Añade un plano antes de guardar.");
};
$("copy").onclick = () => {
  if (shots.length) {
    shots.splice(selected + 1, 0, { ...shots[selected] });
    refresh(selected + 1);
  }
};
$("remove").onclick = () => {
  shots.splice(selected, 1);
  refresh();
};
for (const [id, dir] of [
  ["back", -1],
  ["next", 1],
])
  $(id).onclick = () => {
    let j = selected + dir;
    if (!shots[j]) return;
    [shots[j], shots[selected]] = [shots[selected], shots[j]];
    refresh(j);
  };
for (const k of fields)
  $(k).onchange = () => {
    const s = shots[selected];
    if (!s) return;
    s[k] = ["size", "strength", "duration"].includes(k)
      ? clamp(Number($(k).value), Number($(k).min), Number($(k).max))
      : $(k).value;
    s.offset = Math.min(s.duration - 0.05, s.offset);
    refresh();
    if (k === "line" && s.voice)
      note(
        "Cambiaste el subtítulo. Para sustituir el diálogo, añade otra voz.",
      );
  };
$("subs").onchange = () => draw(shots[selected], time - start(selected));
screenCanvas.onclick = (e) => {
  if (mode || !shots.length) return;
  const r = screenCanvas.getBoundingClientRect(),
    s = shots[selected];
  const point = [
    (960 * (e.clientX - r.left)) / r.width,
    (540 * (e.clientY - r.top)) / r.height,
  ];
  s[$("anchor").value] = point;
  if ($("anchor").value === "hand") s.gesture = "reach";
  else s.tilt = 0;
  refresh();
  ctx.strokeStyle = "#56ffdc";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc((point[0] * W) / 960, (point[1] * H) / 540, 13, 0, Math.PI * 2);
  ctx.stroke();
  note("Punto marcado. Pulsa Ver para revisar la actuación.");
};
function locate(at) {
  let t = 0;
  for (let i = 0; i < shots.length; i++) {
    t += shots[i].duration;
    if (t > at) return i;
  }
  return Math.max(0, shots.length - 1);
}
$("scrub").oninput = () => {
  const t = Number($("scrub").value);
  select(locate(t), t);
};
$("new").onclick = () => {
  if (confirm("¿Vaciar el montaje actual? Guarda primero los cambios.")) {
    shots = [];
    refresh();
    note("Añade un plano.");
  }
};
$("cancel").onclick = () => (abortExport = true);
async function run(record) {
  if (mode || !shots.length) return;
  const one = record && $("scope").value === "one",
    from = record ? (one ? start(selected) : 0) : time >= length() ? 0 : time,
    until = one ? start(selected + 1) : length();
  mode = record ? "record" : "play";
  abortExport = false;
  busy(true);
  let stream, prev, ac;
  try {
    note("Preparando las voces…");
    ac = new AudioContext();
    await ac.resume();
    const output = record ? ac.createMediaStreamDestination() : null,
      meter = ac.createAnalyser(),
      samples = new Uint8Array(512);
    meter.fftSize = 512;
    meter.connect(output || ac.destination);
    const cues = [];
    for (let i = locate(from); i < shots.length && start(i) < until; i++) {
      if (abortExport) return;
      const s = shots[i];
      if (!s.voice) continue;
      const src = ac.createBufferSource();
      src.buffer = await ac.decodeAudioData(
        Uint8Array.from(atob(s.voice.split(",")[1]), (c) => c.charCodeAt(0))
          .buffer,
      );
      const pos = start(i) + s.offset - from,
        skip = Math.max(-pos, 0),
        dur = Math.min(
          src.buffer.duration - skip,
          s.duration - s.offset - skip,
        );
      if (dur > 0) {
        src.connect(meter);
        cues.push([src, Math.max(pos, 0), skip, dur]);
      }
    }
    let rec,
      done,
      chunks = [];
    if (record) {
      stream = screenCanvas.captureStream(24);
      stream.addTrack(output.stream.getAudioTracks()[0]);
      const mimeType = ["video/webm;codecs=vp8,opus", "video/mp4"].find((x) =>
        MediaRecorder.isTypeSupported(x),
      );
      if (!mimeType)
        throw Error("Este navegador no dispone de grabación compatible.");
      rec = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: 4800000,
      });
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      done = new Promise((ok) => (rec.onstop = ok));
      rec.onerror = () => (abortExport = true);
      draw(shots[locate(from)], from - start(locate(from)));
      await new Promise(requestAnimationFrame);
      rec.start(1000);
    }
    note(
      record
        ? "Exportando en tiempo real. Mantén la pestaña visible."
        : "Reproduciendo…",
    );
    const base = ac.currentTime + 0.05;
    for (const [src, pos, skip, dur] of cues) src.start(base + pos, skip, dur);
    let last = -1;
    while (!abortExport) {
      time = Math.min(until, from + Math.max(0, ac.currentTime - base));
      if (time >= until) break;
      const i = locate(time),
        s = shots[i],
        t = time - start(i);
      if (last !== i) {
        prev?.pause();
        prev = s.m.video ? s.m.el : null;
        if (prev) {
          prev.currentTime = t;
          await prev.play();
        }
        last = i;
      }
      meter.getByteTimeDomainData(samples);
      draw(s, t, Math.min(1, Math.max(...samples) / 32 - 4));
      updateClock();
      $("progress").value = (time - from) / (until - from);
      await new Promise(requestAnimationFrame);
    }
    if (rec) {
      rec.stop();
      await done;
      if (!abortExport && chunks.length)
        link(
          new Blob(chunks, { type: rec.mimeType }),
          "VideoScope." + (rec.mimeType.includes("mp4") ? "mp4" : "webm"),
        );
    }
    note(
      abortExport
        ? "Detenido."
        : record
          ? "Exportación terminada."
          : "Fin de reproducción.",
    );
  } catch (e) {
    fail(e);
  } finally {
    prev?.pause();
    stream?.getTracks().forEach((t) => t.stop());
    if (ac) await ac.close();
    mode = "";
    busy(false);
    select(record ? selected : locate(time), record ? start(selected) : time);
  }
}
$("play").onclick = () => run(false);
$("export").onclick = () => run(true);
refresh();
function wan(image) {
  const n = (class_type, inputs) => ({ class_type, inputs });
  const graph = {
    1: n("UNETLoader", {
      unet_name: image
        ? "wan2.1_i2v_480p_14B_fp16.safetensors"
        : "wan2.1_t2v_1.3B_fp16.safetensors",
      weight_dtype: "default",
    }),
    2: n("CLIPLoader", {
      clip_name: "umt5_xxl_fp8_e4m3fn_scaled.safetensors",
      type: "wan",
      device: "default",
    }),
    3: n("VAELoader", { vae_name: "wan_2.1_vae.safetensors" }),
    4: n("CLIPTextEncode", { clip: ["2", 0], text: "{{prompt}}" }),
    5: n("CLIPTextEncode", {
      clip: ["2", 0],
      text: "frozen, still frame, mannequin, deformed fingers, watermark, subtitles, cuts, distorted face",
    }),
    6: n("ModelSamplingSD3", { model: ["1", 0], shift: 8 }),
    7: n("EmptyHunyuanLatentVideo", {
      width: 832,
      height: 480,
      length: 81,
      batch_size: 1,
    }),
    8: n("KSampler", {
      model: ["6", 0],
      positive: ["4", 0],
      negative: ["5", 0],
      latent_image: ["7", 0],
      seed: crypto.getRandomValues(new Uint32Array(1))[0],
      steps: 24,
      cfg: 6,
      sampler_name: "uni_pc",
      scheduler: "simple",
      denoise: 1,
    }),
    9: n("VAEDecode", { samples: ["8", 0], vae: ["3", 0] }),
    10: n("CreateVideo", { images: ["9", 0], fps: 16 }),
    11: n("SaveVideo", {
      video: ["10", 0],
      filename_prefix: "VideoScope",
      format: "mp4",
      codec: "h264",
    }),
  };
  if (image) {
    graph[12] = n("LoadImage", { image });
    graph[13] = n("CLIPVisionLoader", {
      clip_name: "clip_vision_h.safetensors",
    });
    graph[14] = n("CLIPVisionEncode", {
      clip_vision: ["13", 0],
      image: ["12", 0],
      crop: "center",
    });
    graph[7] = n("WanImageToVideo", {
      ...graph[7].inputs,
      start_image: ["12", 0],
      clip_vision_output: ["14", 0],
      positive: ["4", 0],
      negative: ["5", 0],
      vae: ["3", 0],
    });
    Object.assign(graph[8].inputs, {
      positive: ["7", 0],
      negative: ["7", 1],
      latent_image: ["7", 2],
    });
  }
  return graph;
}
function prepare(graph, idea) {
  let found = false;
  const allowed = new Set(
    Object.values(wan("image.png"))
      .map((n) => n.class_type)
      .concat([
        "EmptyHunyuanLatentVideo",
        "VAEDecodeTiled",
        "LoraLoaderModelOnly",
        "ModelSamplingFlux",
      ]),
  );
  for (const [id, n] of Object.entries(graph)) {
    if (!/^\d+$/.test(id) || !allowed.has(n.class_type) || !n.inputs)
      throw Error("Flujo incompatible. Usa nodos locales Wan.");
    for (const v of Object.values(n.inputs))
      if (typeof v === "string" && /(\.\.|:\/\/|^[/\\])/.test(v))
        throw Error("Ruta externa o relativa no permitida.");
    if (n.class_type === "SaveVideo") n.inputs.filename_prefix = "VideoScope";
    if (
      n.class_type === "CLIPTextEncode" &&
      n.inputs.text?.includes("{{prompt}}")
    ) {
      n.inputs.text = n.inputs.text.replaceAll("{{prompt}}", () => idea);
      found = true;
    }
  }
  if (!found) throw Error("Falta {{prompt}} en CLIPTextEncode.");
  return graph;
}
let controller;
$("stopgen").onclick = () => controller?.abort();
$("generate").onclick = () =>
  job(async () => {
    controller = new AbortController();
    const api = async (path, options = {}) => {
      const r = await fetch("http://127.0.0.1:8188/" + path, {
        ...options,
        redirect: "error",
        credentials: "omit",
        signal: controller.signal,
      });
      if (!r.ok)
        throw Error(
          "ComfyUI " + r.status + " · " + (await r.text()).slice(0, 300),
        );
      return r;
    };
    const state = (t) => ($("job").textContent = t);
    $("stopgen").hidden = false;
    try {
      const idea = $("prompt").value.trim(),
        custom = $("workflow").files[0];
      let image;
      if (!idea) throw Error("Describe el plano primero.");
      if ($("reference").checked) {
        const m = shots[selected]?.m;
        if (!m || m.video || custom)
          throw Error(
            "Selecciona una imagen y desactiva el flujo personalizado.",
          );
        const form = new FormData(),
          c = document.createElement("canvas");
        c.width = m.el.width;
        c.height = m.el.height;
        c.getContext("2d").drawImage(m.el, 0, 0);
        form.append(
          "image",
          await new Promise((ok) => c.toBlob(ok)),
          "VS-" + crypto.randomUUID() + ".png",
        );
        image = (
          await (
            await api("upload/image", { method: "POST", body: form })
          ).json()
        ).name;
        if (!image) throw Error("No se pudo guardar la referencia local.");
      }
      const prompt = prepare(
        custom ? JSON.parse(await custom.text()) : wan(image),
        idea,
      );
      const { prompt_id: id } = await (
        await api("prompt", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt }),
        })
      ).json();
      if (!id) throw Error("ComfyUI no aceptó el plano.");
      state("En cola local · " + id);
      for (let i = 0; i < 3600; i++) {
        await new Promise((ok) => setTimeout(ok, 2000));
        const h = (
          await (await api("history/" + encodeURIComponent(id))).json()
        )[id];
        if (!h) continue;
        if (h.status?.status_str === "error")
          throw Error("Falló el modelo. Consulta el registro de ComfyUI.");
        const file = Object.values(h.outputs || {})
          .flatMap((o) => Object.values(o).flat())
          .find(
            (f) => f?.type === "output" && /\.(mp4|webm)$/i.test(f.filename),
          );
        if (!file) {
          if (h.status?.completed)
            throw Error("El flujo no guardó un MP4 o WebM.");
          continue;
        }
        const { filename, subfolder = "" } = file;
        const b = await (
          await api(
            "view?" +
              new URLSearchParams({ filename, subfolder, type: "output" }),
          )
        ).blob();
        const m = await media(
          await dataURL(
            b.slice(
              0,
              b.size,
              /mp4$/i.test(filename) ? "video/mp4" : "video/webm",
            ),
          ),
        );
        shots.push(make(m));
        refresh(shots.length - 1);
        state("Vídeo añadido al montaje.");
        return;
      }
      throw Error("Tiempo agotado. Revisa la cola local.");
    } catch (e) {
      state(
        controller.signal.aborted
          ? "Espera detenida. La tarea puede continuar en ComfyUI."
          : e instanceof TypeError
            ? "Comprueba ComfyUI local, el origen permitido y los modelos instalados."
            : e.message,
      );
    } finally {
      $("stopgen").hidden = true;
    }
  });
if (window.DEMO)
  job(async () => {
    shots = await restore(new Blob([JSON.stringify(window.DEMO)]));
    refresh(0);
    note(
      "Muestra privada · La llave. Pulsa Ver o Nuevo para empezar otro montaje.",
    );
    delete window.DEMO;
  });
