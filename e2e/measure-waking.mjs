/**
 * Measures how long a visitor waits while the database online sleeps (milestone 8 of PLAN.md: "Saving and opening a
 * short link both work from a sleeping database"). It prints every answer of the API, every change of the words on
 * the screen and the wait, and fails after three minutes, when the page gives up too, or when the browser notes an
 * error.
 *
 *   node e2e/measure-waking.mjs save [site]
 *   node e2e/measure-waking.mjs <share code> [site]
 *
 * Without a site it measures https://longhall.dev. "save" opens the options of a car and asks for a short link at once,
 * so that nothing has had time to wake up, and stores one build. A share code opens its short link.
 *
 * Both the database and the API have to sleep at the start, 20 to 35 minutes after the last visit. Asking Azure wakes
 * neither: the first of these has to say "Paused", and the second one 0.
 *
 *   az sql db show --resource-group longhall --server <server> --name longhall --query status --output tsv
 *   az containerapp replica list --name longhall-api --resource-group longhall --query "length(@)" --output tsv
 */
import { chromium } from "@playwright/test";

const [what, site = "https://longhall.dev"] = process.argv.slice(2);
if (!what) {
  console.error("node e2e/measure-waking.mjs save|<share code> [site]");
  process.exit(1);
}

const browser = await chromium.launch({
  channel: "msedge",
  args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"], // the graphics card, although there is no window
});
const page = await browser.newPage();
let from = performance.now();
const say = (text) => console.log(`${((performance.now() - from) / 1000).toFixed(1).padStart(6)} s  ${text}`);

const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (message) => {
  // The browser writes down each 503 by itself, and here a 503 says that the database wakes up.
  if (message.type() === "error" && !message.text().includes("status of 503")) {
    errors.push(message.text());
  }
});
page.on("response", (response) => {
  const { pathname } = new URL(response.url());
  if (pathname.startsWith("/api/")) {
    say(`${response.request().method()} ${pathname}: ${response.status()}`);
  }
});

const saving = what === "save";
const arrived = saving
  ? () => page.locator("#share .short a[href*='/b/']").count()
  : () => page.url().includes("/configure");
if (saving) {
  await page.goto(`${site}/cars/porsche-911-turbo-1975/configure`);
  await page.locator("[popovertarget=share]").click();
  const make = page.getByRole("button", { name: "Make a short link" });
  await make.waitFor();
  from = performance.now();
  await make.click();
} else {
  await page.goto(`${site}/b/${what}`, { waitUntil: "commit" });
}

let words = "";
while (!(await arrived()) && performance.now() - from < 180_000) {
  const parts = await page.locator("#share .short p, app-saved-build p").allInnerTexts();
  const now = parts.join(" ").replace(/\s+/g, " ").trim();
  if (now && now !== words) {
    say(`"${now}"`);
    words = now;
  }
  await page.waitForTimeout(100);
}

const done = await arrived();
say(done ? (saving ? "saved" : "opened") : "gave up");
errors.forEach((error) => console.log(`error: ${error}`));
await browser.close();
process.exit(done && !errors.length ? 0 : 1);
