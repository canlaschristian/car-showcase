# Architecture

How Longhall works today, in two pages. When this page and the code differ, one of them is wrong: put it right together with your change. The [decisions](adr) say why it is so, and [PLAN.md](../PLAN.md) how it came to be.

| Before you change | Read |
|---|---|
| What stands on the page, and where | [The page](page.md) |
| The hall, the camera, the light, the loading | [The engine](engine.md) |
| Cars, options, prices, the API, the tables | [The catalogue](catalogue.md) |
| A model, the hall's file, a picture of a car | [The models](models.md) |
| Where it runs, how it gets there | [Hosting](hosting.md), and the [runbook](runbook.md) for what is done by hand |
| Anything at all | [Tests](testing.md), and the [budget](performance.md#the-budget) for whatever a visitor waits for |

## The parts and their borders

```mermaid
flowchart LR
  subgraph Browser
    P[Page<br/>web/src/app]
    C{{contract.ts}}
    E[Engine<br/>web/src/showroom]
    P -->|commands| C -->|events| P
    C --- E
  end
  W[Worker<br/>web/worker]
  A[API<br/>api/src/Showroom.Api]
  D[(SQL Server)]
  P -->|files, notes, /api| W -->|with a secret| A --> D
```

| Part | What it does | What it never does |
|---|---|---|
| **Page**, Angular | Words, buttons, prices. The address says where the visitor is, and buttons only navigate | Import Three.js, or tell the engine anything past `SceneBridge` |
| **Engine**, plain TypeScript with Three.js | Draws the hall and the cars, and moves the camera. It reports a click, and the page decides what it means | Import Angular, change the address, know an option by its name |
| **[contract.ts](../web/src/showroom/contract.ts)** | The one file that both know: the commands and the events | |
| **Worker**, at Cloudflare | Answers every address that is no file. Writes the link preview and the first picture into the page, sends `/api` on, takes the notes about how visits go | Store who somebody is |
| **API**, ASP.NET Core | Sends the cars with their options, saves a build and finds it again. A folder for each feature, and EF Core without layers above it | Take a price from the browser |
| **Database** | Holds a row for everything that can be chosen, and refuses what makes no sense | Get a row by hand: they come from the [seed files](../api/src/Showroom.Api/Data/Seed) |
| **Programs in [assets/](../assets)** | Build the hall in Blender, prepare the cars, make the files small, check them | Run online |

ESLint and an architecture test guard these borders. Three files are made from others, never by hand: the catalogue file with which the page opens (from the API's answers), [openapi.json](../shared/openapi.json) (from the API) and the page's [client](../web/src/app/data/api) (from that).

## Who owns what

There is one owner for each thing, and everybody else reads it.

| What | Owner |
|---|---|
| Where the visitor is | The address. The open page tells `Place` what it means |
| Cars, options, prices | `CatalogueStore`: from the file at once, from the API when a visitor configures |
| What the visitor has made of each car | `BuildStore`. `OwnCars` keeps it in the browser for the next visit |
| Short links | `ShortLinks` |
| What the picture does: loading, moving, arrived, failed | `SceneStore`. Only `SceneBridge` talks to the engine |
| Level of the picture, gliding or fading | `Preferences` |
| In the engine: the camera | `CameraDirector` |
| Light walls, the light on the cars, how far the camera opens up | `LightDirector` |
| Which car stands in which detail, and its options | `Garage` |
| The graphics card and the level | `CardKeeper` |
| The order of all that | `ThreeShowroom` |

## The life of a frame

Frames come only while something changes: a hall that stands still costs nothing. Each one goes through `frame()` in [three-showroom.ts](../web/src/showroom/three-showroom.ts):

1. Is the graphics card gone? Then wait for it. Were the last two seconds too slow? Then go down a level.
2. Do one piece of the work that waits, such as sending a part of a car to the graphics card. In one go it would hold the picture. While the screen is dark until a car comes, do eight.
3. Move the lights and the camera on, by the time that has passed.
4. Let the detailed models follow the visitor, and tell the page once when the picture is complete.
5. Draw, unless nothing has changed or the screen stays dark.
6. When no part is busy any more, no other frame follows.

## The life of a choice

1. A click on a tile calls `BuildStore.choose(group, option)`. Choices, price and effects are worked out anew at once.
2. The page writes the choice into the address, in place of the entry that is there, so *Back* leads to the place before and not to the last paint. `OwnCars` keeps it.
3. `SceneBridge` sees the new effects and hands them to the engine: `applyEffects(slug, effects)`.
4. The garage finds the parts by the names in the effects. One of [six handlers](../web/src/showroom/effects/handlers.ts) changes them, and colours glide there in 0.6 s. A new wall colour also changes the light on the floor and on the car.
5. When the view hides what was chosen, a line on the picture says where it is, and leads there.

[The catalogue](catalogue.md#from-a-row-to-a-change-on-the-car) shows the rows behind it.

## The life of a save

*Copy link* needs no server, because the long address holds every choice. Only *Make a short link* saves:

1. `ShortLinks` gives the build an id of its own and sends `PUT /api/v1/builds/{id}` with the codes of the options and the view, and no price.
2. The Worker adds its secret, without which the API answers nobody, and the visitor's address, for the limit of ten saves a minute.
3. The API looks whether it has this id already: the same build gets the same answer, so a second try saves nothing twice. A new one is checked (`BuildRules`), added up (`PriceCalculator`) and stored with the prices of the day and a share code of eight characters.
4. When the free database is asleep, the API answers 503. The page says so, asks again every 10 s with the same id, and gives up after three minutes. Whatever the visitor does meanwhile, it goes on.
5. `/b/<code>` opens the car with these options, this view and the prices of that day. A saved build never changes, and is never deleted.

## Where to add something

**A paint, a price, an option.** A row in [option-groups.json](../api/src/Showroom.Api/Data/Seed/option-groups.json), and a line with its price at [each car](../api/src/Showroom.Api/Data/Seed/cars) that offers it. No code.

- Its code is permanent, because links contain it.
- A paint needs a wall in a colour that no other paint has. Then take the pictures that are missing: `take-stills.mjs` and `car-pictures.mjs` in `e2e/`.
- An option that shows or hides a part would need the shadows of the car worked out again. None does so far.
- A new kind of effect needs a handler in the engine and its word in the API's list. The compiler asks for both.

**A car.** [The models](models.md#a-new-car) has the way from the licence to the finished files. Then come its seed file, a bay and a credit. Five bays are taken: a sixth car needs a new version of the hall, and one more place in the shader of the floor. `check-models.mjs` says what is missing.

**A page.** A route in [app.routes.ts](../web/src/app/app.routes.ts), and its address in the Worker: `PAGES` in `index.ts`, its title in `preview.ts`, and the place in `note.ts` and `core/notes.ts`. It needs one `h1`, which gets the focus when the page opens. A page over the hall calls `Place.leadTo()`. Give it its lines in the tests for accessibility, contrast and the keyboard ([Tests](testing.md#what-a-new-page-needs)).
