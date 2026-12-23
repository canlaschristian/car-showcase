/**
 * Visits the page with Safari's engine, as a visitor does, and says what works: the street, the opening, a car, a whole
 * configuration with its save, the sheet under a finger, a picture that the graphics card drops, the pages without the
 * hall, and the tour of /?bench. It saves a picture of each.
 *
 *   node e2e/safari.mjs engine <site> <folder>   Playwright's build of the engine, on any computer that has it
 *   node e2e/safari.mjs safari <site> <folder>   Safari itself, on a Mac with "safaridriver --port 4444"
 *   node e2e/safari.mjs iphone <site> <folder>   Safari on the simulated iPhone that SIMULATOR names, on such a Mac
 *
 * The browser tests run in Chromium, and every browser on an iPhone uses Safari's engine. The script answers as the API
 * itself, because GitHub's Macs run no SQL Server: start the Worker with --var API_ORIGIN:http://localhost:5081.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { devices, webkit } from "@playwright/test";

const [mode, site, folder] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

const PORSCHE = "porsche-911-turbo-1975";
/** What the Porsche costs in Lagoon blue with the rims Mesh. */
const PRICE = 150_450;
/** The options of each save. */
const saves = [];

/** Answers as the API does. The page takes an answer for the API's only when it names a commit. */
const api = createServer(async (request, response) => {
  const answer = (status, body, type = "application/json") => {
    response.writeHead(status, { "Content-Type": type, "X-Api-Commit": "stand-in" });
    response.end(JSON.stringify(body));
  };
  let body = "";
  for await (const part of request) {
    body += part;
  }
  if (request.method === "PUT" && request.url.startsWith("/api/v1/builds/")) {
    const { carSlug, viewCode, optionCodes } = JSON.parse(body);
    saves.push(optionCodes.join("."));
    const lines = optionCodes.map((code) => ({ groupCode: code.split("-")[0], optionCode: code, label: code, price: 0 }));
    const savedAtUtc = new Date().toISOString();
    answer(201, { shareCode: "SAFAR1", carSlug, viewCode, lines, basePrice: PRICE, totalPrice: PRICE, savedAtUtc });
    return;
  }
  const { cars } = await (await fetch(`${site}/catalogue/catalogue.json`)).json();
  const car = cars.find(({ card }) => request.url.endsWith(`/cars/${card.slug}`));
  answer(car ? 200 : 404, car ?? {}, car ? undefined : "application/problem+json");
}).listen(5081);

/** Writes down in the page what its rules refuse, and what its threads answer. */
const WATCH = `
  window.__policy = [];
  document.addEventListener("securitypolicyviolation", (event) =>
    window.__policy.push(event.effectiveDirective + " refused " + event.blockedURI),
  );
  const Kind = window.Worker;
  window.__threads = [];
  window.Worker = class extends Kind {
    constructor(...args) {
      super(...args);
      const thread = { answers: 0, errors: 0 };
      window.__threads.push(thread);
      this.addEventListener("message", () => thread.answers++);
      this.addEventListener("error", () => thread.errors++);
    }
  };`;

/** Playwright's build of the engine. */
async function engine(options) {
  const browser = await webkit.launch();
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const heard = [];
  page.on("pageerror", (error) => heard.push(`error: ${error.message}`));
  page.on("console", (message) => {
    // The engine notes with every such page that its threads may share no memory. No thread here wants to.
    if (["error", "warning"].includes(message.type()) && !message.text().includes("cross-origin isolated")) {
      heard.push(`${message.type()}: ${message.text()}`);
    }
  });
  page.on("requestfailed", (request) => heard.push(`failed: ${request.url()} ${request.failure()?.errorText}`));
  await context.addInitScript({ content: WATCH });
  return {
    name: `WebKit ${browser.version()}`,
    watched: true,
    go: (address) => page.goto(site + address, { waitUntil: "commit" }),
    // As text for the browser's own console: the page's rules forbid it to make a function out of words.
    run: (body, ...args) => page.evaluate(`(function () { ${body} }).apply(null, ${JSON.stringify(args)})`),
    tap: async (path) => {
      const target = page.locator(`xpath=${path}`).first();
      await (options.hasTouch ? target.tap({ timeout: 15_000 }) : target.click({ timeout: 15_000 }));
    },
    picture: async (file) => writeFileSync(file, await page.screenshot()),
    heard: () => heard.splice(0),
    close: () => browser.close(),
  };
}

