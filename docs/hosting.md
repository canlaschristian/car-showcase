# Hosting and delivery

Where the parts run, what happens on a push to `main`, and why a short link sometimes takes two minutes. [The runbook](runbook.md) says what to do by hand.

```mermaid
flowchart LR
  V[Visitor's browser]
  W[Cloudflare Worker<br/>page, models, catalogue file]
  A[ASP.NET Core API<br/>Azure Container Apps]
  D[(Azure SQL Database)]
  G[GitHub Actions]
  V -->|files| W
  V -->|/api/*| W
  W -->|/api/*| A
  A --> D
  G -->|build, test, deploy| W
  G --> A
```

## Where it runs

| Part | Where | Cost | Limits that matter |
|---|---|---|---|
| Page, models, pictures, catalogue file, `/api`, notes about visits | Cloudflare Worker with static files | $0 | [25 MiB per file; files are free and unlimited](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/), and the Worker answers 100,000 calls a day |
| API | Azure Container Apps, East Asia, a quarter of a processor, 0 to 1 instance | $0 within the [monthly grant](https://learn.microsoft.com/en-us/azure/container-apps/billing) | Sleeps when nobody calls it |
| Database | Azure SQL Database, [free offer](https://learn.microsoft.com/en-us/azure/azure-sql/database/free-tier?view=azuresql) | $0 | Sleeps when nobody asks it. 100,000 vCore-seconds a month |
| Image of the API | GitHub Container Registry | $0 | Public, and built by the .NET SDK, so nobody needs Docker on their machine |
| [longhall.dev](https://longhall.dev) | Cloudflare Registrar | about $12 a year | The dashboard connects it to the Worker ([runbook](runbook.md#7-the-domain)). <https://longhall.canlaschristian.workers.dev> works as well |

[ADR 1](adr/0001-cloudflare-for-files-azure-for-api-and-database.md) says why it is split like that. If the free offer ends, [MonsterASP.NET](https://www.monsterasp.net/Pricing/) hosts .NET with SQL Server for about $30 a year, and does not sleep.

## A push to `main` deploys

It needs no manual step and takes 16 to 19 minutes, because every test runs first. **So ask before every merge into `main`.** The order ([deploy.yml](../.github/workflows/deploy.yml)):

1. **Test everything** ([testing](testing.md#on-github)). Seven machines build the page and test it in a browser, and nothing goes online unless all seven have built the same one. Exactly this page goes online.
2. **Publish the image** of the API.
3. **Change the database**, only when a file in `Data/Migrations` or `Data/Seed` of the API has changed since the commit that changed it last. The database carries that commit as a tag at Azure. The firewall opens for GitHub's machine, `--migrate` runs, and the firewall closes again, even after a failure.
4. **Deploy the API**, then **the page** with its new catalogue file.
5. **Check the live site.** After step 3 that asks `/api/v1/status`. Otherwise it asks `/api/openapi/v1.json` for the commit in its header, which lets the database sleep on.

GitHub signs in to Azure without a stored password, and the API signs in to the database with an identity of its own, which may only read and write rows.

- **Before a merge that changes the database**, [rehearse it](runbook.md#rehearse-a-change-of-the-database) and show what it will do. A seed file in another folder than `Data/Seed` would never get online.
- **Wait for a version.** This ends when the page and the API of that commit are live:

  ```powershell
  node web/tools/check-live.mjs https://longhall.dev (git rev-parse main) --seconds 1800
  ```

- **To go back**, start the deploy of the last good version again, which takes about two minutes ([runbook](runbook.md#go-back-to-an-earlier-version)). Database changes only add things, so the version before keeps running. Once a visitor has saved something that only the newer version has, that deploy stops, and only the page can go back, at Cloudflare.

## What the Worker does

Cloudflare sends every file that exists without running the Worker, and hands it every other path ([index.ts](../web/worker/index.ts)):

| Path | Answer |
|---|---|
| `/api/…` | Passed on to the API, with the secret that both share and the visitor's address |
| `/note` | One line in the log ([below](#how-visits-go)) |
| A path with a file extension | 404. Otherwise the loader of the models would get the start page and fail with a confusing message |
| Any other | The page. The Worker writes into it what a chat shows for this address and which still picture comes first ([the page](page.md#the-first-seconds)). Where the app has no page, the status is 404 |

**What the page may load** is in [`_headers`](../web/public/_headers), and everything else is refused. A new address, a new kind of file or a new inline script needs its place there. The few lines of script in `index.html` are named by their fingerprint, and a test tells the new one when they change. `wrangler dev` reads the file only when it starts. The browser tests run against the real Worker, so a rule that is too strict fails there. Cloudflare can put scripts of its own into the pages of longhall.dev, which no local test sees, so its *Web Analytics* is switched off ([runbook](runbook.md#7-the-domain)).

**What the browser keeps for a year:** models, pictures, the typeface and the program. All of them get a new name when they change. Cloudflare does not compress GLB on the way, so `npm run build` puts a copy packed with gzip beside each model, and the page unpacks it in pieces while it comes. `npm start` has no such copies.

## The database sleeps

**The rule: no health check and no scheduled call may touch the database.** One wake-up uses about 1% of the month's free amount.

| Call | Wakes |
|---|---|
| The hall, the pages of the cars, *How it works*, *Credits* | Nothing: they read the catalogue file |
| `/api/docs`, `/api/openapi/v1.json` | Only the API |
| `/api/v1/showroom`, `/api/v1/cars/<slug>`, `/api/v1/credits` | The API, and the database when the API has no copy of the answer. It keeps one for 10 minutes, and loses them all when it falls asleep |
| Making and opening a short link | Both |
| `/api/v1/status` | Both, every time |

- **When:** the database sleeps after 15 quiet minutes, although Azure shows 60. The API stays up for 5 minutes after the last call and keeps the database awake that long, so both sleep 20 to 35 minutes after the last visit.
- **What it costs a visitor:** whoever makes or opens a short link then waits 70 to 125 s, 15 to 45 of them until Azure has started the API, and 40 to 70 until the database is awake ([numbers](performance.md#waking-up)). They can look around meanwhile. Whoever configures a car wakes both early, because the page asks for the prices of today.
- **What the page does:** it says that it waits after 2 s, asks again every 10 s and gives up after three minutes. These repeats count as saves, of which one address has ten a minute. A link beyond that says so and follows by itself.
- **When the free amount is nearly used up**, Azure writes an e-mail ([runbook](runbook.md#6-two-alerts)). At zero the database stops until the next month, and everything but the short links and the prices of today goes on.

Develop against the SQL Server on your own machine. A query window that is left open on the database online uses up the month in 40 hours.

## How visits go

The page sends short notes to its own Worker: when the first picture stands, at the first step of each kind that the visitor takes from there, and at the first failure of each kind. The Worker writes each as one line, with nothing about the visitor ([ADR 22](adr/0022-the-page-tells-its-own-worker-how-a-visit-goes.md), [how to read them](runbook.md#how-visits-go-and-what-fails)). A new kind or field needs its place in [`note.ts`](../web/worker/note.ts) too, which takes nothing else. At `localhost` the page sends nothing, so `e2e/notes.spec.ts` opens it under `visited.localhost`.

**Azure stores no logs**, because that would cost money. While the API is awake, and for a few minutes after the last call, this shows what it wrote:

```powershell
az containerapp logs show --name longhall-api --resource-group longhall --tail 100
```

## Versions

The versions are fixed in [`global.json`](../global.json) (.NET SDK), [`.nvmrc`](../.nvmrc) (Node.js) and the lock files. Five of them have a reason to stay where they are:

| Part | Why |
|---|---|
| `three`, one exact version | An upgrade can change how light looks. [Compare the pictures](runbook.md#compare-two-versions-of-the-picture) before and after |
| `postprocessing` | It names the highest version of Three.js that it takes, so both go up together |
| `typescript` | Angular takes one version of it only, so it goes up with Angular |
| The packages that begin with `Microsoft.`, and `dotnet-ef` | They go up with the .NET SDK. Version 11 of the one that writes the description of the API does not build here with .NET 10 |
| Blender 5.2 LTS | The scripts were written for it. It has updates until July 2028 |

Small steps come once a month as pull requests, the larger ones are made by hand ([runbook](runbook.md#when-dependabot-opens-pull-requests)).

.NET 10 has support until 14 November 2028, Node.js 26 until 30 April 2029, Angular 22 until June 2028.
