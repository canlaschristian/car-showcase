/**
 * How long the page of an iPhone holds its picture after a tap in Safari's engine, without the hall:
 *
 *   node e2e/safari-taps.mjs <site> [visits]
 *
 * Every other visit first shows, unseen, one line in each size of letters that the pages of a car use. In Edge the first
 * use of a size takes most of the time that the browser needs to work out the places of a new page.
 */
import { chromium, devices, webkit } from "@playwright/test";

const [site, visits = "12"] = process.argv.slice(2);
const kind = process.env.EDGE ? chromium : webkit;
const { defaultBrowserType, ...iphone } = devices["iPhone 14"];
const CAR = "/cars/porsche-911-turbo-1975";

async function visitor() {
  const browser = await kind.launch(process.env.EDGE ? { channel: "msedge" } : {});
  const page = await browser.newPage(iphone);
  await page.route("**/models/**", (route) => route.abort());
  return { browser, page };
}

/** Family, weight, width and size of all words on the pages of a car. */
async function sizes() {
  const { browser, page } = await visitor();
  const all = new Set();
  for (const address of [CAR, `${CAR}/configure`]) {
    await page.goto(site + address);
    await page.waitForTimeout(1500);
    const found = await page.evaluate(() =>
      [...document.querySelectorAll("body *")]
        .filter((element) => [...element.childNodes].some((node) => node.nodeType === 3 && node.data.trim()))
        .map((element) => {
          const { fontFamily, fontWeight, fontStretch, fontSize } = getComputedStyle(element);
          return JSON.stringify({ fontFamily, fontWeight, fontStretch, fontSize });
        }),
    );
    found.forEach((style) => all.add(style));
  }
  await browser.close();
  return [...all].map((style) => JSON.parse(style));
}

const link = (words) =>
  `[...document.querySelectorAll("a, button")].find((e) => e.checkVisibility() && e.textContent.trim().startsWith("${words}")).click()`;
const taps = {
  "the hall to a car": `document.querySelector("app-dial .named a, app-dial a").click()`,
  "to the configurator": link("Configure"),
  "back to the car": link("Back to the car"),
  "to the configurator again": link("Configure"),
};

const styles = await sizes();
console.log(`${kind.name()}, ${styles.length} kinds of letters on the pages of a car`);
const longest = {};
for (let visit = 0; visit < Number(visits); visit++) {
  const warm = visit % 2 === 1;
  const { browser, page } = await visitor();
  await page.goto(`${site}/hall`);
  await page.waitForTimeout(2000);
  if (warm) {
    await page.evaluate((styles) => {
      const box = document.body.appendChild(document.createElement("div"));
      box.style.cssText = "position: absolute; visibility: hidden; contain: strict; width: 0; height: 0";
      for (const style of styles) {
        const line = box.appendChild(document.createElement("span"));
        line.textContent = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789$+.,·";
        Object.assign(line.style, style);
      }
      [...box.children].forEach((line) => line.offsetWidth);
    }, styles);
    await page.waitForTimeout(500);
  }
  for (const [name, tap] of Object.entries(taps)) {
    // The longest time between two pictures in the 0.7 s after the tap, and what the click itself and the first
    // working out of all places take of it.
    const result = await page.evaluate(`(async () => {
      const wait = (ms) => new Promise((done) => setTimeout(done, ms));
      const times = [];
      let watching = true;
      const picture = () => { times.push(performance.now()); if (watching) requestAnimationFrame(picture); };
      requestAnimationFrame(picture);
      await wait(300);
      const at = performance.now();
      ${tap};
      await wait(700);
      watching = false;
      const gaps = times.map((time, k) => time - (times[k - 1] ?? time)).filter((_, k) => times[k] > at);
      return Math.max(...gaps);
    })()`);
    ((longest[name] ??= { cold: [], warm: [] })[warm ? "warm" : "cold"]).push(Math.round(result));
    await page.waitForTimeout(400);
  }
  await browser.close();
}
for (const [name, { cold, warm }] of Object.entries(longest)) {
  console.log(`${name.padEnd(28)} as it is: ${cold.join(", ")} ms   sizes used before: ${warm.join(", ")} ms`);
}
