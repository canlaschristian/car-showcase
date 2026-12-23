/**
 * What holds the picture for more than 0.15 s during the tour of /?bench in Safari's engine, as an iPhone 14:
 *
 *   node e2e/safari-freeze.mjs <folder of the old page> <folder of the new page> <run> ...
 *
 * A run is "<old or new>-<level>-<cold or warm>-<direct, later or lost>": with an empty cache of the graphics card or
 * with the one that the runs before have left, and as the first page of a visit, after five others, or after five
 * others and a picture that the graphics card has dropped and brought back.
 */
import { execSync } from "node:child_process";
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { chromium, devices, webkit } from "@playwright/test";

const [oldFolder, newFolder, ...runs] = process.argv.slice(2);
const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".glb": "model/gltf-binary",
  ".jpg": "image/jpeg",
};
/** Hands out a built page as the Worker does, without the API. */
const serve = (folder, port) =>
  createServer((request, response) => {
    const { pathname } = new URL(request.url, "http://localhost");
    let file = join(folder, normalize(pathname));
    if (pathname.startsWith("/api/")) {
      response.writeHead(502).end();
      return;
    }
    if (!existsSync(file) || statSync(file).isDirectory()) {
      if (extname(pathname)) {
        response.writeHead(404).end();
        return;
      }
      file = join(folder, "index.html");
    }
    const keep = /^\/(models|media)\//.test(pathname) ? "public, max-age=31536000, immutable" : "no-cache";
    response.writeHead(200, {
      "Content-Type": TYPES[extname(file)] ?? "application/octet-stream",
      "Content-Length": statSync(file).size,
      "Cache-Control": keep,
    });
    createReadStream(file).pipe(response);
  }).listen(port);
const servers = [serve(oldFolder, 4401), serve(newFolder, 4402)];

/**
 * Writes down each frame that took long, or in which something was drawn in a new way. A Mac's graphics card builds a
 * program of its own for each way: the shader, how the corners lie in memory, the formats of the target, the samples,
 * the blending and what may be written.
 */
