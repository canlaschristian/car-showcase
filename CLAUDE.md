# Longhall

A 3D car showroom in the browser: Angular and Three.js in front, ASP.NET Core and SQL Server behind. It is online at <https://longhall.dev>. [Architecture](docs/architecture.md) shows all of it in two pages. Read it first, and then the page about what you are going to change:

| Before you change | Read |
|---|---|
| What stands on the page, its look, its addresses, what it does when something fails | [The page](docs/page.md) |
| The hall, the light, the camera, the levels, the loading of the cars | [The engine](docs/engine.md) |
| A car, an option, a price, the API, a table | [The catalogue](docs/catalogue.md) |
| A model, the hall's file, a picture that a program takes | [The models](docs/models.md) |
| The deploy, the Worker, what may wake the database, the notes about visits | [Hosting](docs/hosting.md), and the [runbook](docs/runbook.md) for what is done by hand |
| A test, or whatever a visitor waits for | [Testing and measuring](docs/testing.md), [the budget](docs/performance.md#the-budget) |

These pages tell how it is today. Whoever changes what one of them says changes the page in the same commit. Each [decision](docs/adr) has a short file with its reasons, and a new one starts from `docs/adr/template.md`. [What could come next](docs/next.md) is a list of ideas. [PLAN.md](PLAN.md) is history: how it was built until version 1.0. Take no fact of today from it.

## Rules

1. `main` can always be deployed, and every push to it goes online by itself. **Ask before every merge into `main`.**
2. Angular code never imports Three.js, and engine code never imports Angular. They share one file, `contract.ts`.
3. Whatever a visitor can choose is a row in the database, not a case in the code.
4. Option codes are permanent, because share links contain them.
5. A file under `/models/` is never changed in place. A new version gets a new folder, and the old one stays for one more release. The same goes for the pictures in `/preview/` and `/stills/`.
6. No model enters the project without an entry in `assets/SOURCES.md` and a row in `AssetCredits`.
7. Every visual effect stays inside the [budget](docs/performance.md#the-budget). Measure before and after.
8. Everything here is about cars: features, sample data, test data and examples.
9. No secrets and no personal data in the repository, the logs or the saved builds. Commits use the GitHub noreply address of their author, because the history is public: check `git config user.email` in a new clone.

## Start it on your machine

SQL Server must run on `localhost` and accept your Windows sign-in. After cloning, run `npm ci` in `web/`, in `e2e/` and in `assets/pipeline/`. Then, each in its own terminal:

```powershell
dotnet run --project api/src/Showroom.Api -- --migrate
dotnet run --project api/src/Showroom.Api
npm start --prefix web
```

The first one creates or updates the database `Longhall`, makes its rows equal to the seed files and ends. The API then runs on <http://localhost:5080> and describes itself at `/api/docs`. The page runs on <http://localhost:4200> and sends `/api` on to it. `/hall?perf` shows what a frame takes, and `quality=low` in an address chooses the level.

Some files are made by a program. Make them again after such a change:

| After a change to | Run | It makes |
|---|---|---|
| A seed file | The first command above, start the API, then `npm run catalogue --prefix web` | `web/public/catalogue/catalogue.json`, the cars that the page opens with. Not in git |
| An endpoint or a type that the API returns | `dotnet build api/src/Showroom.Api`, then `npm run client --prefix web` | `shared/openapi.json` and the client in `web/src/app/data/api/`. Both are in git, and CI fails when they are out of date |
| The hall, a car, a paint or a standard option, when it looks different | [The programs that take pictures](docs/models.md#pictures-that-programs-take) | The still pictures, the link previews, the rims on their tiles |
| A script in `web/src/index.html` | `npm test` in `web/`, which names the new fingerprint | A line in `web/public/_headers` |

## Test it

| What | Command |
|---|---|
| API, with the local SQL Server | `dotnet test --solution api/Showroom.slnx` |
| Page, engine and Worker, and every link inside the repository | in `web/`: `npm run lint`, `npm test` and `npm run build` |
| Model scripts, and the finished models | in `assets/pipeline/`: `npm run lint`, `npm test` and `node check-models.mjs` |
| Types of the browser tests | in `e2e/`: `npm run types` |
| Everything together in a browser, in about 25 minutes | in `e2e/`: `npm test`. Stop an API that you started yourself first |

GitHub runs all of them on every push, also in Safari's engine. Look at the result each time, also when only text has changed: `gh run list --limit 3`.

## Easy to get wrong

- **Prettier belongs to `web/` only.** In `e2e/`, in `docs/` and in the other Markdown files it rewrites whole pages.
- **Whoever changes a file in `Data/Migrations` or `Data/Seed` of the API changes the database online** with the next deploy. [Rehearse it](docs/runbook.md#rehearse-a-change-of-the-database) and show what it will do.
- **The free database online sleeps, and each waking costs 1% of the month.** Every call of `/api/v1/status` wakes it. [What else does](docs/hosting.md#the-database-sleeps).
- **An option, a view or a car that a saved build uses can never leave the seed files.**
- **A change of the camera, the lens or what the page covers** also moves the [still pictures](docs/page.md#the-first-seconds).
- **A change of the light** needs a look at every car in each of its paints, and [pictures from before and after](docs/runbook.md#compare-two-versions-of-the-picture).
- **Blender 5.2 is not on the PATH**, and [the tests of its scripts](docs/models.md#prepare-a-car-in-blender) run only on this computer. The sources of the models are only here too: `assets/source/` is outside git.
- **The versions** of the .NET SDK, Node.js and every package are fixed, some of them [for a reason](docs/hosting.md#versions).
