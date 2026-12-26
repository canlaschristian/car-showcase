# Longhall

A 3D car showroom in the browser: walk into an old brick workshop at blue hour, stop at one of five cars, and make it yours. Every paint, rim and lamp that you can choose is a row in SQL Server.

**Open it: [longhall.dev](https://longhall.dev)** · [Case study, one page](docs/case-study.md)

![A visitor tries the five paints of a Porsche 911 Turbo. The car glides from red to blue, green, white and black, the light wall behind it changes with each paint, and the price follows.](docs/pictures/paint.gif)

## Try it in 60 seconds

1. [Open the hall](https://longhall.dev) through its glass gate. The dial at the bottom names the cars.
2. Stop at one and choose **See the car**, then **All options**.
3. Change the paint. The wall behind the car changes with it, and the price follows.
4. Press **Share** and **Copy link**. The link holds every choice, so it opens your car at once, on your phone or for somebody else.
5. **Make a short link** keeps the car with its price of today in SQL Server. When nobody has been there for a while, the free database first has to wake up. That takes one to two minutes, and you can look around meanwhile.

## What it shows

- **Real-time 3D:** a [Three.js engine](web/src/showroom) with baked light, three levels of quality and cars that load in small pieces while you walk. It shares one file with the page, [contract.ts](web/src/showroom/contract.ts).
- **Angular signals:** [three small stores](docs/adr/0017-signals-in-three-small-stores.md) hold the state, for example [what you build](web/src/app/data/build-store.ts). The address decides where you are, so *Back* and shared links work.
- **ASP.NET Core API:** [a folder for each feature](api/src/Showroom.Api) and no layers between an endpoint and EF Core. A save that arrives twice is [stored once](api/src/Showroom.Api/Builds/BuildEndpoints.cs).
- **SQL Server constraints:** the [tables](api/src/Showroom.Api/Data/ShowroomDb.cs) refuse what makes no sense, such as a rim in the paint group, two standard paints, or the loss of an option that a saved car uses.
- **Tests:** more than 2,000 on [every push](.github/workflows/ci.yml), against a real SQL Server, in Chromium and in the engine of Safari. They ask the 3D scene for [its state](docs/adr/0010-3d-tested-through-state.md) instead of comparing pictures.
- **Deployment:** a merge into `main` [goes online by itself](.github/workflows/deploy.yml) once every test has passed. It costs $0 a month, and $12 a year for the domain.

```mermaid
flowchart LR
  V[Visitor's browser<br/>Angular + Three.js engine]
  W[Cloudflare Worker<br/>app, models, catalogue file]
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

## From a database row to a change on the car

No line of the program knows the paint *Lagoon blue*. It is an option with two effects, and this is how SQL Server holds them:

| Option | TargetKind | TargetName | Action | ColorHex |
|---|---|---|---|---|
| `paint-lagoon-blue` | `material` | `Body_Paint` | `color` | `#0B4F8A` |
| `paint-lagoon-blue` | `wall` | `Light_Wall` | `color` | `#1E78D2` |

1. The [API](api/src/Showroom.Api/Catalogue/CatalogueEndpoints.cs) sends both rows with the car, and what the paint costs there: $650 on the Porsche, nothing on the Mazda, which wears it as its own.
2. The page draws a [tile](web/src/app/ui/option-tiles.ts) for the option, in the colour that its row in `Options` holds, with its name and its price under it.
3. A click hands the two rows to the engine. It knows six kinds of change, and no option by name. The [handler for colours](web/src/showroom/effects/color-handler.ts) finds the material `Body_Paint` in the car's model, and paint and wall glide to their new colours in 0.6 s.
4. *Make a short link* sends only the codes of the options. The API [adds up the price](api/src/Showroom.Api/Pricing/PriceCalculator.cs) itself.

[Change one of these rows yourself](https://longhall.dev/about/rows), and the car follows. Only you see it.

So a new paint is an entry in [a seed file](api/src/Showroom.Api/Data/Seed/option-groups.json), and a line with its price at [each car](api/src/Showroom.Api/Data/Seed/cars) that offers it. No code changes.

## Measured

| Where, or what | Number |
|---|---|
| Desktop with a Radeon RX 9060 XT, 1920 × 1080, level High | 180 frames a second, as many as its screen shows. The slowest frame of a whole tour took 28 ms, while nothing moved |
| iPhone 14, level Medium | 55 to 58 frames a second. Its screen shows 60 |
| First words on that iPhone over LTE | after 0.5 s |
| First view, with the hall and all five cars | 2.2 MB |
| Every car seen in full detail | 8.3 MB, and 5.8 MB on a phone |
| Lighthouse, on seven pages | 100 for accessibility, best practices and SEO |
| Words over the 3D picture | A contrast of at least 4.5:1, whatever the picture shows, in twelve sizes of windows |

[docs/performance.md](docs/performance.md) says how each number was measured. The iPhone's two are from 24 December 2026, two days before the light and the panel got their present look. No laptop has been measured yet.

## Run it yourself

You need the [.NET SDK](https://dotnet.microsoft.com/download/dotnet/10.0) 10.0.400 or a later 10.0.4xx, [Node.js 26](https://nodejs.org/en/download) and a SQL Server on `localhost` that accepts your Windows sign-in, such as the free [Developer edition](https://www.microsoft.com/sql-server/sql-server-downloads).

```powershell
git clone https://github.com/canlaschristian/car-showcase.git; cd car-showcase
dotnet run --project api/src/Showroom.Api -- --migrate
dotnet run --project api/src/Showroom.Api
```

The second line creates the database `Longhall` and fills it, and the third starts the API. In a second terminal, in the same folder:

```powershell
npm ci --prefix web
npm start --prefix web
```

The showroom then runs on <http://localhost:4200>, and the API describes itself on <http://localhost:5080/api/docs>. [CLAUDE.md](CLAUDE.md) has the other commands, such as those of the tests.

Another SQL Server does as well, for example the LocalDB that comes with Visual Studio. Name it before the second line:

```powershell
$env:ConnectionStrings__Showroom = 'Server=(localdb)\MSSQLLocalDB;Database=Longhall;Integrated Security=true;TrustServerCertificate=true'
```

## Decisions

The reasons are written down, one short page for each of [twenty-four decisions](docs/adr). Good ones to start with:

- [Options describe their effects as rows](docs/adr/0005-options-describe-their-effects-as-rows.md)
- [EF Core used directly](docs/adr/0004-ef-core-used-directly.md), without a repository layer
- [The showroom opens from a file](docs/adr/0006-showroom-opens-from-a-catalogue-file.md), because the free database sleeps
- [The browser makes the id of a saved car](docs/adr/0018-two-kinds-of-share-link-and-build-ids-made-by-the-browser.md), so that a second try saves nothing twice
- [Light worked out once, in Blender](docs/adr/0012-factory-hall-in-baked-light-on-a-matte-floor.md), and checked against physics

## How it works

[Architecture](docs/architecture.md) tells it in two pages: the parts and their borders, who owns what, and the life of a frame, of a choice and of a save. Behind it are pages about [the page](docs/page.md), [the 3D engine](docs/engine.md), [the catalogue and the API](docs/catalogue.md), [the models](docs/models.md), [hosting](docs/hosting.md) and [testing](docs/testing.md), and a [runbook](docs/runbook.md) for what is done by hand. [PLAN.md](PLAN.md) is history: the plan by which version 1.0 was built, in eleven milestones.

## Credits and licences

- **The code** is under the [MIT licence](LICENSE).
- **The cars, the fonts and the pictures are not.** Each keeps the licence of its author. [assets/SOURCES.md](assets/SOURCES.md) lists them, and the [Credits page](https://longhall.dev/credits) names the artists of the five cars.
- **The idea** of a hall that opens before you, with a light wall in the colour of each car's paint, comes from [Bayline](https://github.com/alagappan567/bayline-showcase) by Alagappan SP. None of its code, text or pictures is used here.

Longhall is a non-commercial portfolio project. It is not affiliated with or endorsed by any car maker. The names only say which car is shown, and the prices are invented. If something here is yours and should not be here, write to the [Issues page](https://github.com/canlaschristian/car-showcase/issues), and it comes down.

## How it was made

Made by [Christian Canlas](https://github.com/canlaschristian) with Claude Code, which wrote most of the code. I made the decisions, chose the design, prepared car models in Blender with Claude's scripts, and tested it on real devices.
