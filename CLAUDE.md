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

The first one creates or updates the database `Longhall`, makes its rows equal to the seed files and ends. The API then runs on <http://localhost:5080> and describes itself at `/api/docs`. The page runs on <http://localhost:4200> and forwards `/api` to the API. It starts with the list of cars, and `/cars/<slug>/configure` is the page of one car.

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
| Model scripts, on a made-up car | in `assets/pipeline/`: `npm run lint` and `npm test` |
| Everything together in a browser | in `e2e/`: `npm test`. It starts the real Worker and the API by itself. |

GitHub runs all of them on every push. Look at the result each time (`gh run list --limit 3`), also when only text has changed: a test that fails by chance shows up there.

## Deploy it

- **A push to `main` deploys**, without a manual step and in about 4 minutes, or 6 when the database changes. So ask before every merge into `main`. The site is <https://longhall.canlaschristian.workers.dev>.
- **Wait for a version:** `node web/tools/check-live.mjs https://longhall.canlaschristian.workers.dev (git rev-parse main) --seconds 600` ends when the page and the API of that commit are live.
- **The database online changes only** when a file in `Data/Migrations` or `Data/Seed` of the API has changed. A seed file in another folder would never get there. Before such a merge, [rehearse it](docs/runbook.md#rehearse-a-change-of-the-database) and show what it will do.
- **It sleeps** after 15 quiet minutes, although Azure shows 60, and needs about a minute to wake up. Each waking uses about 1% of the month's free amount. Every call of `/api/v1/status` wakes it. A call of `/api/v1/showroom`, `/api/v1/cars/<slug>` or `/api/v1/credits` wakes it only when the API has no copy of the answer: it keeps one for 10 minutes, and loses them all when it falls asleep itself. The list of cars asks the API nothing, and `/api/docs` and `/api/openapi/v1.json` wake only the API.
- **Azure stores no logs**, because that would cost money. While the API is awake, and for a few minutes after the last call, `az containerapp logs show --name longhall-api --resource-group longhall --tail 100` shows what it wrote.
- **By hand:** going back, looking into the database online, rehearsing a change of the database, renewing the token and setting everything up again are in [docs/runbook.md](docs/runbook.md).

## Good to know

- **The cars** are in `api/src/Showroom.Api/Data/Seed/`: one file for each car in `cars/`, and `bays.json`, `option-groups.json` and `credits.json`. A new paint or price is a change there, and no code.
- **The five models** are downloaded, but not prepared for the hall. Each `assets/source/<slug>/` holds the original and the glTF version, with two pictures of the page on the day of the download. This folder is outside git and exists only on this computer. `assets/SOURCES.md` lists the files and what to watch out for.
- **Versions** are fixed in `global.json` (.NET SDK), `.nvmrc` (Node.js) and the lock files. The reasons are in [section 2.1 of the plan](PLAN.md#21-the-whole-system).
- **Decisions** are in `docs/adr/`, one short file each. A new one starts from `docs/adr/template.md`.
- **Commits** use the GitHub noreply address of their author, because the history is public. Check `git config user.email` before the first commit in a new clone.