const WATCH = `
  const LONG = 100;
  const frames = (window.__frames = []);
  const fresh = () => ({ script: 0, calls: {}, draws: 0, links: 0, ways: [], ticks: 0, uploads: 0, deletes: {}, bitmaps: 0 });
  const before = [];
  let now = fresh();
  let last = 0;
  setInterval(() => now.ticks++, 10);
  const names = new WeakMap();
  const seen = new Set();
  const numbers = new WeakMap();
  let next = 1;
  const numberOf = (thing) => { if (!thing) return 0; if (!numbers.has(thing)) numbers.set(thing, next++); return numbers.get(thing); };
  const state = { program: null, vao: null, target: null, renderbuffer: null, textures: {}, on: {}, blend: "", mask: "1111" };
  const layouts = new WeakMap(), formats = new WeakMap(), targets = new WeakMap();
  const nothing = {};
  const FORMAT = { 0x8058: "rgba8", 0x881a: "rgba16f", 0x8814: "rgba32f", 0x8c3a: "r11g11b10f", 0x81a6: "d24", 0x8cac: "d32f", 0x88f0: "d24s8", 0x81a5: "d16", 0x8229: "r8", 0x8c43: "srgb8a8" };
  const formatOf = (code) => FORMAT[code] ?? "0x" + code.toString(16);
  const after = {
    useProgram: ([program]) => (state.program = program),
    bindVertexArray: ([vao]) => (state.vao = vao),
    bindFramebuffer: ([which, target]) => which !== 0x8ca8 && (state.target = target),
    bindRenderbuffer: ([, buffer]) => (state.renderbuffer = buffer),
    renderbufferStorage: ([, format]) => formats.set(state.renderbuffer, formatOf(format)),
    renderbufferStorageMultisample: ([, samples, format]) => formats.set(state.renderbuffer, formatOf(format) + "x" + samples),
    bindTexture: ([which, texture]) => (state.textures[which] = texture),
    texStorage2D: ([which, , format]) => state.textures[which] && formats.set(state.textures[which], formatOf(format)),
    texImage2D: ([which, , format]) => {
      const texture = state.textures[which >= 0x8515 && which <= 0x851a ? 0x8513 : which];
      if (texture) formats.set(texture, formatOf(format));
      now.uploads++;
    },
    texSubImage2D: () => now.uploads++,
    framebufferTexture2D: ([which, part, , texture]) => attach(which, part, texture),
    framebufferRenderbuffer: ([which, part, , buffer]) => attach(which, part, buffer),
    enable: ([what]) => (state.on[what] = true),
    disable: ([what]) => (state.on[what] = false),
    blendFunc: (args) => (state.blend = args.join(",")),
    blendFuncSeparate: (args) => (state.blend = args.join(",")),
    colorMask: (args) => (state.mask = args.map(Number).join("")),
    vertexAttribPointer: (args) => {
      const of = state.vao ?? nothing;
      const layout = layouts.get(of) ?? {};
      layout[args[0]] = args.slice(1, 5).join(":") + ":" + args[5] % 64;
      layouts.set(of, layout);
    },
    linkProgram: () => now.links++,
    shaderSource: ([shader, source]) => names.set(shader, /SHADER_NAME (\\S+)/.exec(source)?.[1] ?? "?"),
    attachShader: ([program, shader]) => names.set(program, names.get(shader)),
  };
  function attach(which, part, thing) {
    if (which === 0x8ca8 || !state.target) return;
    const parts = targets.get(state.target) ?? {};
    parts[part === 0x8d00 || part === 0x821a ? "depth" : part - 0x8ce0] = formats.get(thing) ?? "?";
    targets.set(state.target, parts);
  }
  const targetNow = () => state.target ? Object.values(targets.get(state.target) ?? {}).join("+") : "canvas";
  const prototype = WebGL2RenderingContext.prototype;
  for (const name of Object.getOwnPropertyNames(prototype)) {
    const { value } = Object.getOwnPropertyDescriptor(prototype, name);
    if (typeof value !== "function") continue;
    const note = after[name];
    const draws = /^draw(Arrays|Elements|RangeElements)/.test(name);
    prototype[name] = function (...args) {
      note?.(args);
      if (name.startsWith("delete")) now.deletes[name] = (now.deletes[name] ?? 0) + 1;
      if (draws) {
        now.draws++;
        const look = targetNow() + (state.on[0x0be2] ? " blend " + state.blend : "") + (state.on[0x809e] ? " coverage" : "") + (state.mask === "1111" ? "" : " mask " + state.mask);
        const layout = JSON.stringify(layouts.get(state.vao ?? nothing) ?? {});
        const key = numberOf(state.program) + " | " + layout + " | " + look;
        if (!seen.has(key)) {
          seen.add(key);
          now.ways.push((names.get(state.program) ?? "?") + "#" + numberOf(state.program) + "@" + look);
        }
      }
      const started = performance.now();
      const result = value.apply(this, args);
      const took = performance.now() - started;
      if (took >= 3) now.calls[name] = (now.calls[name] ?? 0) + took;
      return result;
    };
  }
  const close = ImageBitmap.prototype.close;
  ImageBitmap.prototype.close = function () { now.bitmaps++; return close.call(this); };
  const original = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback) => original((time) => {
    const started = performance.now();
    try { callback(time); } finally { now.script += performance.now() - started; }
  });
  let stop = "", since = 0;
  const picture = () => {
    const time = performance.now();
    const said = document.querySelector("app-bench")?.textContent.trim().slice(0, 50) ?? location.pathname;
    if (said !== stop) { stop = said; since = time; }
    const took = last ? time - last : 0;
    if (took >= LONG || now.ways.length > 0) {
      const showroom = window.__showroom ?? {};
      frames.push({ at: Math.round(time), took: Math.round(took), script: Math.round(now.script), ticks: now.ticks,
        calls: Object.fromEntries(Object.entries(now.calls).map(([name, ms]) => [name, Math.round(ms)])),
        draws: now.draws, links: now.links, uploads: now.uploads, ways: now.ways, waiting: showroom.waiting,
        deletes: now.deletes, bitmaps: now.bitmaps, before: [...before],
        stop, after: Math.round(time - since) });
    }
    last = time;
    before.push([Math.round(took), Math.round(now.script), now.draws, now.uploads, Object.values(now.deletes).reduce((sum, count) => sum + count, 0)]);
    if (before.length > 6) before.shift();
    now = fresh();
    original(picture);
  };
  original(picture);`;

