# The catalogue

Cars, options and prices are rows in SQL Server, not cases in the code. This page follows a row from its seed file to the change on the car, and a saved build back into the database. [Architecture](architecture.md) shows where that stands beside the rest.

```mermaid
flowchart LR
  S[Seed files<br/>JSON] -->|migrate| D[(SQL Server)]
  D --> A[API]
  A -->|npm run catalogue| F[Catalogue file]
  F -->|at once| P[Page]
  A -->|prices of today| P
  P -->|effects| E[Engine]
```

## The seed files

They are in [`api/src/Showroom.Api/Data/Seed/`](../api/src/Showroom.Api/Data/Seed):

| File | Holds |
|---|---|
| `cars/<slug>.json` | One car: names, year, words, base price, its bay, its folder of models, its figures with a source each, its six views, and what it charges for each option |
| `option-groups.json` | The groups of options, their options, and what each option changes |
| `bays.json` | The bays in the hall's file, in their order |
| `credits.json` | Who made what. A credit names its car, or no car for what every page shows, such as a font. The foot of the pages to read names the second kind |

After a change, make the rows equal to the files, start the API, and make the catalogue file anew:

```powershell
dotnet run --project api/src/Showroom.Api -- --migrate
dotnet run --project api/src/Showroom.Api
npm run catalogue --prefix web
```

