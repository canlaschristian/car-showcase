# Longhall

A 3D car showroom in the browser: Angular and Three.js in front, ASP.NET Core and SQL Server behind. [PLAN.md](PLAN.md) is the agreed plan. Before you change anything, read there "How to use this plan", sections 1 to 4 and the current milestone.

## Rules for every milestone

1. `main` can always be deployed, and every milestone ends with a tag you can go back to.
2. Angular code never imports Three.js, and engine code never imports Angular. They share one file, `contract.ts`.
3. Whatever a visitor can choose is a row in the database, not a case in the code.
4. Option codes are permanent, because share links contain them.
5. A file under `/models/` is never changed in place. A new version gets a new folder, and the old one stays for one more release.
6. No model enters the project without an entry in `assets/SOURCES.md` and a row in `AssetCredits`.
7. Every visual effect stays inside the [performance budget](PLAN.md#36-performance-budget). Measure before and after.
8. Everything here is about cars: features, sample data, test data and examples.
9. No secrets and no personal data in the repository, the logs or the saved builds.

## Start it on your machine

SQL Server must run on `localhost` and accept your Windows sign-in. After cloning, run `npm ci` in `web/`, in `e2e/` and in `assets/pipeline/`. Then, each in its own terminal:

```powershell
dotnet run --project api/src/Showroom.Api -- --migrate
dotnet run --project api/src/Showroom.Api
npm start --prefix web
```

The first one creates or updates the database `Longhall`, makes its rows equal to the seed files and ends. The API then runs on <http://localhost:5080> and describes itself at `/api/docs`. The page runs on <http://localhost:4200> and forwards `/api` to the API. `/` leads to `/hall`, the hall, whose dial names its cars. `/cars/<slug>` is the page of one car, `/cars/<slug>/configure` its configurator, with a panel of its options, specifications and price beside the car and a bar with the five views and the neighbouring cars, and `/credits` names the author, source, licence and changes of each model. `/hall?perf` adds a panel with the time of a frame, a switch between High and Low, a group for each car with its five views, its four paints and two names for its wall, its own and the widest, then *Fade up* and *Fade down* for the light walls, and *Hall* and *Outside*, which take the camera to the doorway and to the street. On a small screen the panel scrolls.

Some files are made by a program. Make them again after such a change:

| After a change to | Run | It makes |
|---|---|---|
| A seed file, and once after cloning | The first command above, start the API, then `npm run catalogue --prefix web` | `web/public/catalogue/catalogue.json`, the cars that the page opens with. Not in git |
| An endpoint or a type that the API returns | `dotnet build api/src/Showroom.Api`, then `npm run client --prefix web` | `shared/openapi.json` and the client in `web/src/app/data/api/`. Both are in git, and CI fails when they are out of date |

## Test it

| What | Command |
|---|---|
| API, with the local SQL Server | `dotnet test --solution api/Showroom.slnx` |
| Page and Worker | in `web/`: `npm run lint`, `npm test` and `npm run build` |
| Model scripts on made-up models, and the hall file in git | in `assets/pipeline/`: `npm run lint` and `npm test` |
| The finished models, by the rules of section 3.7 of the plan | in `assets/pipeline/`: `node check-models.mjs` |
| Everything together in a browser | in `e2e/`: `npm test`. It starts the real Worker and the API by itself, and needs about 6 minutes, because its browser draws without the graphics card. Stop an API that you started yourself first: on Windows it locks the files that the test's build writes. |

GitHub runs all of them on every push. Look at the result each time (`gh run list --limit 3`), also when only text has changed: a test that fails by chance shows up there.

The browser tests in `e2e/` have no formatter and no lint, and Playwright only strips their types. Write them in the style they have, with single quotes and lines of up to about 115 characters, and do not run Prettier there: with the page's settings it rewrites whole files.

## The hall and the models

- **The look:** milestone 3 built a hall after the reference video, and the tag `m3` keeps it. Since milestone 4 the hall is a design of its own that copies nothing of the video's hall: an old brick workshop at blue hour, with steel frames and a floor that mirrors nothing. [The brief](docs/hall-brief.md) says how it was chosen, and [ADR 12](docs/adr/0012-factory-hall-in-baked-light-on-a-matte-floor.md) how its light works.
- **Blender 5.2** is not on the PATH. In PowerShell, `$blender = 'C:\Program Files\Blender Foundation\Blender 5.2\blender.exe'` lets you call it as `& $blender`.
- **The hall** is made by programs, never by hand. `assets/blender/hall.json` describes it in numbers. `hall.py` builds it into a Blender file, and `bake.py` bakes the light of its 78 lamps into one picture and the light of its five light walls into another, `walls.png`, in three layers, because two walls at least 30 m apart share one. `export.py` saves the hall as `export.glb` in the same folder, and `build-car.mjs` compresses them into `web/public/models/hall/<version>/` as `hall.glb`, `light.webp` and `walls.webp`. `bake.py` saves nothing until its checks pass: its units, the light at 30 points against physics and against the design and the light walls' light at 7 more, the energy, that only lamps glow, and that the street sees the lamps that face it. One command does all four, in about 8 minutes, with Blender from its usual place or from `$env:BLENDER`. From the repository's folder, for the next version:

  ```powershell
  node assets/pipeline/build-hall.mjs v4
  ```

  It never writes over a file (rule 5): a changed hall gets a new version, and `HALL_FILE` in `web/src/showroom/three-showroom.ts` names the one that the page loads. `--replace` is only for a version that was never online. `& $blender --background --python-exit-code 1 --python assets/blender/test_hall.py` checks that running `hall.py` twice gives the same hall. It runs only here, because GitHub has no Blender.
- **Check the website against Blender:** `& $blender --background assets/source/hall/work.blend --python-exit-code 1 --python assets/blender/render_views.py` renders Blender's own pictures of the four camera points into `assets/source/hall/views/`, in about 20 seconds. Then, with the page running on port 4200, `node e2e/compare-views.mjs` takes the website's pictures of the same four points on Low, the doorway, the two ends of the walk and the street, and fails when one of its areas is more than 10% brighter or darker than in Blender's. The steel is shown, but not counted.
- **The light on a car** is a picture of the hall in its baked light, taken 1.6 m above the car's bay, with the bay's two spotlights as discs 45 cm wide and the light wall in its colour. It is made again when the wall's colour changes. Steel, shades and glass mirror the hall from `Probe_Hall` and the street from `Probe_Outside` instead, each fitted to its box and dimmed in the channels of the steel, and glass mirrors more at a glancing angle. The exposure follows the camera: 8 outside, 2 inside.
- **Each car casts the shadows** of its own bay's two spotlights and pendant on the floor. The browser works them out once for each model that comes to its bay, as soon as the camera stands. With the soft shadow under the car, that held one frame for 45 to 61 ms on this computer when both cars' detailed models came during a flight. Each bay keeps them in a picture of its own, about 0.7 MB on the graphics card, and the floor's shader has places for five bays. All other light is baked. The accent light, the glowing outline on the floor around the car, shines as bright as a white wall.
- **The light walls** show the car's name on the wall colour of its paint, which each paint has as a row in the seed (rule 3): Signal red has a red wall, Paper white a yellow one. Each wall colours and fades its part of `walls.webp`. The name is drawn in Mona Sans Wide, a family of its own declared with `font-stretch: 125%`, because Safari cannot draw wide type on a canvas, and the page loads the font before it draws the first wall. Where a view of a car or a stop in the hall shows only part of the wall, as on an upright phone, the name shrinks into that part and moves along the wall, down to 20% of its size, and glides there with the camera (`web/src/showroom/stage/name-place.ts`). At a car it fits the view as the database stores it, not as the visitor turns it. In the hall it fits the stop where the visitor stands, the doorway too, or the nearest one while they walk. The pictures of light show it as it was drawn.
- **The engine finds the parts by name**, as section 3.3 of the plan lists them. For the hall that happens in `web/src/showroom/stage/hall.ts`. What the engine cannot find or load becomes a `problem` event, and `window.__showroom` lists it.
- **The stand-in car** came from Khronos (`CarConcept.glb`) and stood in the Porsche's bay until milestone 5, when the Porsche got its own model. Milestone 6 removed its files and its credit, one release later (rule 5). `node assets/pipeline/rename-stand-in.mjs` and `node assets/pipeline/build-car.mjs stand-in v1` would make them again from `assets/source/stand-in/`. The Porsche and the BMW are published; the other three cars are not.
- **A downloaded car** is prepared in Blender by `assets/blender/prepare_car.py`, in eight stages, after its recipe in `assets/blender/cars/<slug>.json`: `& $blender assets/source/<slug>/work.blend --python assets/blender/prepare_car.py`. The tab *Longhall* in the sidebar of the 3D view (N) has a button for each stage, and *Check* shows a tick while the last check passed. Blender keeps the script that it started with, so start it again after a change of the script. The last stage writes `export.glb`. Then `node assets/pipeline/build-car.mjs <slug> <version>` makes `hero.glb`, `lite.glb` and `far.glb`, and `check-models.mjs` checks them. When hero and lite lose triangles, they weigh the normals as well, so that the light stays in the folds of the paint and makes no streaks on the lids. `& $blender --background --factory-startup --python-exit-code 1 --python assets/blender/test_prepare_car.py` tests the script, only here.
- **Rims for other cars:** `assets/blender/export_rim.py` puts the front left rim of a prepared car into `assets/source/rims/<name>/`, without changing the car's file: `& $blender --background assets/source/<slug>/work.blend --python-exit-code 1 --python assets/blender/export_rim.py -- <name>`. Then `node assets/pipeline/build-car.mjs rims/<name> v1` makes `web/public/models/rims/<name>/v1/rim.glb`. The Porsche's rim is `mesh`, the BMW's `turbo`. An option puts a rim on all four wheels: the website measures the car's own rim, gives the other one the same diameter and width, and turns it round on the right-hand side. `& $blender --background --factory-startup --python-exit-code 1 --python assets/blender/test_export_rim.py` tests the script, only here.
- **The engine and the page:** the engine is in `web/src/showroom/`, the Angular page in `web/src/app/`, and `contract.ts` is the only file they share. The engine's canvas lies behind every page. Tests read the engine through `window.__showroom`, which can only be read, and `e2e/showroom.ts` has helpers for that. It also tells which part of the picture the camera keeps free of the car (`covered`), and the colours that the options give each car's materials (`colors`).
- **The look of the page** has its colours and sizes in [section 2.3 of the plan](PLAN.md#23-angular-application), its values in `web/src/styles.css`, and its rules in `e2e/look.spec.ts`, which checks them on every page: one typeface, no text below 12 px, orange for what is chosen, white for where the visitor is, a change under the mouse only where a click changes something, and nothing that leaves its box on seven sizes of phones. A new button takes the class `button`, a small heading the class `label`. A rounded box with a ground gets an opaque border, and a large panel gets no round corners: the first box of a new kind makes the graphics card prepare a shader, and the car would stand still for about 80 ms ([numbers](docs/performance.md#the-first-way-to-the-configurator)).
- **Measure** on `/hall?perf`, where the graphics card draws: in Brave, or in Edge started by Playwright with `channel: 'msedge'` and `headless: false`. Playwright's headless Chromium draws without the graphics card, so its times say nothing. The time of a frame follows the screen that the window is on. Milestone 3 measured on a 180 Hz and a 60 Hz screen; in milestone 4 both places where the window was put ran at 179 Hz. In milestone 5 the browser drew 143 frames a second for a while, also on the list of cars, and later 179 again, as in milestones 6 and 7. `node e2e/measure-moves.mjs` measures the moves of the camera and the first *Configure* there, and `node e2e/measure-choices.mjs` how quickly the car answers a click in the configurator. Close every other program that uses the graphics card first: in milestone 6 one running beside the browser made a single move show up to 28 pictures twice. Write the screen's Hz next to the numbers in `docs/performance.md`.
- **The phone** is an iPhone 14 with Brave, which runs on Safari's engine. It drew 30 frames a second on both levels in milestones 3 and 4, and 60, the speed of its screen, in milestones 5 to 7. Milestone 3 measured with the battery at 5 to 10% and a floor that drew the hall a second time, milestone 4 in Low Power Mode, which shows as a yellow battery and allows Safari's engine no more than 30. In milestone 6 it drew 30 right after charging to 100%, and 60 twenty minutes later, off the charger. In milestone 7 it drew 60 with the battery at 24 to 22%. So measure upright at 100% page zoom, off the charger for about 20 minutes, with Low Power Mode off, and write down the battery. Upright, a light wall does not fit beside the `?perf` panel: to see one whole, turn the phone on its side and zoom the page out to 50% with *Page Zoom* in Brave's menu. Milestones 3 to 7 measured no laptop.

## Deploy it

- **A push to `main` deploys**, without a manual step and in 15 to 25 minutes, because it runs every test of GitHub first, the browser tests too. So ask before every merge into `main`. The site is <https://longhall.dev>, a domain at Cloudflare that the dashboard connects to the Worker ([runbook](docs/runbook.md#7-the-domain)). The Worker's own address, <https://longhall.canlaschristian.workers.dev>, works as well.
- **Wait for a version:** `node web/tools/check-live.mjs https://longhall.dev (git rev-parse main) --seconds 1800` ends when the page and the API of that commit are live.
- **The database online changes only** when a file in `Data/Migrations` or `Data/Seed` of the API has changed. A seed file in another folder would never get there. Before such a merge, [rehearse it](docs/runbook.md#rehearse-a-change-of-the-database) and show what it will do.
- **It sleeps** after 15 quiet minutes, although Azure shows 60, and needs about a minute to wake up. Each waking uses about 1% of the month's free amount. Every call of `/api/v1/status` wakes it. A call of `/api/v1/showroom`, `/api/v1/cars/<slug>` or `/api/v1/credits` wakes it only when the API has no copy of the answer: it keeps one for 10 minutes, and loses them all when it falls asleep itself. The configurator asks it once for its car when it opens, for the prices of today, and works from the catalogue file until the answer comes, or when none comes. The hall, the pages of the cars and the Credits page ask the API nothing, and `/api/docs` and `/api/openapi/v1.json` wake only the API.
- **Azure stores no logs**, because that would cost money. While the API is awake, and for a few minutes after the last call, `az containerapp logs show --name longhall-api --resource-group longhall --tail 100` shows what it wrote.
- **By hand:** going back, looking into the database online, rehearsing a change of the database, renewing the token and setting everything up again are in [docs/runbook.md](docs/runbook.md).

## Good to know

- **The cars** are in `api/src/Showroom.Api/Data/Seed/`: one file for each car in `cars/`, and `bays.json`, `option-groups.json` and `credits.json`. A new paint or price is a change there, and no code.
- **A credit** in `credits.json` names its car, or no car for what every page shows, such as a font. The footer of every page credits the second kind. Its `changesMade` holds at most 300 characters, as its column does.
- **The five models** are downloaded, and the Porsche's and the BMW's are prepared for the hall. Each `assets/source/<slug>/` holds the original and the glTF version, with two pictures of the page on the day of the download. The Porsche's and the BMW's folders also hold `work.blend`, the covered pictures in `textures/` and `export.glb`. This folder is outside git and exists only on this computer. It also holds the hall's Blender file in `hall/`, the stand-in car in `stand-in/`, and three frames of the reference video in `video/`. `assets/SOURCES.md` lists the files and what to watch out for.
- **Versions** are fixed in `global.json` (.NET SDK), `.nvmrc` (Node.js) and the lock files. The reasons are in [section 2.1 of the plan](PLAN.md#21-the-whole-system).
- **Decisions** are in `docs/adr/`, one short file each. A new one starts from `docs/adr/template.md`.
- **Commits** use the GitHub noreply address of their author, because the history is public. Check `git config user.email` before the first commit in a new clone.