/** Safari itself, through its own driver. */
async function safari(wanted) {
  const call = async (method, path, body) => {
    const answer = await fetch(`http://localhost:4444${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
    });
    const { value } = await answer.json();
    if (!answer.ok) {
      throw new Error(`${method} ${path}: ${value?.error}, ${value?.message}`);
    }
    return value;
  };
  const { sessionId, capabilities } = await call("POST", "/session", {
    capabilities: { alwaysMatch: { browserName: "Safari", ...wanted } },
  });
  const session = `/session/${sessionId}`;
  await call("POST", `${session}/timeouts`, { script: 60_000, pageLoad: 60_000, implicit: 0 });
  const run = (script, ...args) => call("POST", `${session}/execute/sync`, { script, args });
  return {
    name: `Safari ${capabilities.browserVersion} on ${capabilities.platformName} ${capabilities["safari:platformVersion"] ?? ""}`,
    go: (address) => call("POST", `${session}/url`, { url: site + address }),
    run,
    tap: async (path) => {
      const found = await call("POST", `${session}/element`, { using: "xpath", value: path });
      await call("POST", `${session}/element/${Object.values(found)[0]}/click`, {});
    },
    /** A finger that goes from one point to another in half a second, and rests before it lets go. */
    pull: async ([x, y], [toX, toY]) => {
      const steps = Array.from({ length: 10 }, (_, k) => ({
        type: "pointerMove",
        duration: 50,
        x: Math.round(x + ((toX - x) * (k + 1)) / 10),
        y: Math.round(y + ((toY - y) * (k + 1)) / 10),
      }));
      await call("POST", `${session}/actions`, {
        actions: [
          {
            type: "pointer",
            id: "finger",
            parameters: { pointerType: "touch" },
            actions: [
              { type: "pointerMove", duration: 0, x: Math.round(x), y: Math.round(y) },
              { type: "pointerDown", button: 0 },
              ...steps,
              { type: "pause", duration: 150 },
              { type: "pointerUp", button: 0 },
            ],
          },
        ],
      });
    },
    picture: async (file) => {
      if (process.env.SIMULATOR && mode === "iphone") {
        // The whole screen, with Safari's own bars.
        execFileSync("xcrun", ["simctl", "io", process.env.SIMULATOR, "screenshot", file], { stdio: "ignore" });
      } else {
        writeFileSync(file, Buffer.from(await call("GET", `${session}/screenshot`), "base64"));
        // What stands on the screen of the Mac, which the driver's own picture does not always show.
        execFileSync("screencapture", ["-x", file.replace(".png", "-screen.png")], { stdio: "inherit" });
      }
    },
    heard: () => [],
    close: () => call("DELETE", session),
  };
}

let failed = 0;
function tell(fine, what, more = "") {
  failed += fine ? 0 : 1;
  console.log(`${fine ? "ok " : "NOT"} ${what}${more ? `: ${more}` : ""}`);
}

async function visit(browser, prefix) {
  const { go, run, tap } = browser;
  console.log(`\n== ${browser.name}, ${prefix}`);
  const isPhone = prefix !== "computer";
  let pictures = 0;
  const picture = async (name) => browser.picture(`${folder}/${prefix}-${String(++pictures).padStart(2, "0")}-${name}.png`);
  const state = async () => {
    const text = await run("return JSON.stringify(window.__showroom ?? null)");
    return JSON.parse(text ?? "null");
  };
  /** Waits until the engine says so, and tells how long it took. */
  const until = async (what, test, ms = 60_000) => {
    const started = Date.now();
    for (;;) {
      const now = await state();
      const fine = now && test(now);
      if (fine || Date.now() - started > ms) {
        tell(!!fine, what, fine ? `${Date.now() - started} ms` : JSON.stringify(now)?.slice(0, 900));
        return now;
      }
      await wait(200);
    }
  };
  const words = (path) =>
    run(
      "const found = document.evaluate(arguments[0], document, null, 9, null).singleNodeValue; return found && found.textContent.replace(/\\s+/g, ' ').trim()",
      path,
    );
  const box = async (path) =>
    JSON.parse(
      await run(
        "const { left, right, top, bottom } = document.evaluate(arguments[0], document, null, 9, null).singleNodeValue.getBoundingClientRect(); return JSON.stringify({ left, right, top, bottom })",
        path,
      ),
    );
  const complaints = async () => {
    const page = JSON.parse(await run("return JSON.stringify([window.__policy ?? [], window.__threads ?? []])"));
    const { problems = [] } = (await state()) ?? {};
    const all = [...page[0], ...problems, ...browser.heard()];
    tell(all.length === 0, "no complaint from the page, its rules or the engine", all.join(" | ").slice(0, 1500));
    if (page[1].length > 0) {
      console.log(`    threads: ${JSON.stringify(page[1])}`);
    }
  };
  const step = async (what, work) => {
    try {
      await work();
    } catch (error) {
      tell(false, what, `${error.message}`.slice(0, 700));
      await picture("failed").catch(() => {});
    }
  };
  if (!browser.watched) {
    await step("a page of plain text, to compare the pictures with", async () => {
      await go("/robots.txt");
      await wait(1000);
      await picture("plain-text");
      if (isPhone) {
        // A new iPhone's Safari lays a tip of its own over the page. A tap beside it closes it.
        await browser.pull([200, 60], [200, 60]);
        await wait(1500);
        await picture("plain-text-after-a-tap");
      }
    });
  }

  await step("the street", async () => {
    // Safari's driver runs nothing before a page starts. So the visit begins on a page that loads nothing of the hall,
    // and goes on from there without a new page.
    await go(browser.watched ? "/" : "/credits");
    if (!browser.watched) {
      await run(WATCH);
      await run("history.pushState(null, '', '/'); dispatchEvent(new PopStateEvent('popstate', { state: null }))");
    }
    const facts = JSON.parse(
      await run(
        "const gl = document.createElement('canvas').getContext('webgl2'); const card = gl && gl.getExtension('WEBGL_debug_renderer_info'); return JSON.stringify({ agent: navigator.userAgent, size: innerWidth + ' x ' + innerHeight + ' at ' + devicePixelRatio, touched: matchMedia('(pointer: coarse)').matches, lessMotion: matchMedia('(prefers-reduced-motion: reduce)').matches, webgl2: !!gl, card: card && gl.getParameter(card.UNMASKED_RENDERER_WEBGL), secure: isSecureContext })",
      ),
    );
    console.log(`    ${JSON.stringify(facts)}`);
    tell(facts.webgl2, "this browser has WebGL 2");
    const { quality } = await until("the street stands", (s) => s.arrived && s.place?.at === "entrance", 90_000);
    tell(quality === (facts.touched ? "medium" : "high"), "it starts on the level for this device", quality);
    await until("the detailed models of the first cars have come", (s) => s.waiting === 0 && s.models.some((m) => /(hero|lite)\.glb$/.test(m)));
    await picture("street");
    await complaints();
  });

  await step("the opening", async () => {
    await tap("//a[contains(normalize-space(), 'Open the hall')]");
    await until("the camera has come in through the gate", (s) => s.arrived && s.place?.at === "hall" && s.gate === 1);
    await until("every light wall glows", (s) => s.walls.length === 5 && s.walls.every(({ open }) => open === 1));
    await picture("hall");
    await complaints();
  });

  await step("a car", async () => {
    await tap(`//app-dial//a[contains(@href, '${PORSCHE}')]`);
    await until("the camera stands at the Porsche", (s) => s.arrived && s.place?.slug === PORSCHE);
    await wait(1500);
    await picture("car");
  });

  await step("the configurator", async () => {
    await tap("//a[contains(normalize-space(), 'Configure')]");
    const before = await until("it opens", (s) => s.arrived && s.place?.at === "configure");
    await wait(500);
    await picture("configurator");
    await tap("//label[contains(., 'Lagoon blue')]");
    await until("the paint turns blue", (s) => s.colors[PORSCHE]?.Body_Paint !== before.colors[PORSCHE]?.Body_Paint);
    await tap("//label[contains(., 'Mesh')]");
    await until("the other rims are on the wheels", (s) => s.models.includes("rims/mesh/v1/rim.glb"));
    await wait(1200);
    tell(true, "the total", await words("//p[contains(@class, 'total')]"));
    await picture("blue-with-mesh");
    await complaints();
  });

  if (isPhone) {
    await step("the sheet", async () => {
      const handle = "//button[contains(@class, 'handle')]";
      const open = () => run("return document.querySelector('button.handle').getAttribute('aria-expanded')");
      await tap(handle);
      await wait(600);
      tell((await open()) === "false", "a tap on the handle folds it");
      await picture("folded");
      if (browser.pull) {
        const middle = async () => {
          const { left, right, top, bottom } = await box(handle);
          return [(left + right) / 2, (top + bottom) / 2];
        };
        const [x, y] = await middle();
        await browser.pull([x, y], [x, y - 150]);
        await wait(600);
        tell((await open()) === "true", "a pull upwards opens it");
        const { eye } = await state();
        const width = await run("return innerWidth");
        await browser.pull([width * 0.7, 160], [width * 0.3, 170]);
        await wait(300);
        const after = await state();
        tell(JSON.stringify(after.eye) !== JSON.stringify(eye), "a finger on the picture turns the car", `${eye} to ${after.eye}`);
        tell((await run("return scrollY")) === 0, "and the page stays where it is");
        const [x2, y2] = await middle();
        await browser.pull([x2, y2], [x2, y2 + 150]);
        await wait(600);
        tell((await open()) === "false", "a pull downwards folds it");
      }
      await tap(handle);
      await wait(600);
      tell((await open()) === "true", "a tap opens it again");
    });
  }

  await step("a save", async () => {
    await tap("//button[normalize-space()='Save']");
    let says;
    for (let tries = 0; tries < 50 && !says?.startsWith("Saved"); tries++) {
      await wait(200);
      says = await words("//app-save-status//p");
    }
    tell(says?.startsWith("Saved"), "the page says that it is saved", says);
    tell(/\/b\/SAFAR1$/.test((await words("//app-save-status//a")) ?? ""), "it shows the short link");
    tell(saves.length > 0, "the options that were sent", saves.splice(0).join(" and "));
    await picture("saved");
    await complaints();
  });

  await step("the pages without the hall", async () => {
    for (const address of ["/credits", "/nothing-here"]) {
      await go(address);
      await wait(1500);
      const over = await run("return document.documentElement.scrollWidth - innerWidth");
      tell(over <= 0, `${address} stays inside the window`, `${over} px`);
      await picture(address.slice(1));
      await complaints();
    }
  });

  await step("a dropped picture", async () => {
    await go("/hall?perf");
    const before = await until("the hall stands", (s) => s.arrived && s.place?.at === "hall", 90_000);
    await wait(2500);
    await tap("//button[normalize-space()='Drop the picture']");
    await until("the picture comes back one level lower", (s) => s.arrived && s.quality !== before.quality && s.frames > 0, 30_000);
    await wait(2500);
    await picture("picture-is-back");
    console.log(`    after it: ${browser.heard().join(" | ").slice(0, 600)}`);
  });

  // Twice, because GitHub's Macs are shared, and one tour alone says little about the page.
  for (const round of ["first", "second"]) await step(`the ${round} tour`, async () => {
    await go("/?bench");
    const started = Date.now();
    let report;
    while (!report && Date.now() - started < 420_000) {
      await wait(2000);
      report = await run("return document.querySelector('app-bench pre')?.textContent ?? null");
    }
    tell(!!report, "the tour ends with its report", `${Math.round((Date.now() - started) / 1000)} s`);
    console.log(report ?? "");
    await picture(`${round}-report`);
  });
  await browser.close();
}

if (mode === "engine") {
  await visit(await engine({ ...devices["iPhone 14"] }), "phone");
  await visit(await engine({ ...devices["Desktop Safari"], viewport: { width: 1366, height: 768 } }), "computer");
} else if (mode === "iphone") {
  const wanted = { platformName: "iOS", "safari:useSimulator": true, "safari:deviceUDID": process.env.SIMULATOR };
  await visit(await safari(wanted), "iphone");
} else {
  await visit(await safari({}), "computer");
}
api.close();
console.log(`\n${failed} of the checks failed.`);
process.exitCode = failed > 0 ? 1 : 0;
