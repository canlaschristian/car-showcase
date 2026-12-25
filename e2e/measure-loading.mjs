/**
 * Measures how long somebody waits on their first visit (section 3.6 of PLAN.md), on a fast line and on two slow ones:
 * for the first picture, for the first words, until every file of the first 3D picture is here, until it shows, and until
 * the still picture before it has gone, because the 3D picture is complete.
 *
 *   node e2e/measure-loading.mjs [site] [address ...] [--runs=3]
 *
 * Without a site it measures http://localhost:8787, where the built page runs behind its Worker: "npm run build" and
 * then "npx wrangler dev", both in web/. Only there the files are as small as a visitor gets them. Without an address it
 * opens the street. Edge draws on the graphics card, without a window, and every visit begins with an empty cache. Three
 * visits on each line take about a minute for an address. It asks the API nothing, so the database can sleep on.
 *
 * GitHub's machines have no graphics card. They would tell how fast their processor gets the shaders ready, so this
 * script is for this computer: run it before every change of the loading, and after it.
 */
import { chromium, devices } from "@playwright/test";

const given = process.argv.slice(2);
const runs = Number(given.find((arg) => arg.startsWith("--runs="))?.slice("--runs=".length) ?? 3);
const site = given.find((arg) => arg.startsWith("http")) ?? "http://localhost:8787";
const asked = given.filter((arg) => !arg.startsWith("http") && !arg.startsWith("--"));
const addresses = asked.length > 0 ? asked : ["/"];

const computer = { viewport: { width: 1366, height: 768 } };
const phone = devices["iPhone 14"];
/** The two slow lines are those of the first words in docs/performance.md, with the same slower processors. */
const lines = [
  { name: "computer, 40 Mbit/s", device: computer, mbit: 40, latency: 20, slower: 1 },
  { name: "phone, 9 Mbit/s", device: phone, mbit: 9, latency: 85, slower: 2 },
  { name: "phone, 1.6 Mbit/s", device: phone, mbit: 1.6, latency: 150, slower: 4 },
];
const moments = ["first picture", "first words", "files here", "3D picture", "complete"];

const browser = await chromium.launch({
  channel: "msedge",
  args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"],
});
const middle = (values) => values.toSorted((one, other) => one - other)[Math.floor(values.length / 2)];
const seconds = (ms) => (ms / 1000).toFixed(2);

console.log(`${site}, ${runs} visits each: the middle one, and the fastest and the slowest. In seconds.\n`);
console.log(["address", "line", ...moments].map((word, k) => word.padEnd(k < 2 ? 22 : 18)).join(""));
for (const address of addresses) {
  for (const line of lines) {
    const visits = [];
    for (let run = 0; run < runs; run++) {
      visits.push(await visit(address, line));
    }
    const cells = moments.map((_, k) => {
      const values = visits.map((visit) => visit[k]);
      return `${seconds(middle(values))} (${seconds(Math.min(...values))}-${seconds(Math.max(...values))})`;
    });
    console.log([address.slice(0, 20).padEnd(22), line.name.padEnd(22), ...cells.map((cell) => cell.padEnd(18))].join(""));
  }
}
await browser.close();

/** One first visit: when each of these moments came, in milliseconds after its start. */
async function visit(address, { device, mbit, latency, slower }) {
  const context = await browser.newContext(device);
  const page = await context.newPage();
  await page.route("**/api/**", (route) => route.abort());
  await page.addInitScript(() => {
    // The words are on the screen with the picture that follows them.
    const once = (name, isThere) => {
      const look = () =>
        isThere() ? requestAnimationFrame(() => performance.mark(name)) : requestAnimationFrame(look);
      look();
    };
    once("words", () => document.querySelector("h1"));
    // It shows before any script of the page runs, and has gone once its last piece has faded.
    let hasShown = false;
    once("complete", () => {
      const shows = document.querySelector(".still") !== null;
      hasShown ||= shows;
      return hasShown && !shows;
    });
  });
  const cdp = await context.newCDPSession(page);
  const bytes = (mbit * 1e6) / 8;
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency,
    downloadThroughput: bytes,
    uploadThroughput: bytes,
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: slower });
  await page.goto(site + address, { waitUntil: "commit" });
  const times = () => {
    const at = (name) => performance.getEntriesByName(name)[0]?.startTime;
    // The third and the fourth are those that the engine marks (MARKS in web/src/showroom/contract.ts).
    const marks = ["first-contentful-paint", "words", "longhall files", "longhall shown", "complete"];
    const found = marks.map(at);
    return found.every((time) => time !== undefined) && found;
  };
  const found = await (await page.waitForFunction(times, null, { timeout: 90_000, polling: 100 })).jsonValue();
  await context.close();
  return found;
}
