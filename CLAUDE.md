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

The first one creates or updates the database `Longhall`, makes its rows equal to the seed files and ends. The API then runs on <http://localhost:5080> and describes itself at `/api/docs`. The page runs on <http://localhost:4200> and forwards `/api` to the API. It starts with the list of cars, `/cars/<slug>/configure` is the page of one car, and `/hall` is the hall. `/hall?perf` adds a panel with the time of a frame, a switch between High and Low, buttons for the views of the car, and *Hall* and *Outside*, which take the camera to the doorway and to the street.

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
| Everything together in a browser | in `e2e/`: `npm test`. It starts the real Worker and the API by itself. |

GitHub runs all of them on every push. Look at the result each time (`gh run list --limit 3`), also when only text has changed: a test that fails by chance shows up there.

## The hall and the models

- **The look:** milestone 3 built a hall after the reference video, and the tag `m3` keeps it. Since milestone 4 the hall is a design of its own that copies nothing of the video's hall: an old brick workshop at blue hour, with steel frames and a floor that mirrors nothing. [The brief](docs/hall-brief.md) says how it was chosen, and [ADR 12](docs/adr/0012-factory-hall-in-baked-light-on-a-matte-floor.md) how its light works.
- **Blender 5.2** is not on the PATH. In PowerShell, `$blender = 'C:\Program Files\Blender Foundation\Blender 5.2\blender.exe'` lets you call it as `& $blender`.
- **The hall** is made by programs, never by hand. `assets/blender/hall.json` describes it in numbers. `hall.py` builds it into a Blender file, `bake.py` bakes the light of its 78 lamps into a picture, `export.py` saves the hall as `export.glb` in the same folder, and `build-car.mjs` compresses both into `web/public/models/hall/<version>/`. `bake.py` saves nothing until its checks pass: its units, the light at 30 points against physics and against the design, the energy, that only lamps glow, and that the street sees the lamps that face it. One command does all four, in about 6 minutes, with Blender from its usual place or from `$env:BLENDER`. From the repository's folder:

  ```powershell
  node assets/pipeline/build-hall.mjs v3
  ```

  It never writes over a file (rule 5): a changed hall gets a new version, and `HALL_FILE` in `web/src/showroom/three-showroom.ts` names the one that the page loads. `--replace` is only for a version that was never online. `& $blender --background --python-exit-code 1 --python assets/blender/test_hall.py` checks that running `hall.py` twice gives the same hall. It runs only here, because GitHub has no Blender.
- **Check the website against Blender:** `& $blender --background assets/source/hall/work.blend --python-exit-code 1 --python assets/blender/render_views.py` renders Blender's own pictures of the four camera points into `assets/source/hall/views/`, in about 20 seconds. Then, with the page running on port 4200, `node e2e/compare-views.mjs` takes the website's pictures of the doorway and the street on Low and fails when one of its areas is more than 10% brighter or darker than in Blender's. The steel is shown, but not counted.
- **The light on a car** is a picture of the hall in its baked light, taken 1.6 m above the car's bay, with the bay's two spotlights as discs 45 cm wide. Steel, shades and glass mirror a picture of the whole hall instead, dimmed in the channels of the steel. The exposure follows the camera: 8 outside, 2 inside.
- **The engine finds the parts by name**, as section 3.3 of the plan lists them. For the hall that happens in `web/src/showroom/stage/hall.ts`. What the engine cannot find or load becomes a `problem` event, and `window.__showroom` lists it.
- **The stand-in car** comes from Khronos (`CarConcept.glb`). `node assets/pipeline/rename-stand-in.mjs` gives its parts this project's names, and `node assets/pipeline/build-car.mjs stand-in v1` made its three files. Only the Porsche is published, and it shows the stand-in until its own model is ready. The other four cars are unpublished.
- **The engine and the page:** the engine is in `web/src/showroom/`, the Angular page in `web/src/app/`, and `contract.ts` is the only file they share. The engine's canvas lies behind every page. Tests read the engine through `window.__showroom`, which can only be read, and `e2e/showroom.ts` has helpers for that.
- **Measure** on `/hall?perf`, where the graphics card draws: in Brave, or in Edge started by Playwright with `channel: 'msedge'` and `headless: false`. Playwright's headless Chromium draws without the graphics card, so its times say nothing. The time of a frame follows the screen that the window is on. Milestone 3 measured on a 180 Hz and a 60 Hz screen; in milestone 4 both places where the window was put ran at 179 Hz. Write the screen's Hz next to the numbers in `docs/performance.md`.
- **The phone** is an iPhone 14 with Brave, which runs on Safari's engine. It drew 30 frames a second on both levels in milestones 3 and 4, while a page without 3D runs at 60 in the same browser. Milestone 10 finds out why. In Low Power Mode, which shows as a yellow battery, Safari's engine allows no more than 30 anyway, so measure with it off. Milestones 3 and 4 measured no laptop.

## Deploy it

- **A push to `main` deploys**, without a manual step and in about 4 minutes, or 6 when the database changes. So ask before every merge into `main`. The site is <https://longhall.canlaschristian.workers.dev>.
- **Wait for a version:** `node web/tools/check-live.mjs https://longhall.canlaschristian.workers.dev (git rev-parse main) --seconds 600` ends when the page and the API of that commit are live.
- **The database online changes only** when a file in `Data/Migrations` or `Data/Seed` of the API has changed. A seed file in another folder would never get there. Before such a merge, [rehearse it](docs/runbook.md#rehearse-a-change-of-the-database) and show what it will do.
- **It sleeps** after 15 quiet minutes, although Azure shows 60, and needs about a minute to wake up. Each waking uses about 1% of the month's free amount. Every call of `/api/v1/status` wakes it. A call of `/api/v1/showroom`, `/api/v1/cars/<slug>` or `/api/v1/credits` wakes it only when the API has no copy of the answer: it keeps one for 10 minutes, and loses them all when it falls asleep itself. The list of cars asks the API nothing, and `/api/docs` and `/api/openapi/v1.json` wake only the API.
- **Azure stores no logs**, because that would cost money. While the API is awake, and for a few minutes after the last call, `az containerapp logs show --name longhall-api --resource-group longhall --tail 100` shows what it wrote.
- **By hand:** going back, looking into the database online, rehearsing a change of the database, renewing the token and setting everything up again are in [docs/runbook.md](docs/runbook.md).

## Good to know

- **The cars** are in `api/src/Showroom.Api/Data/Seed/`: one file for each car in `cars/`, and `bays.json`, `option-groups.json` and `credits.json`. A new paint or price is a change there, and no code.
- **The five models** are downloaded, but not prepared for the hall. Each `assets/source/<slug>/` holds the original and the glTF version, with two pictures of the page on the day of the download. This folder is outside git and exists only on this computer. It also holds the hall's Blender file in `hall/`, the stand-in car in `stand-in/`, and three frames of the reference video in `video/`. `assets/SOURCES.md` lists the files and what to watch out for.
- **Versions** are fixed in `global.json` (.NET SDK), `.nvmrc` (Node.js) and the lock files. The reasons are in [section 2.1 of the plan](PLAN.md#21-the-whole-system).
- **Decisions** are in `docs/adr/`, one short file each. A new one starts from `docs/adr/template.md`.
- **Commits** use the GitHub noreply address of their author, because the history is public. Check `git config user.email` before the first commit in a new clone.