function emptyTheCardsCache() {
  if (process.platform !== "darwin") {
    return "";
  }
  const cache = execSync("getconf DARWIN_USER_CACHE_DIR", { encoding: "utf8" }).trim();
  const found = execSync(`find "${cache}" -name "com.apple.metal*" -maxdepth 4 2>/dev/null || true`, { encoding: "utf8" });
  const folders = found.split("\n").filter(Boolean);
  for (const folder of folders) {
    execSync(`rm -rf "${folder}"`);
  }
  return `, emptied ${folders.map((folder) => folder.replace(cache, "")).join(", ") || "nothing"}`;
}

const { defaultBrowserType, ...iphone } = devices["iPhone 14"];
for (const run of runs) {
  const [program, level, cache, when] = run.split("-");
  const emptied = cache === "cold" ? emptyTheCardsCache() : "";
  const browser = process.env.EDGE
    ? await chromium.launch({ channel: "msedge", args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"] })
    : await webkit.launch();
  const page = await browser.newPage(iphone);
  await page.addInitScript({ content: WATCH });
  const site = `http://localhost:${program === "old" ? 4401 : 4402}`;
  if (when !== "direct") {
    for (const address of ["/", "/hall", "/cars/porsche-911-turbo-1975/configure", "/credits", "/hall?perf"]) {
      await page.goto(site + address + (address.includes("?") ? "&" : "?") + `quality=${level}`);
      await page.waitForTimeout(address === "/credits" ? 1000 : 6000);
    }
    if (when === "lost") {
      await page.evaluate(async () => {
        const drop = document.querySelector("canvas").getContext("webgl2").getExtension("WEBGL_lose_context");
        drop.loseContext();
        await new Promise((go) => setTimeout(go, 500));
        drop.restoreContext();
      });
      await page.waitForTimeout(5000);
    }
  }
  await page.goto(`${site}/?bench&quality=${level}`);
  const report = await page
    .waitForFunction(() => document.querySelector("app-bench pre")?.textContent, null, { timeout: 200_000 })
    .then((handle) => handle.jsonValue())
    .catch((error) => `no report: ${error.message.slice(0, 200)}`);
  console.log(`\n== ${run}${emptied}`);
  console.log(
    report
      .split("\n")
      .filter((line) => /worst|^(Street|Opening|911|M3|RX|R8|INT|Hall|All|While)|frames,|Slowest|no report|commit/.test(line))
      .join("\n"),
  );
  const frames = await page.evaluate("window.__frames");
  const long = frames.filter(({ took }) => took >= 100);
  console.log(`${frames.length} frames drew something in a new way or took 100 ms and more, ${long.length} of them so long`);
  for (const frame of frames) {
    const { at, took, script, ticks, calls, draws, links, uploads, ways, waiting, stop, after } = frame;
    const kinds = new Map();
    for (const way of ways) {
      kinds.set(way, (kinds.get(way) ?? 0) + 1);
    }
    const drawn = [...kinds].map(([way, times]) => (times > 1 ? `${times}x ` : "") + way);
    const shown = drawn.slice(0, 12).join("; ") + (drawn.length > 12 ? `; and ${drawn.length - 12} more` : "");
    console.log(
      `${took >= 100 ? "LONG" : "    "} at ${at}, ${took} ms, script ${script}, ticks ${ticks}, draws ${draws}, links ${links}, ` +
        `uploads ${uploads}, waiting ${waiting}, ${stop} +${after} ${JSON.stringify(calls)} NEW ${ways.length}: ${shown}`,
    );
    if (took >= 100) {
      const { deletes, bitmaps, before } = frame;
      console.log(`       deletes ${JSON.stringify(deletes)}, pictures closed ${bitmaps}, before it (ms, script, draws, uploads, deletes): ${JSON.stringify(before)}`);
    }
  }
  await browser.close();
}
servers.forEach((server) => server.close());