- **The place in a list is the order on the page.** Nobody numbers anything.
- **The loader makes the tables equal to the files** in one transaction: rows that left the files go, and rows that stay keep their id.
- **Codes are permanent**, because links contain them. An option, a view or a car that a saved build uses cannot leave the files any more: the database refuses, and the deploy stops before the new version is online ([ADR 18](adr/0018-two-kinds-of-share-link-and-build-ids-made-by-the-browser.md)).
- **To take a car down**, set its `isPublished` to `false` ([runbook](runbook.md#take-a-car-down)). Its short links then say so. Its bay stays empty, the other cars keep theirs, and the page counts only the cars that are there.
- **A misspelt field stops the program**, because it would otherwise be an empty column that nobody notices.
- **Prices are invented**, in US dollars. The finishes, the other rims and the red calipers cost about the same share of the price on every car.
- **A change here changes the database online** with the next deploy. [Rehearse it](runbook.md#rehearse-a-change-of-the-database) first.

## From a row to a change on the car

An option has one or more effects. Each names what it changes, and how:

| Action | Value | Example | What happens |
|---|---|---|---|
| `color` | A hex colour | `paint-signal-red` → material `Body_Paint` → `#B5121B` | The colour glides there in 0.6 s |
| `number` | A property and a number | `finish-matte` → material `Body_Paint` → `clearcoat` = 0 | The setting of the material changes |
| `intensity` | A number from 0 | `headlights-on` → light `Headlight_Glow` → 300 | The lamp glows this strongly at a car, white in front and red behind, and an eighth of it in the hall. 0 is dark |
| `model-swap` | A file | `rims-mesh` → slot `Wheel_Slots` → `rims/mesh/v1/rim.glb` | The rim is loaded and put on all four wheels, in the size of the car's own. `self` is the car's own |
| `visibility` | 0 or 1 | `wing-none` → node `Part_Rear_Wing` → 0 | The part is hidden. No option uses this yet. It would need [the shadows of the car](engine.md#the-hall-and-its-light) worked out again |
| `texture` | A file | `livery-dots` → material `Body_Paint` → `liveries/dots/v1.webp` | The picture is laid on. No option uses this yet |

| Target | The name refers to |
|---|---|
| `material`, `node` | A material or an object [in the car's file](models.md#in-the-file-of-a-car) |
| `light` | A glowing material: `Headlight_Glow` and `Taillight_Glow` in the car, `Accent_Glow` on the floor around it |
| `wall` | `Light_Wall`, the wall behind the car: `color`, and the number `mode`, 0 in the colour of the paint, 1 white, 2 striped |
| `slot` | `Wheel_Slots`, the four wheels |

Three rules keep this simple:

1. **All options of a group change the same settings, and no two groups change the same setting of the same target.** Another choice then always overwrites the last one, and nothing ever needs undoing. A test checks it on the seed files.
2. **Every name must exist** in the car's file, or be one of the three things that the engine makes: `Light_Wall`, `Accent_Glow` and `Wheel_Slots`. `check-models.mjs` compares them. While the page runs, a missing name is reported, and the rest still works.
3. **One handler for each action** ([handlers.ts](../web/src/showroom/effects/handlers.ts)). The compiler complains when one is missing.

The engine remembers the effects of every car and applies them to each detail level as it comes. `far` has no wheels of its own, so other rims show only on the detailed models.

## Option groups

A group says which control shows it, in which part of the panel it stands, and which views show it:

| Group | Part | Views that show it | Where it is in the others |
|---|---|---|---|
| `paint`, `finish` | Paint | All six | |
| `rims` | Wheels | `side`, `three-quarter`, `front`, `rear`, `detail` | at the sides |
| `caliper` | Wheels | `detail` | behind the rims |
| `headlights` | Light | `front`, `three-quarter` | at the front |
| `taillights` | Light | `rear` | at the back |
| `accent` | Light | All six | |
| `wall` | Light | `side`, `three-quarter`, `front`, `rear`, `detail` | behind the car |

The first view in the list is the one that the page offers when another one hides the group, on a button that names it: *Look closer* for `detail`, or *See the rear*. So it is never `three-quarter`, which makes no English there. `shortLabel` is the name for small screens and for the words about a choice: `caliper` is *Calipers*, `accent` *Outline*, `wall` *Wall*.

`ShownIn` is one column with a list as JSON. An entry is only a code, and no foreign key could point from it to a view, because a view belongs to a car and a group to none. So the seed files are checked when they are read: every car in the showroom has to have each of these views.

## The paints

Four paints are on every car. The fifth belongs to one car alone, because people know the car by it: a test asks for one. It comes last and is never the default. It is a real paint of this car, in the colour that it has on photos in soft daylight. **Every wall has a colour that no other paint's has**, so the car stands out from it, and one that is dark or light enough for [its letters](engine.md#the-hall-and-its-light).

| Car | Its own paint | The real paint |
|---|---|---|
| Porsche | `paint-viper-green` | Vipergrün-Diamant (Viper Green Diamond), code 249 in 1974 and 1975 ([Porsche's list](https://files.porsche.com/f/332100/bfe709c226/911-g-overview-paint-colours.pdf)). Porsche showed the first 911 Turbo in it, in Paris on 3 October 1974 ([Porsche](https://newsroom.porsche.com/en/press-kits/50-years-porsche-turbo/The-beginning-of-the-series.html)) |
| BMW | `paint-salmon-silver` | Lachssilber-metallic (Salmon Silver), code 203, from March 1986 to August 1989 ([1](https://www.e30zone.net/e30wiki/index.php?title=M3), [2](https://bimmertips.com/bmw-e30-m3-paint-color-options/)) |
| Mazda | `paint-montego-blue` | Montego Blue Mica, code M8, in Japan from December 1991 to August 1993 ([1](https://221616.com/catalog/mazda/efinirx7/199112_199710/2501591/), [a car of 1992](https://www.japaneseclassics.com/vehicle/efini-rx-7-type-x/)) |
| Audi | `paint-camouflage-green` | Camouflagegrün Metallic (Camouflage Green), code LX6T ([1](https://www.automotivetouchup.com/touch-up-paint/audi/2017/r8/), [a V10 of 2018](https://autohunter.com/Listing/Details/37084648/6KMile-2018-Audi-R8-V10-Coupe)) |
| Lancia | `paint-ginestra-yellow` | Giallo Ginestra, only on a series of 220 cars from November 1993 ([1](https://www.artcurial.com/en/sales/6446/lots/44-a), [2](https://rmsothebys.com/auctions/mo23/lots/r0144-1994-lancia-delta-hf-integrale-evoluzione-ii-giallo-ginestra)) |

## The views

Each car has six: `three-quarter`, `front`, `side`, `rear`, `top` and `detail`. [The engine](engine.md#the-camera) says what the numbers mean. They were chosen by eye, in the light that a car has at its stop. `detail` is a close view of the wheels. Where the picture is too narrow for both, the camera looks at the front one, so this row also holds how far the front axle lies from the middle of the car (`alongM`). The wheels of `hero.glb` say it.

## The tables

```mermaid
erDiagram
  Bays ||--o| Cars : holds
  Cars ||--o{ CarSpecs : has
  Cars ||--o{ CameraPresets : has
  Cars ||--o{ CarOptions : offers
  OptionGroups ||--o{ Options : contains
  Options ||--o{ OptionEffects : changes
  Options ||--o{ CarOptions : "offered as"
  Cars ||--o{ AssetCredits : credits
  Cars ||--o{ Builds : "saved as"
  CameraPresets ||--o{ Builds : "opens with"
  Builds ||--|{ BuildOptions : contains
  CarOptions ||--o{ BuildOptions : "chosen in"
```

Every rule that SQL Server can check is in the database ([ShowroomDb.cs](../api/src/Showroom.Api/Data/ShowroomDb.cs)), so that no program and no person can write a catalogue that the showroom cannot show:

| Table | What the database refuses |
|---|---|
| `Bays` | Two bays with the same name or place |
| `Cars` | Two cars in one bay |
| `CarSpecs` | A figure with both a number and a text or with neither, or without a source |
| `CameraPresets` | Values outside a sensible range |
| `OptionGroups` | An unknown control or part, or a group that no view shows |
| `Options` | A colour that is not a hex value |
| `OptionEffects` | A value that does not fit the action |
| `CarOptions` | Two defaults in one group for one car |
| `AssetCredits` | A licence that is not on the list. `ChangesMade` holds at most 300 characters |
| `Builds` | A view that this car does not have |
| `BuildOptions` | Two choices in one group, or an option that this car does not offer |

EF Core is used directly ([ADR 4](adr/0004-ef-core-used-directly.md)). What is easy to miss:

- Without `DeleteBehavior.Restrict` on the relations to an option, a car or a view, SQL Server refuses to create `Builds`.
- A unique index over a column that may be empty needs `HasFilter(null)`, or EF Core skips the rows without a value.
- The ids of builds come from the browser in no order, so they are not the clustered key. The time is.
- A migration only adds. Removing a column waits for a later release, so that the version before keeps running.

## The API

ASP.NET Core minimal APIs, one folder for each feature ([ADR 3](adr/0003-one-api-project-with-feature-folders.md)). It describes itself at `/api/docs`.

| Endpoint | Returns | Notes |
|---|---|---|
| `GET /api/v1/showroom` | The bays in order, each with its car | In the catalogue file |
| `GET /api/v1/cars/{slug}` | Everything that the options need, effects included | In the catalogue file too. The page asks once when somebody configures, for the prices of today |
| `GET /api/v1/credits` | Who made what | In the catalogue file |
| `PUT /api/v1/builds/{id}` | The saved build | The browser makes the id |
| `GET /api/v1/builds/by-code/{shareCode}` | The saved build | 404 for an unknown code |
| `GET /api/v1/status` | API, database, commit | Opens the database. Only for the check after a deploy that changed it |
| `GET /health/live` | 200 | For Azure. Never touches the database |

- **It keeps the first three answers for 10 minutes** and sends a tag with them, so that the database sleeps on.
- **Every call needs the Worker's secret.** Without it anybody could go around the Worker and invent the visitor's address, on which the limit of saving relies.
- **The page's client is generated** from [openapi.json](../shared/openapi.json), which the build of the API writes ([ADR 7](adr/0007-typescript-client-generated-from-openapi.md)). After a change of an endpoint or a type:

  ```powershell
  dotnet build api/src/Showroom.Api
  npm run client --prefix web
  ```

  Both files are in git, and CI fails when they are out of date.
- **Kinds are enums** in C# and words in JSON, such as `model-swap`. TypeScript then notices when `contract.ts` knows other ones.
- **A sleeping database must fail with error 40613**, so that the API can answer 503. Azure holds the sign-in for about 16 s before it sends that, so the connection waits 30 s, and EF Core does not try again by itself.
- **`/api/openapi/v1.json` names no server.** By default it would name the API's own address, and the client would put it in front of every path.

## A saved build

It holds a car, the chosen options, a view, the price of each on that day and the total, and nothing about the visitor. It never changes, and is never deleted.

- **The request holds no price.** The API works it out: base price plus options. A group that is left out gets the car's default.
- **The answers:** 201 the first time, 200 for the same build again, 409 when the id exists with another build, 400 with the code that is wrong, 429 above ten saves a minute, 503 with `Retry-After` while the database wakes up, and 503 without it when the free amount of the month is used up. Then the page stops asking.
- **Two equal requests at the same moment:** the second one meets the primary key, reads the stored build and gets 200.
- **The same id goes out again** every 10 s until an answer comes, even when the visitor has changed something since. A changed build gets a new id the next time.
- **A share code** has eight characters, without those that people mix up: 0 and o, 1, i and l. There are about 850 billion.

**Two kinds of link.** The long one (`/cars/…/configure?v=…&o=…`) carries every code and opens at once. The short one (`/b/7kq2m9xt`) keeps the price of that day, but may have to wait until the database is awake. So the page gives everybody the long one, and makes a short one for whoever asks.
