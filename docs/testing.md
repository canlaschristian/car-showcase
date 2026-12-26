# Testing and measuring

Which command proves what, how the browser tests are written, and how to measure on a computer and on a phone. [Performance](performance.md) holds the numbers.

## The commands

| What | Command |
|---|---|
| API, with the local SQL Server | `dotnet test --solution api/Showroom.slnx` |
| Page, engine and Worker, and every link inside the repository | in `web/`: `npm run lint`, `npm test` and `npm run build` |
| Model scripts on made-up models, and the hall file in git | in `assets/pipeline/`: `npm run lint` and `npm test` |
| The finished models ([the rules](models.md#checks-that-run-by-themselves)) | in `assets/pipeline/`: `node check-models.mjs` |
| The types of the browser tests | in `e2e/`: `npm run types` |
| Everything together in a browser | in `e2e/`: `npm test` |

The last one starts the real Worker and the API by itself. It needs about 25 minutes, because its browser draws without the graphics card. Stop an API that you started yourself first: on Windows it locks the files that the test's build writes.

| Layer | Tool | What it proves |
|---|---|---|
| API rules | xUnit | Prices, rules of a build, share codes |
| API with a real database | xUnit, SQL Server | Endpoints, constraints, saving twice, conflicts. Your own SQL Server at home, and a container on GitHub |
| Page | Vitest | Stores, links, components with an engine that draws nothing |
| Engine | Vitest, without a browser | Camera, states, effects, levels, shaders that fit Three.js |
| Agreement between parts | Node scripts | The same prices on both sides, a client that matches the API, effects whose targets exist, files within their budget |
| Whole site | Playwright | Journeys, keyboard, contrast, the API blocked, no WebGL 2, a lost graphics card, the weight of the page |

**The 3D part is tested through its state, not through pictures** ([ADR 10](adr/0010-3d-tested-through-state.md)). `window.__showroom` tells the place, the view, the level, the colours and every problem. It can only be read. There is no separate build for tests, because the build that they use is the one that goes online. Pictures are [compared by eye](runbook.md#compare-two-versions-of-the-picture) on a real machine.

## On GitHub

Every push runs all of it ([ci.yml](../.github/workflows/ci.yml)). Five machines share the browser tests, and two more run them in Safari's engine, which every browser on an iPhone uses. Each builds the page itself, and the job `same-page` fails unless all seven built the same one, because the first one's goes online. Look at the result each time (`gh run list --limit 3`), also when only text has changed: a test that fails by chance shows up there.

**Every Monday** two checks look at what is online ([weekly.yml](../.github/workflows/weekly.yml), [runbook](runbook.md#when-the-weekly-check-writes-an-e-mail)). Neither wakes the database:

- `node web/tools/check-links.mjs --outside` asks the pages of others that a visitor can reach. With names of files behind it, it asks those of these files. Without `--outside` it looks at the links inside the repository and at the pages of the site, as `npm test` does.
- `npx playwright test --config live.config.ts --project chromium` in `e2e/` opens the live hall, a car and the pages to read, and fails when the files of the hall take longer than 16 s on a slow line. The same file, `live.ts`, also runs with all other browser tests on every push, without the slow line. So a page that it does not expect shows before the merge.

## The browser tests

They are in `e2e/`, with their helpers in [`showroom.ts`](../e2e/showroom.ts).

- **They have no formatter and no lint.** Write them in the style they have, with single quotes and lines of up to about 115 characters. Do not run Prettier there: with the page's settings it rewrites whole files.
- **They take what they need of a car from the catalogue file** (`catalogue.ts`), such as a paint that costs extra. So a new paint, price or name needs no change there.
- **Each test is a visitor of its own** (`CF-Connecting-IP`, which only the local Worker believes), because all visitors of one address share ten saves a minute.
- **They save builds in your local database**, which stay there.
- **Every test over the hall names its level** (`quality=low`), or the engine would go down a level in the middle of it. On High, a large window keeps the processor busy even after its test has ended, on a busy computer for minutes, and the next test in that browser waits for it.
- **Wait for a state, never for a time:** `standsAt`, `hallAtRest`, `atRest` (nothing moves in the picture and nothing fades on the page), and `standsInDetail` before a short link, because getting the detailed models ready blocks the page for seconds. What the page says while it waits changes too, so wait for the words that stay. `stopTheClock` stops the page's clock for what happens at one moment.
- **Load no more than the test needs.** `withoutModels` keeps the hall away, and `withOnly` leaves only some of the cars in it. Every page gets a cheaper blur (`blurCheaply`).
- **What just fits on your computer does not fit on GitHub.** Each system draws the letters a little wider or narrower. So give words a few pixels to spare, and measure in a window that is a little narrower than the smallest phone (312 px), or with the widest words, such as a day in May.
- **Measure when the page is ready for it.** In a new window it puts what lies on the picture in its place one or two frames later, for which `misplaced` waits. And a picture of the page waits for the typeface, but a box does not: `document.fonts.ready` first.
- **`npm run test:safari`** runs them in Safari's engine. On Windows it downloads the engine first, about 100 MB. What only Chromium can do needs another way there, or `test.skip`. There the Tab key passes by a field that picks a colour. Playwright's engine is not Safari itself, so a phone still has to see the page.

### What checks the look and the access

| File | Checks |
|---|---|
| `accessibility.spec.ts` | Every page with axe, and the words that axe cannot decide, measured in the pixels |
| `contrast.spec.ts` | Every word in twelve windows, over a white 3D picture and a black one |
| `keyboard.spec.ts` | The whole site with the keyboard alone, in the window of a laptop and at a zoom of 200%. It finds what has the focus while nobody can see it |
| `look.spec.ts` | [The rules of the look](page.md#the-look) on every page |
| `weight.spec.ts` | The page against [the budget](performance.md#the-budget) |

### What a new page needs

- A place in the lists of `accessibility.spec.ts`, `contrast.spec.ts` and `keyboard.spec.ts`.
- One `h1`, which gets the focus when the page opens (`core/page-focus.ts`).
- When it waits for something: a place in the two tests of `look.spec.ts` that let nothing jump when it comes.
- A title and words for a chat in `web/worker/preview.ts`.

## What only a person can find out

No program does these two, and nobody has done them yet. Write what they show, with the date, into [what is not known yet](next.md#not-known-yet).

**Watch somebody use the site.** Three to five people, up to half an hour each. One of them should not be a friend, and one should have an Android phone.

1. They open <https://longhall.dev> on their own device. Say one sentence: "Show me a black M3 with red calipers, and send it to me."
2. Say nothing more, also when they get stuck.
3. Write down where they stop, what they press first, and what they say.

**Listen to the site with a screen reader**, in about 20 minutes. On an iPhone that is VoiceOver (*Settings*, *Accessibility*), and on Windows Narrator, which Windows + Ctrl + Enter starts and stops. Go these ways without looking at the screen, and write down every word that is missing, wrong or said twice:

1. The street, *Open the hall*, and what is said on arrival.
2. From car to car with the arrows beside the names, then the name of one.
3. *All options*: a paint, a rim, and the new price.
4. *Share*, and the short link.
5. *How it works*, and the way back to the car.

## Measuring

`docs/performance.md` says [how to measure](performance.md#how-to-measure) and what the words mean. Write every run there: date, commit, device, level and the Hz of the screen.

| Question | Command |
|---|---|
| How a whole tour runs | `node e2e/measure-bench.mjs [site] [level] [--runs=3]`, or `/?bench` in any browser |
| Whether a move of the camera holds a frame | `node e2e/measure-moves.mjs [site] [level]`, with `--late` while detailed models come, with `--opening` for the opening |
| How fast the car answers a choice | `node e2e/measure-choices.mjs [site] [level]` |
| What a wall costs that changes its colour | `node e2e/measure-relight.mjs [site] [level]` |
| How long a first visit waits | `node e2e/measure-loading.mjs [site] [address …]`, on the built page (`npm run build`, then `npx wrangler dev`, both in `web/`). Run it before and after a change of the loading, because no test at GitHub knows a graphics card |
| How often a move flashes | `node e2e/measure-flashes.mjs [opening\|walk\|flights] [site]` |
| How long a short link waits for the sleeping database | `node e2e/measure-waking.mjs save` |

**On a computer**

- **Measure a production build:** `npm start --prefix web -- --configuration production --port 4201`. The development build adds work to every frame.
- **Only the files of `npm run build` tell the size of a download.** The page that `npm start` serves has no packed models and takes the plain ones.
- **The scripts open Edge** on the graphics card, in a window that fills the screen. Playwright's own Chromium draws without the graphics card, so its times say nothing about frames. Edge without a window draws on the graphics card too with `--use-angle=d3d11 --ignore-gpu-blocklist`, which is enough to see whether a click holds a frame.
- **Close every other program that uses the graphics card first.** One that ran beside the browser made a single move show up to 28 pictures twice.
- **Take several runs.** This computer shows a late frame by itself now and then, also in a hall that stands still.
- The time of a frame follows the screen that the window is on.

**On a phone**

An iPhone 14 with Brave, which runs on Safari's engine, measures on the live site: it cannot open a page from this computer, because Windows treats the home Wi-Fi as a public network.

- Upright, at 100% page zoom, off the charger for about 20 minutes, with Low Power Mode off and *Auto-Lock* long enough. In Low Power Mode, and right after charging, it draws only 30 frames a second on every level. Write down the battery.
- Upright, the `?perf` panel covers most of the hall, and its lowest buttons come when you scroll in it.
- On its side the page gets 750 px, not 844, because Safari's engine keeps it clear of the notch. To see a light wall whole there, zoom the page out to 50% in Brave's menu.

No laptop has been measured yet.
