# Longhall: a 3D car showroom in the browser

Project plan and step-by-step build plan, written 17 December 2026.
**Status:** [milestone 1](#milestone-1-a-page-an-api-and-a-database-online), [milestone 2](#milestone-2-the-catalogue), [milestone 3](#milestone-3-the-hall), [milestone 4](#milestone-4-a-hall-of-your-own), [milestone 5](#milestone-5-the-first-real-car-in-its-bay), [milestone 6](#milestone-6-camera-and-navigation), [milestone 7](#milestone-7-the-configurator), [milestone 8](#milestone-8-save-and-share), [milestone 9](#milestone-9-all-five-cars-and-the-opening), [milestone 10](#milestone-10-speed-phones-accessibility) and [milestone 11](#milestone-11-launch) are built and online. That is version 1.0, the whole plan. What could come next stands under [After launch](#after-launch).

Longhall, at <https://longhall.dev>, is a dark hall you travel through in the browser. Five real cars stand in their own bays, each in front of a glowing wall with its name in huge letters. You stop at one, change its paint, wheels and lights, watch the price follow, and share the result with a link. Cars, options and prices come from an ASP.NET Core API with SQL Server.

The look follows [Bayline](https://github.com/alagappan567/bayline-showcase), the site in the reference video. Its repository has no licence, so this project borrows ideas and techniques, never its code, text, name or pictures, and credits it on the page *How it works*. From milestone 4 on, the hall is your own design instead, made from scratch and chosen from generated designs: its room, floor, walls and front.

| Section | Read it for |
|---|---|
| [1. Summary and assumptions](#1-summary-and-assumptions) | What gets built, which cars, what was tested |
| [2. Architecture](#2-architecture) | Angular, the 3D engine, the API, the database, hosting |
| [3. Asset pipeline](#3-asset-pipeline) | Getting a car from a download to the website |
| [4. Patterns and decisions](#4-patterns-and-decisions) | Design patterns and the list of ADRs |
| [5. Milestones](#5-milestones) | The work itself, in eleven steps |
| [6. Risks](#6-risks) | What can go wrong and what to do about it |
| [7. Showing it](#7-showing-it) | README, video and case study |

## How to use this plan

Build one milestone at a time, each on its own branch and in its own Claude Code session. Start the session with:

> Read PLAN.md: "Rules for every milestone", sections 1 to 4, and milestone N. Write a task list for milestone N, with the tests for each task, and show it to me before you build anything. Do not start work from a later milestone.

Split a long milestone into one session per task. Merge the branch when everything you can check on your own machine passes. The merge deploys, so check the lines that need the live site after it. A milestone is done when every acceptance line is ticked with evidence: a passing test, a number or a screenshot. Then tag the commit (`m1` to `m10`, and `v1.0.0` for the last one) and write down the hours it really took. Milestone 1 builds the deploy itself, so it needs several merges.

Tasks marked **You** need your accounts, your eyes or your hands. Claude Code can do the others, and you review them.

### Rules for every milestone

Copy these into `CLAUDE.md` in milestone 1.

1. `main` can always be deployed, and every milestone ends with a tag you can go back to.
2. Angular code never imports Three.js, and engine code never imports Angular. They share one file, `contract.ts`.
3. Whatever a visitor can choose is a row in the database, not a case in the code.
4. Option codes are permanent, because share links contain them.
5. A file under `/models/` is never changed in place. A new version gets a new folder, and the old one stays for one more release.
6. No model enters the project without an entry in `assets/SOURCES.md` and a row in `AssetCredits`.
7. Every visual effect stays inside the [performance budget](#36-performance-budget). Measure before and after.
8. Everything here is about cars: features, sample data, test data and examples.
9. No secrets and no personal data in the repository, the logs or the saved builds.

---

## 1. Summary and assumptions

### 1.1 What a visitor does

1. **Arrives outside, at blue hour.** An old brick workshop, turned into a showroom, stands across a forecourt. Its lamps are on, and the lit hall shows through its glass gate. One headline, one sentence that says what is special here, and one button: *Open the hall*. A line under it names the maker and leads to the page *How it works*.
2. **Opens it.** The four leaves of the glass gate swing open, and the camera glides in. Then the light walls behind the cars light up, one bay after the other, each in the colour of its car's paint, with the model names in huge type.
3. **Travels the hall.** Steel frames every 10 m, white-limed brick, a concrete floor in pools of light, cars on alternating sides in front of their light walls. Scrolling, dragging or the arrow keys move the camera, and in the doorway a line says so until the first step. A dial along the bottom names the cars, and the words above it tell about the nearest one and lead to it. A click on a car, on its light wall or on its name goes there.
4. **Stops at a car.** The walls of the other cars fade down. The picture shifts to make room for a panel, which tells about the car: a short story, three large figures, its paints to try, then its other figures and where they come from. A bar on top names the car and leads to the next one, whose wall lights up as the camera arrives. A drag, the wheel or two fingers turn the car and bring it closer, and six buttons beside the views do the same for whoever cannot do that. A hint on the picture says so until the visitor has looked around.
5. **Configures it.** A second tab of the same panel holds all options: paint, finish, rims, calipers, headlights, tail lights, the light around the car and the light wall, each a tile with its name and what it costs. The foot of the panel always shows the total, what makes it up, and the way back to the standard car. View buttons (three-quarter, front, side, rear, top, and a close one of the wheels) lie on the picture. No choice moves the camera. When one does not show from where the visitor looks, a line on the picture says where it is, such as *Red calipers: behind the rims.*, with a button that leads there and then back.
6. **Shares it.** *Share* gives a link at once that opens the same car, options and view. Whoever wants a short one, which keeps the price of the day, asks for it. The browser keeps the cars as the visitor has made them, without an account.

### 1.2 Scope

| | In the MVP | After launch |
|---|---|---|
| From the video | An opening, a hall with a dial, light walls that follow the paint (or are white, or striped), view buttons, previous and next car. Since milestone 4 the hall and its front are your own design ([the brief](docs/hall-brief.md)): there are no blades, and the lamps are on from the start | Cars driving in during the opening |
| From the brief | Finish, rims, caliper colour, tail lights, accent light, live price, save and share, catalogue from the API, Credits page, phone layout, lower quality level | Accounts, admin page, compare two builds, PNG export, doors and interior, day/night, AR |

### 1.3 Assumptions

- **Time.** The brief left "[hours per week]" open. [Section 5](#5-milestones) gives hours per milestone and a calendar for 5, 10 and 15 hours a week. The text assumes 10.
- **People.** One person, with Claude Code writing most of the code. The hours in this plan are yours: deciding, reviewing, working in Blender, testing on devices.
- **Open repository.** Public on GitHub, which makes the automated checks free. Site text is in English. Prices are invented, in US dollars.
- **No accounts in the MVP.** A saved build holds a car, options, a view and a price, and nothing about the person.
- **Running cost: $0 a month** on free tiers. A domain for $10 to $12 a year is the one expense worth making.
- **Browsers.** Current Chrome, Edge, Firefox and Safari with WebGL 2. Older devices get still pictures instead of 3D.
- **Test devices.** Your desktop, one mid-range laptop without a separate graphics card, and one mid-range Android phone. Safari needs an Apple device, and your iPhone 14 is one: test Safari on it in milestones 5 and 10. Write down the exact models, because the numbers mean nothing without them.

### 1.4 Where this plan departs from the brief

| The brief suggests | This plan does | Why |
|---|---|---|
| HDRI environment | Lights each car from the hall itself: a picture of the hall in its baked light, taken above the car's bay, becomes the car's environment map. The car's light wall joins it in milestone 5 | The paint then mirrors this hall, and a new wall colour changes the light on the car, as in the video. If a real car looks flat, add a CC0 studio HDRI from [Poly Haven](https://polyhaven.com/license) at low strength |
| `KHR_materials_variants` | Paints exist only as database rows | Variants would store a second copy of the paints inside every model file |
| KTX2 textures | WebP | WebP needs no extra tool and was tested. KTX2 saves graphics memory, but in milestone 10 the phone never ran out of it, so WebP stays ([ADR 20](docs/adr/0020-three-quality-levels-chosen-by-the-frames.md)) |
| `gltf-transform` in one command | A script of about 50 lines | The steps of the usual `optimize` command kept only 4 of 8 named parts |
| Bay colour from the API | The wall colour belongs to the paint option | In the video the wall follows the paint. It still comes from the API |
| Camera presets as named data | Bay positions are named objects in the hall file; views are numbers in the database | You can tune a view without opening Blender |
| Repository pattern | Used in Angular, where it hides two data sources. Not wrapped around EF Core | EF Core already works as a repository ([ADR 4](#42-decisions-to-record)) |
| angular-three as an option | Plain Three.js | [angular-three](https://github.com/angular-threejs/angular-three) has one maintainer and has supported Angular 22 only since 7 December 2026 |
| Current .NET LTS | .NET 10 | .NET 8 and 9 both left support on 10 November 2026. [Visual Studio 2022 does not officially support .NET 10](https://learn.microsoft.com/en-us/dotnet/core/porting/versioning-sdk-msbuild-vs), so use Visual Studio 2026 or VS Code |

### 1.5 Using real cars

Use real cars. The site in the video does the same: its BMW i8 and M2 are Sketchfab models under CC BY 4.0, credited on the site. Not selling anything helps, but it settles only part of the question, because three different things are involved:

| Thing | Whose it is | What to do |
|---|---|---|
| Names and figures | Facts are free. Names are trademarks | Use a name only to say which car it is. Write your own text. Keep a source for every figure |
| The car's shape and badges | The car maker | A non-commercial portfolio makes a complaint unlikely, not impossible. No maker logos in the interface, covered badges on the models where you can, a "not affiliated" line, and a quick take-down ([section 6](#6-risks)) |
| The 3D model file | The artist who built it | Being non-commercial does not help here by itself. The licence does: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) allows your use if you credit the artist, **provided the uploader really made the model** |

The last point is the one to check. Many free car models online are copied from games, and a licence given by someone who does not own the work is worth nothing. [Section 3.2](#32-check-a-model-before-you-download-it) has the checklist. This is practical guidance, not legal advice.

Text for the foot of the pages to read: *Longhall is a non-commercial portfolio project by Christian Canlas. It is not affiliated with or endorsed by any car maker. Names only identify the cars. Prices are invented. Complaints: the Issues page on GitHub.* Every page over the 3D picture has one line in its place, because the picture needs the room: *By Christian Canlas. Not affiliated with any car maker. Prices are invented.* Its links lead to the About page and the Credits page, which have the whole text. On the street the line leaves the name out, because it stands right above it.

### 1.6 The five cars

All five models were marked CC Attribution 4.0 and downloadable in December 2026, and each page gives a reason to believe that the uploader made the model.

| Bay | Car | Model by | Triangles | Evidence the author made it | Watch out for |
|---|---|---|---|---|---|
| 1 | Porsche 911 Turbo 3.0 (1975) | [Lionsharp Studios](https://sketchfab.com/3d-models/8568d9d14a994b9cae59499f0dbed21e) | 241,000 | Describes the modelling work and how to credit it | The page says that the design of the car belongs to Porsche AG. Repeat that in the credit |
| 2 | BMW M3 E30 (1986) | [Martin Trafas](https://sketchfab.com/3d-models/ac3c7013434e403e8faff87948caf422) | 117,000 | Offers the original .blend file | |
| 3 | Mazda RX-7 FD (1992) | [wallon](https://sketchfab.com/3d-models/45cb02e634ed477a9a04bb19813443f2) | 361,000 | Describes it as modelling practice in Blender and Substance Painter | A "NoAI" mark. None was visible on 17 December 2026; look again |
| 4 | Audi R8 V10 (2015) | [wallon](https://sketchfab.com/3d-models/e17e438f076f4427a58d93aa779edaed) | 447,000 | Describes the work and invites any use | The same. The page names no year or version. The model is a modified second-generation car without the fixed wing of the V10 plus, so the figures are those of the V10 |
| 5 | Lancia Delta HF Integrale Evo 2 (1993) | [TARANTULA](https://sketchfab.com/3d-models/85614131e0dc4613a948472aaa935fc7) | 150,000 | Modelled in Blender, textured in Substance, changes allowed with credit | The author mentions hidden hints at another car in the model. Remove them |

Three of the models did not come as the cars left the factory. The Mazda and the Audi stood on wide wheels that leaned inwards, and the Audi also had a wide body kit, a bonnet with vents and a front lip with fins. The Lancia carried rally parts: four extra lamps, mud flaps, an aerial and a roll cage. The figures below describe the factory cars, so [milestone 9](#milestone-9-all-five-cars-and-the-opening) brought all three back to that look, as far as the models allow. What is still the authors' own: the rims of all three, the front lip and the rear wing of the Mazda, and the raised roof wing and the 241 mm wide tyres of the Lancia. [assets/SOURCES.md](assets/SOURCES.md) lists every change.

Substitutes if one fails the checks: [Ford Mustang Shelby GT500](https://sketchfab.com/3d-models/0eaa7a16796540f29461ddae05ecdeb3) or [Lotus Elise](https://sketchfab.com/3d-models/75e9045ac1af4cdbb69318108c81edfd).

Until the first real car is ready, the hall uses the [Khronos Car Concept](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept) (CC BY 4.0, Eric Chadwick / Darmstadt Graphics Group GmbH). It needs no Blender work, but it needs new part names, and its logos must go, because the licence leaves them out ([milestone 3](#milestone-3-the-hall)).

**Figures for the specification lists.** Sources disagree slightly on weight and torque, so check each figure again before you publish it and store the link in `CarSpecs.SourceUrl`.

| | Porsche | BMW | Mazda | Audi (V10, 2015) | Lancia |
|---|---|---|---|---|---|
| Engine | 3.0 flat six, turbo | 2.3 inline four | 1.3 twin rotor, twin turbo | 5.2 V10 | 2.0 inline four, turbo |
| Power | 260 PS | 200 PS (195 with catalytic converter) | 240 PS (Europe) | 540 PS | 215 PS |
| Torque | 343 Nm | 240 Nm | 294 Nm | 540 Nm | 308 to 314 Nm |
| 0 to 100 km/h | 5.5 s | 6.7 s | 5.3 s | 3.5 s | 5.7 s |
| Top speed | 250 km/h | 235 km/h | 250 km/h | 320 to 323 km/h | 220 km/h |
| Weight | 1,140 to 1,195 kg | 1,165 to 1,200 kg | 1,280 to 1,300 kg | 1,595 to 1,715 kg | 1,340 to 1,357 kg |
| Sources | [1](https://www.auto-data.net/en/porsche-911-coupe-type-930-3.0-turbo-260hp-6649), [2](https://www.porsche.com/germany/accessoriesandservice/classic/models/911-g/911-turbo/) | [1](https://auto-data.net/en/bmw-m3-coupe-e30-2.3-200hp-30376), [2](https://www.bmw-m.com/en/topics/magazine-article-pool/bmw-m3-e30-portraet.html) | [1](https://www.auto-data.net/en/mazda-rx-7-iii-fd-wankel-twin-turbo-239hp-11127), [2](https://www.auto-motor-und-sport.de/test/mazda-rx-7-1992/technische-daten/), [3](https://www.encycarpedia.com/us/mazda/92-rx-7-coupe) | [1](https://www.auto-data.net/en/audi-r8-ii-coupe-4s-5.2-fsi-v10-540hp-quattro-s-tronic-21870), [2](https://www.km77.com/coches/audi/r8/2015/coupe/estandar/r8-coupe-52-fsi-v10-540-cv/datos), [3](https://gtspirit.com/2015/02/26/official-2016-audi-r8/) | [1](https://auto-data.net/en/lancia-delta-i-831-facelift-1991-hf-integrale-evo-2.0-16v-215hp-4wd-5072), [2](https://zeperfs.com/fiche881-lancia-delta-hf-integrale-evo-2.htm) |

Source 1 of the Mazda gives it a wheelbase of 2,465 mm. It is 2,425 mm, as source 2 says and as the model has it once it is as long as the real car (milestone 9).

### 1.7 What was tested while writing this plan

Tests ran in throwaway pages and a throwaway database on 16 and 17 December 2026. Nothing from them is in this repository.

| Question | Result |
|---|---|
| Can plain Three.js produce the look of the video? | Yes. A stand-in hall with arched strips, mirrored floor, turning blades, a light wall and paint that changes the light on the car looked right next to the video. White paint needed one extra soft light on the visitor's side of the car. A second test with all five bays gave the measurements in [section 3.3](#33-names). At first the hall's walls were about four times darker than in the video, the first name was cut off at the edge of the picture, and folded blades hid the end of "INTEGRALE" |
| Do the five camera views fit the hall? | Yes, after fixing one: the first view from above sat over the roof. With the panel open, the whole car stays visible on an upright phone, a phone on its side, a laptop and a desktop screen |
| Does the model script keep the parts it must keep? | Yes, on the Khronos car with renamed parts. Wheels and material names survive, and parts move 0.0 cm in `hero` and at most 1 cm in `lite`. Two faults that gave no error were fixed first |
| Does the database refuse bad data? | Yes. 13 of 13 bad writes were refused on SQL Server 2022 by the rule meant to catch them. At the start of milestone 2, four more got in, so [Appendix A](#appendix-a-tested-database-schema) now has stricter rules for effects |
| Can EF Core create that schema? | Yes, with the mappings in [section 2.8](#28-database). Without the delete rules SQL Server refused to create `Builds`. Swapping the bays of two cars worked only after clearing the old values first (EF Core 9; version 10 is not installed yet) |
| Do the code samples here work? | The contract, the effect handlers and the C# types compile, and so does `SceneBridge` against stand-ins for Angular's functions. Leaving out a handler is a compile error, as intended. The renderer settings and both shaders ran in the test page |

**Not tested, and where it gets settled:** speed on a phone (milestone 3) and on a laptop (milestone 10), the real car files, which need your own Sketchfab login (from milestone 2 on), Safari (milestone 5), Blender scripts (milestones 3 and 5), `build-car.mjs` in Node (milestone 3; its steps ran in a browser), and everything on Cloudflare, Azure and GitHub Actions (milestone 1).

### 1.8 Words used in this plan

| Word | Meaning |
|---|---|
| GLB | One file holding a 3D model: shapes, materials, textures, object names |
| Triangles, draw calls | How much there is to draw, and in how many separate orders. Phones suffer from many draw calls |
| Environment map | A picture of the surroundings wrapped around a car. Shiny paint mirrors it |
| Clearcoat | The glossy layer on top of car paint, a built-in Three.js setting |
| Emissive | A material that looks lit by itself. Brightness above 2 makes it glow on the level High, through the bloom |
| Bloom | The glow around very bright things, added after the picture is drawn |
| Tone mapping | Turning real brightness into colours a screen can show |
| Pixel ratio | Pixels drawn per screen unit. Ratio 2 means four times the work of ratio 1 |
| Anchor (Blender: *empty*) | A named point without a shape, for example `Bay_01` |
| Detail levels | The same car in several files: `hero`, `lite`, `far` |
| Meshopt, WebP, KTX2 | Compression for shapes (Meshopt) and textures (WebP, KTX2) |
| Layers | A Three.js switch that decides which camera sees which object |
| Shader | A small program that runs on the graphics card |

---

## 2. Architecture

### 2.1 The whole system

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

The free database falls asleep when nobody uses it. Waking it takes up to a minute and uses about 1% of the month's free allowance. So the showroom opens from a catalogue file, which CI writes from the API's own answers. The browser calls the API when a visitor opens the configurator: that fetches the latest options and prices, and wakes the database in time for a short link. Only making and opening a short link ever have to wait for it.

**Versions to start with** (checked 17 December 2026):

| Part | Version | Note |
|---|---|---|
| Angular | 22.3 | TypeScript 6.0. [Supported](https://angular.dev/reference/releases) to June 2027, then LTS to June 2028 |
| three | exactly 0.187.0 | `postprocessing` 6.39.6 needs a version below 0.188, and [0.187 changed how environment light looks](https://github.com/mrdoob/three.js/pull/34585). Upgrade only with before and after pictures |
| postprocessing, gsap | 6.39.6, 3.15.1 | Bloom and tone mapping, animation |
| Vitest, Playwright | 5.1, 1.66 | Web tests |
| .NET SDK | 10.0.4xx | LTS until 14 November 2028 |
| Node.js | 26 LTS | Supported to 30 April 2029. [Version 22 ends on 30 April 2027](https://github.com/nodejs/Release#release-schedule), before this plan does |
| EF Core, Microsoft.AspNetCore.OpenApi | 10.0.16 | |
| xunit.v3, Testcontainers.MsSql, Respawn, Shouldly | 4.0, 4.17, 7.0, 4.3 | API tests |
| Blender | 5.2 LTS | Supported to July 2028 |
| gltf-transform, meshoptimizer | 4.5.1, 1.3.0 | Model processing |
| ng-openapi-gen, wrangler | 1.1, 4.174 | API client, Cloudflare deploys |

### 2.2 Repository

```
web/                        Angular workspace
  src/app/
    core/                   the bar on top, panels at the side, canvas host, scene bridge, the words of the picture, ?perf and ?bench
    data/                   API client (generated), catalogue repository, stores, link codec, what the browser keeps
    features/               entrance, hall, car, saved-build, credits, about
    ui/                     option tiles, switch, dial, icons, how prices and figures are written
  src/showroom/             the 3D engine: plain TypeScript, no Angular
    contract.ts             types, commands and events shared with Angular
    three-showroom.ts       builds the parts below and holds the order of things: loading, each frame, a lost graphics card
    render/                 renderer, loop, bloom, quality levels, work in small pieces, a lost picture
    stage/                  hall, its baked light and lamps, floor, light walls and the light that changes, bay light, the garage that parks the cars
    cars/                   loader, part index, detail levels
    effects/                one handler per action
    camera/                 the rig that moves it, its states, views, paths, lens and fade, input, what lies under the pointer
  public/models/            finished GLB files in versioned folders, kept in git
  public/_headers           what the page may load, and a one-year cache for models, pictures, typeface and program
  public/preview/           the pictures for link previews: the hall, and every car in each of its paints
  public/catalogue/         catalogue file, made by the script in tools/, not in git
  public/stills/            the street, the hall and each car in each of its paints: they show until the 3D picture is complete, and without 3D
  tools/make-catalogue.mjs  saves the API's answers as the catalogue file
  tools/check-live.mjs      waits until the page and the API of a commit are online
  tools/check-links.mjs     looks for links that lead nowhere, here and on other sites
  worker/index.ts           Cloudflare Worker
api/
  src/Showroom.Api/         Catalogue/ Builds/ Credits/ Pricing/ Data/ Reference/ Security/ Status/
  tests/Showroom.UnitTests/
  tests/Showroom.IntegrationTests/
assets/
  blender/                  hall.json, hall.py, bake.py, export.py, render_views.py, test_hall.py, prepare_car.py,
                            test_prepare_car.py, cars/<slug>.json (what prepare_car.py does to each car)
  pipeline/                 rename-stand-in.mjs, car-steps.mjs, skins.mjs, build-car.mjs, build-hall.mjs,
                            check-models.mjs, paint-spots.mjs, budgets.json, rims.json
  source/                   downloads and .blend files: ignored by git, back them up yourself
  SOURCES.md                where each model came from
shared/openapi.json         description of the API, written by the build. The web client is made from it
shared/price-cases.json     price examples used by the API tests and the web tests
e2e/                        Playwright tests, and the scripts that measure in a real browser and take its pictures
docs/                       adr/, case-study.md, hall-brief.md, performance.md, pictures/ (for the README), runbook.md
.github/workflows/          ci.yml, deploy.yml, weekly.yml
```

The API is one project with a folder per feature, not four layered projects. Seven small endpoints do not need more. An architecture test keeps `Pricing/` free of EF Core and web types.

### 2.3 Angular application

Standalone components, signals, no zone.js, Vitest: all defaults of `ng new` in Angular 22. No server-side rendering, because the canvas cannot be rendered on a server and the pages hold little text.

**The address decides where the visitor is.** Buttons only navigate; the engine follows the route. Going to another place adds an entry to the browser's history. A new view or option replaces the current entry (`replaceUrl: true`). So one press on Back returns to the previous place, however many paints the visitor has tried.

| Address | Visitor sees |
|---|---|
| `/` | Outside, then the opening |
| `/hall` | The hall, where the visitor left it, or in the doorway. Returning visitors land here |
| `/cars/:slug` | Stopped at a car in its first view. The panel beside it shows the tab *The car*: its story, its figures and its paints |
| `/cars/:slug/configure?v=side&o=paint-lagoon-blue.finish-gloss…` | The same panel with the tab *Options*, and the car in this view, or in its first one without `v`. The link lists every choice, so a later change of defaults does not alter old links. On an upright phone each part of the options has a tab of its own, and `part=wheels` opens it. *Previous* and *Next* open the neighbour's options in the same view and at the same part |
| `/b/:code` | *Somebody made a car for you*: what comes, how long that takes, and a way to look around the hall meanwhile. When the build is here, its car opens with all options, and the long address takes the place of this one. On another page a line offers it. The panel shows the saved price until the visitor changes something |
| `/about` | *How it works*: the rows of one paint beside a picture of the car in it, five numbers that were measured, three things that were hard, who made it, and what inspired it. It loads no model |
| `/about/rows` | *Change a row*: the first car, beside the rows of its paint with a field for each colour, and the same change as a statement in SQL. The car follows while the visitor writes. Nothing of it is sent or kept, and what they have made of this car stays as it is. They can turn it there too. `paint=paint-night-black` opens the rows of this paint |
| `/credits` | Who made the models, where they come from, their licences, and what was changed |
| Anything else, or a car that is not published | What is missing, the cars that are there with their pictures, and a button to the hall |

The canvas sits in the app shell, outside the router outlet, so it survives every page change.

**One frame for every page** (since 25 December 2026):

- **A bar on top** (`core/top-bar.ts`) is on every page except the street. It leads to the hall, to the car before and to the next one, to a list of all cars with their pictures, to *How it works*, and opens *Settings*. On a phone held upright it has the hall, the list and *Settings*.
- **The two pages of a car are one page** with two tabs (`features/car/car-page.ts`). `core/same-page.ts` keeps it while only the tab or the car changes, so the panel does not flicker and the view stays.
- **A tab that needs another view gets it.** Whoever opens *Wheels* on a phone sees them from close by, because only that view shows the calipers. The next tab leads back to the car exactly as the visitor had turned it.
- **What opens lies where the options lie:** *Settings* and *Share* (`core/side-panel.ts`). So the car beside them stays in view and can be turned. What they cover cannot be reached meanwhile.
- **Every part of the page that lies on the picture says so** (`core/covers.ts`), and the camera brings the car into the middle of what is free. Only what comes and goes on the floor of the picture (`core/picture-floor.ts`) does not, or the car would move each time: the buttons that turn it, the hint, and the line about a choice that does not show.

**State: three stores.** Each is an injectable class with signals.

| Store | Holds | Works out |
|---|---|---|
| `CatalogueStore` | Bays, cars, options, specs, and whether they came from the file or the API | Previous and next car |
| `BuildStore` | The current car. For every car of this visit, one chosen option per group. The build of a short link, until something changes | Price, list of effects, the choices for the address |
| `SceneStore` | Load progress, travelling or arrived, position in the hall, quality level, problems, what somebody tries on a car | How the camera moves, how much of the picture the page covers |

Feature components read stores and navigate. Components in `ui/` only have inputs and outputs. `SceneBridge` is the only class that talks to the engine. Smaller classes stand beside the stores: `Place` holds the destination with its view, which the open page tells it from the address, `ShortLinks` makes and finds the short links, and `OwnCars` keeps the visitor's choices and last ten links in the browser (`localStorage`). `Preferences` keeps the two choices of *Settings* there: the level of the picture, and whether the camera glides from place to place or the picture changes with a short fade.

**Look.** Contrast values are measured.

| Token | Value | Use |
|---|---|---|
| Night | `#07080A` | Page and hall background |
| Panel | `#111418` | Panel and dialogs |
| Text | `#ECEEF1` | 17.2:1 on Night. Also the keyboard's ring and the border under the mouse |
| Muted text | `#9AA3AD` | 7.8:1 on Night, 7.2:1 on Panel |
| Lines | `#5F6873` | Control borders, 3.3:1 on Panel |
| Accent | `#FF7A3D` | What is chosen, main button, dial needle. 7.7:1 with Night |
| Typeface | [Mona Sans](https://fontsource.org/fonts/mona-sans) variable, free (OFL) | One file holds all widths and weights: wide and heavy for a car's name, its large figures and the total, normal for the rest |
| Motion | Next car 1 to 1.2 s, view about 0.8 s, paint 0.6 s, light wall 1.1 s, opening 8 s | Every camera move starts fast and lands softly. Only the long glide of the opening gathers speed first, for 0.8 s. No cuts, unless the visitor asks for reduced motion, and no frame drawn twice on the desktop |

**More ways to see the page** (from milestone 10 on):

- **On an upright phone** the panel lies along the bottom, always equally high, and the car has the rest. Each part of the options has a tab of its own there, *Paint*, *Wheels* and *Light*, and fits without scrolling on most phones. A finger on the picture turns the car, and the page does not scroll along. On an upright tablet all options stand there at once, in two columns.
- **On a phone on its side** the panel stands beside the car, and the page scrolls past both. Nothing is pinned over the text there, so the same page works at a zoom of 200% and more. The shapes of the window are in one file, `web/src/styles/_layouts.scss`.
- **For whoever does not see the picture**, it has words that follow the visitor (`core/picture-words.ts`): the place, and at a car its view, or from where the visitor sees it once they have turned it, and every option that it shows.
- **With the keyboard or a screen reader** each kind of page begins at its heading, which gets the focus when the page opens (`core/page-focus.ts`): a screen reader reads it out, and Tab goes on from there. The first page keeps what the browser does with it. From car to car the focus stays on the link, and a line that only a screen reader reads names the car: "BMW M3, car 2 of 5." The same line tells that the gate opens, and then that the visitor stands in the doorway. The ring around the heading shows only for whoever has used the keyboard last. The page sees to that itself, because Safari would draw it after every tap. A list or a panel that lies over what gets the focus closes (`core/seen-focus.ts`).
- **Without WebGL 2** each car shows a still picture beside the same panel, with its prices, options and specifications. It follows the paint, and the page says that it follows only that. The street and the hall show their own still pictures. The same pictures stand in when the engine cannot start or the graphics card has given up, with a button that tries the 3D picture again. `e2e/take-stills.mjs` takes them in the app itself.
- **When a page has a mistake** that keeps it from being drawn, it says "Something went wrong", with a button that loads it again and a link to the hall (`core/unexpected-errors.ts`). A catalogue file that lacks something counts as one that did not come. So nothing loads for ever.
- **After a deploy** the files of the program have new names, so a page of the version before finds its own gone (404). Then it loads itself again: a few lines in `index.html` see to the program and the styles, every 3 s for half a minute, and `core/reload.ts` to what comes later, by itself only once.

### 2.4 The 3D engine

| Part | How it is made |
|---|---|
| Hall | `hall.glb`, built by `assets/blender/hall.py` from the numbers of `assets/blender/hall.json` ([the brief](docs/hall-brief.md), [ADR 12](docs/adr/0012-factory-hall-in-baked-light-on-a-matte-floor.md)): an old brick workshop with seven steel frames, a ceiling of boards, a front of brick and stone with a glass gate, and a street at blue hour. Brick, concrete and asphalt are photos (CC0). Steel, boards, shades and glass have plain colours |
| Light | Blender's Cycles bakes the light of the 78 lamps once, from their real watts and colours (`bake.py`), into `light.webp`. The walls, floor, ceiling, front and street show it through a plain material: no lamp is computed per pixel. Each group of parts has its own scale, `light_scale` |
| Lamps | The glowing parts of all lamps, `Light_01` and on, are one mesh, each in the colour of its light. A lens is dark outside its beam, with the curve of a Cycles spotlight, and a diffuser glows only to the side it faces |
| Floor | Matte concrete in its baked light, with the joints in its pictures. It mirrors nothing |
| Light wall | A plane just in front of the brick behind each car (milestone 5). Its brightness grows with `open`, from 0 to full. Its texture is drawn once on a 2D canvas and holds only shapes: seams, stripes, model name. The colours are values in a small shader, so they fade without sending the texture again (6 ms a frame instead of 30 in the test). The name is measured and scaled to at most 80% of the width. So "INTEGRALE" gets a smaller size than "M3". Where a view of a car or a stop in the hall, the doorway too, shows only part of the wall, as on an upright phone, the name shrinks into that part and moves along the wall, down to 20% of its size (milestone 6). Its light on the floor, the brick and the boards is baked as a layer of its own, which the wall colours and fades. At its car the wall steps back into a pool of light low behind the car ([ADR 21](docs/adr/0021-the-light-at-a-car.md)) |
| Light on the car | A picture of the hall in its baked light (an environment map), seen from 1.6 m above the floor of the car's bay. The car mirrors it at strength 1 at a car and at 0.5 in the hall, where the camera opens up by one stop more, so its paint looks the same in both ([ADR 21](docs/adr/0021-the-light-at-a-car.md)). In it, the bay's two spotlights are discs 45 cm wide of the same strength, because a lens 12 cm wide covers too few of its pixels to be counted right. Milestone 5 adds the light wall's colour, and rebuilds the picture a few times while the colour changes on a computer, once on a phone. Since milestone 9 a frame makes one such picture at most, and none while the camera flies. Steel, shades and glass mirror two pictures, the hall from `Probe_Hall` and the street from `Probe_Outside`: a face takes the picture of the box that its mirrored ray goes into first, fitted to that box, dimmed in the channels of the steel. Glass mirrors 4% where it is seen straight on and more at a glancing angle, as real glass does |
| Car | The detailed cars are the one at the visitor's stop and, once the hall is quiet, its two neighbours (milestone 9, [ADR 19](docs/adr/0019-detailed-models-for-the-nearest-cars-prepared-in-pieces.md)). They use `hero`, or `lite` on phones. All others use `far`, which looks clean only from 10 m away. `hero` replaces `far` as soon as it is ready, best while the camera still moves, because then nobody notices |
| Accent light | A thin glowing outline on the floor around the car, 4 cm wide and half a metre larger than the car. Made in code, material `Accent_Glow`, brightness 1: as bright as a white wall, which the exposure of 2 inside the hall doubles. At 2.6 the tone mapping turned amber and blue into pale tints of white |
| Contact shadow | One soft dark texture under each car. From milestone 5, the browser also works out the light of the detailed car's two spotlights and its hanging lamp on the floor, so that the car casts their shadows there, and since milestone 6 the light of each car's own bay, so that every car casts them. Since milestone 9 it does so once for each car, with its light model and behind the loading screen, so that a detailed model brings no shadows to work out. No other real-time shadows |
| Exposure, bloom and tone mapping | `postprocessing`, all in one pass. The exposure follows the camera: 8 outside, 2 inside, changing in stops on the way in from the street until 10 m before the doors, and 1 at a car, changing in stops with the flight there. Bloom acts only above 2, so only lamps glow |

**Settings that worked in the test:**

```ts
const renderer = new WebGLRenderer({ canvas, antialias: false, stencil: false, depth: false, powerPreference: 'high-performance' });
renderer.toneMapping = NoToneMapping;             // the last pass does it, so bloom sees the real brightness
renderer.toneMappingExposure = exposure;          // 8 outside, 2 inside, 1 at a car: the last pass multiplies by it, after bloom

const composer = new EffectComposer(renderer, { frameBufferType: HalfFloatType, multisampling: 4 });
composer.addPass(new RenderPass(scene, camera));
const last = new EffectPass(camera,
  new BloomEffect({ blendFunction: BlendFunction.ADD, mipmapBlur: true, luminanceThreshold: 2, luminanceSmoothing: 0.5, intensity: 0.02, radius: 0.85 }),
  new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }));
last.dithering = true;                            // otherwise dark gradients show steps
composer.addPass(last);

// A part in baked light: Three.js divides a light map by π, as it does with all light from around.
part.material = new MeshBasicMaterial({ map: photo, lightMap: light, lightMapIntensity: Math.PI * part.userData.light_scale });

const bay = pmrem.fromScene(hallWithItsSpotlightsAsDiscs, 0, 0.1, 200, { size: 256, position: aboveTheBay });
scene.environment = bay.texture;                                          // the cars
hall.reflect(fromProbeHall.texture, fromProbeOutside.texture);            // steel, shades and glass: each face the box it mirrors
scene.environmentIntensity = 1;                                           // the light that Blender worked out, no more
```

Draw a frame only when something changed: a running animation, a moving camera, a finished download. A still showroom then costs nothing, which saves a phone's battery.

**Camera rig.** One object moves the camera, and it is always in exactly one state. There is no `OrbitControls`: dragging changes the same two angles that a view button sets, so two things never fight over the camera.

| State | Visitor can | Leads to |
|---|---|---|
| `Entrance` | Look around a little, click the doors or the button | `Opening`, `Travelling` |
| `Opening` | Skip | `Hall`, `Travelling` |
| `Hall` | Scroll, drag, use the arrow keys or the dial, click a car or its light wall | `Travelling` |
| `Travelling` | Choose a new destination. It starts from where the camera is now, so nothing jumps | `Entrance`, `Hall`, `AtCar`, `Configuring` |
| `AtCar` | Turn the car by dragging or with its buttons, zoom, click another car, open the configurator, move on | `Travelling` |
| `Configuring` | Turn the car by dragging or with its buttons, zoom, use the view buttons | `Travelling` |

- The first address is shown at once, without a flight: a shared link starts at its car, a returning visitor in the hall.
- In the hall the camera stays in the middle. At position 0 it stands in the doorway and looks along the hall, so that all five names are in the picture. At position 1 it stands 12 m before the first car and turns 16° towards it. At position 2 it does the same for the second car, and so on. Car and name are then in the picture; on an upright phone, the car is. When the visitor stops scrolling between two positions, the camera glides on to a whole one, at least one further in the direction of the movement: one notch of the wheel or one short swipe is one car, also when the swipes follow quickly. While a finger still rests on the picture, nothing glides.
- In the hall all light walls are open: lit. When the camera leaves for a car, the walls of the others close: they fade down. At the next car the wall opens as the camera arrives. The wall of the visitor's car steps back into a pool of light on the way there, and comes forward again on the way back.
- A view is stored as six numbers: the angle around the car, the angle up, the distance, the height it looks at, the lens, and for a view of the wheels how far the front axle lies from the middle of the car. An angle of 0° looks straight at the light wall. Positive angles turn towards the car's nose, on both sides of the hall.
- Between two views of one car the camera moves **around** it by blending these numbers. A straight line would cut through the bodywork.
- Between two cars it backs off to the middle of the hall, travels, and turns in.
- Free turning goes 100° to either side and from 3° to 80° up, but the camera never rises above 5 m: the higher it looks, the closer it comes. In a check of 197,000 positions without that limit, one in eight was outside the roof. With it, none touched the roof, a wall or a car.
- What a drag, the wheel and two fingers do, six buttons do too (`ui/turn-pad.ts`), because not everybody can drag (WCAG 2.1.1 and 2.5.7). *Turn* opens them on the picture, beside the views of the car and on the page with the rows of a paint, and they stay there until it closes them. A press is one step: 15° around the car, 15° up or down, or a fifth of the zoom. A button that is held goes on evenly, three steps a second. While one of them has the focus, the arrow keys turn the car too, and + and - zoom. Everywhere else the arrow keys lead to the next car. In the last degree before a limit a button has nothing to do any more: the three-quarter view stands only half a degree above the lowest, and nobody would see that step. When the visitor pauses, a screen reader says from where the car is seen now, such as "From the front corner, from above, close." (`core/seen-from.ts`).
- A choice never moves the camera, because whoever compares two options needs a picture that stands still. A line on the picture speaks up instead when the view does not show what the visitor has chosen (`features/car/out-of-sight.ts`). Its words and the view behind its button are rows ([section 2.8](#28-database)). The press is a detour, like the tab of a part on a phone: the address keeps the visitor's own view. From there the same button leads back to exactly where they stood, with the car turned as before. It waits for that while they compare what they see there, and goes when they press a view, turn the car or go on to another part, page or car. Once somebody has turned the car, the stored view nearest to where they look from decides what they see. The close view of the wheels counts only for whoever stands in it and has turned the car by less than 10°: from further round, a spoke can hide the brake.
- When the car does not fit, for example on an upright phone, the lens widens and the camera stays where it is. Moving back would put it outside the hall. Zooming changes the lens too, from the lens of the view down to 20°, and where the view is as close as that already, down to 60% of its lens.
- `camera.setViewOffset` shifts the picture, so that the car sits in the middle of the space that the bar, the panel and the views leave free. What they cover counts up to 60% of the width and 75% of the height (`camera/lens.ts`): beyond that the car would be a dot.

**Quality levels**

| | High | Medium | Low |
|---|---|---|---|
| Starts on | Computers with a mouse | Touch devices | Only after stepping down |
| Pixel ratio, at most (may go below 1) | 2, and 4 million pixels in total | 1.5, and 1.5 million | 1, and 0.9 million |
| Bloom | On | On | Off; the lamps get a painted glow |
| Detailed car | `hero` | `hero`, or `lite` on touch devices | `lite` |

**Stepping down:** when the median frame over two seconds takes longer than 22 ms (below 45 frames a second), drop to a lower level, at most once every five seconds. Count only frames drawn back to back, and none during a model upload. A frame takes about as long as it has pixels, so go at once to the first level whose frames should take at most 26 ms, or else to Low. The level does not go back up by itself during the visit, with one exception. If a lower level is not faster, try the next one too, because a step can save too little: a screen of 60 Hz shows a frame after 16.7 or 33.3 ms and nothing in between. If none is faster, the browser itself limits the rate (battery saver): go back to the level it came from and switch this rule off for the rest of the visit, or the picture would change every few seconds. A small menu lets the visitor choose a level. A level counts as faster when its median frame takes at most 90% of the time on the level it came from, or 22 ms. The menu is *Settings* in the bar, with *Automatic*, *Best* (High) and *Save battery* (Low), and with *Medium* where the address or an earlier visit has chosen it. A level that the visitor chooses there stays, whatever the frames take. On the street, where nothing moves, the engine draws until it knows whether the level is right, about two seconds, so that the opening does not begin on the wrong one. The browser remembers a lower level that was found, and after 30 days the next visit starts one level higher.

**The first seconds.** Whoever comes in sees the street, the hall or their car at once: `index.html` shows a still picture before the program has come ([ADR 24](docs/adr/0024-a-still-picture-until-the-3d-picture-is-complete.md)). In each of these places the camera always stands at the same point, and only its lens follows the window, so a few lines of CSS lay the picture exactly on what the engine draws later. It gets brighter with the files that come, and a line says how much has come. It stays until the 3D picture is complete, with the detailed car and its lit wall, or until the visitor turns the car or walks on. A car has a picture in each of its paints, in its first view and with all else as it is by default. Everywhere else the hall stands in for it. The build writes the sizes of all files into the catalogue file, so this line is right from the start. The first 3D picture waits only for what it shows ([ADR 19](docs/adr/0019-detailed-models-for-the-nearest-cars-prepared-in-pieces.md)), and the shaders that need no file are made while the files come.

**A lost picture.** A graphics card that runs out of memory drops everything that it holds for the page, as phones do (a lost context). The page says so in the empty picture. When the browser has brought the card back, the engine goes one level lower and sends everything again in small pieces, one in a frame, and the visitor stands where they stood. When the card does not come back within 10 s, or drops everything a second time on Low, the still pictures take its place ([section 2.3](#23-angular-application)), and a button loads the page again. The tab remembers that until it closes (`sessionStorage`): the next load starts on Low, and after the second time the still pictures come at once. The button starts on Low once more then. When its graphics process has crashed more than once, Chromium gives the site no WebGL 2 for about two minutes. The still pictures and the button stay then too, because this browser can draw in 3D. `/hall?perf` has a button for it, *Drop the picture*.

### 2.5 How Angular and the engine talk

Angular sends commands, the engine answers with events, and this file is all they share:

```ts
// web/src/showroom/contract.ts
export type Quality = 'high' | 'medium' | 'low';
export type TargetKind = 'material' | 'node' | 'light' | 'wall' | 'slot';
export type EffectAction = 'color' | 'texture' | 'visibility' | 'intensity' | 'model-swap' | 'number';

/** One row of OptionEffects: what to change on the car, and how. */
export interface OptionEffect {
  targetKind: TargetKind;
  targetName: string;
  action: EffectAction;
  property: string | null;
  color: string | null;
  number: number | null;
  assetPath: string | null;
}

/** One row of CameraPresets. */
export interface CarView {
  code: string;            // 'three-quarter' | 'front' | 'side' | 'rear' | 'top' | 'detail'
  azimuthDeg: number;      // 0 looks straight at the light wall, positive turns towards the car's nose
  elevationDeg: number;
  distanceM: number;
  targetHeightM: number;
  fovDeg: number;
  alongM: number;          // the front axle, from the middle of the car towards its nose; 0 in a view of the whole car
}

export interface BayCar { anchor: string; slug: string; assetFolder: string; wallText: string; effects: readonly OptionEffect[] }

export type Destination =
  | { at: 'entrance' }
  | { at: 'hall'; position: number }        // 0 = doors, 1 = first bay, 2 = second bay; 1.5 lies halfway between them
  | { at: 'car'; slug: string; view: CarView }
  | { at: 'configure'; slug: string; view: CarView };

export interface EngineEvents {
  progress: { loaded: number; total: number };
  departed: Destination;
  arrived: Destination;
  hallPosition: number;                     // same unit: moves the needle on the dial
  opening: 'waiting' | 'playing' | 'over';  // waiting for the hall, playing, landed or skipped
  clicked: { thing: 'doors' } | { thing: 'car'; slug: string };   // the engine reports, Angular decides
  quality: { level: Quality; reason: 'start' | 'slow' | 'visitor' | 'lost' };     // 'lost': the picture is back
  problem: { kind: 'missing-target' | 'model-failed' | 'context-lost' | 'context-gone' | 'flaw'; detail: string };   // 'flaw': the picture stands all the same
  measured: { frameMs: number; slowestFrameMs: number; graphicsMs: number | null; drawCalls: number; triangles: number;
    pixels: { width: number; height: number } };                     // only with ?perf and ?bench, once a second
  frame: { ms: number; loading: boolean };                           // only with ?perf and ?bench: how long each frame was on the screen
}

export interface ShowroomEngine {
  load(cars: readonly BayCar[]): Promise<void>;
  goTo(destination: Destination, how?: 'fly' | 'cut'): void;         // from the entrance to the hall it plays the opening
  skipOpening(): void;
  applyEffects(slug: string, effects: readonly OptionEffect[]): void;
  setCoveredArea(pixels: { right: number; bottom: number }): void;   // space taken by the panel
  setQuality(level: Quality | 'auto'): void;
  setMoveStyle(how: 'fly' | 'cut'): void;                            // 'cut' for a visitor who asked for less motion
  setLightWalls(lit: boolean): void;                                 // fades every light wall up or down, for the ?perf panel
  on<K extends keyof EngineEvents>(type: K, listener: (event: EngineEvents[K]) => void): () => void;
  dispose(): void;
}
```

Two classes implement it: `ThreeShowroom`, and `NullShowroom`, which draws nothing and reports "arrived" at once. Component tests use the second one, and so do devices without WebGL and those where the first one cannot start or has lost the graphics card for good. `load` and `goTo` can be called again with the same values and then fetch only what is missing. The *Try again* button after a failed download does just that.

```ts
@Injectable({ providedIn: 'root' })
export class SceneBridge {
  private readonly build = inject(BuildStore);
  private readonly place = inject(Place);
  private readonly scene = inject(SceneStore);
  private readonly engine = signal<ShowroomEngine | null>(null);

  constructor() {
    effect(() => {
      const engine = this.engine();
      const to = this.place.now();           // compared by value, so a new paint in the address moves nothing
      this.place.repeats();                  // counts presses: the router ignores a second press of the same view button
      if (to) untracked(() => engine?.goTo(to, this.scene.moveStyle()));
    });
    effect(() => {
      const slug = this.build.slug();
      if (slug) this.engine()?.applyEffects(slug, this.build.effects());
    });
  }

  attach(engine: ShowroomEngine): void {
    engine.on('arrived', (place) => this.scene.arriveAt(place));
    engine.on('hallPosition', (position) => this.scene.moveNeedle(position));
    engine.on('problem', (problem) => this.scene.report(problem));
    // progress, departed, clicked and quality follow the same pattern
    this.engine.set(engine);
  }
}
```

Using `effect()` to copy state onto a canvas is what the Angular documentation recommends it for. With reduced motion switched on, `moveStyle` is `'cut'`, and the camera jumps behind a short fade instead of flying.

### 2.6 From a database row to a change on the car

Each option has one or more rows in `OptionEffects`. A row names its target and the change:

| Action | Value | Example row | What happens |
|---|---|---|---|
| `color` | `ColorHex` | `paint-signal-red` → material `Body_Paint` → `#B5121B` | The colour glides over 0.6 s |
| `number` | `Property` and number | `finish-matte` → material `Body_Paint` → `clearcoat` = 0 | The material setting changes |
| `intensity` | number from 0 | `headlights-on` → light `Headlight_Glow` → 300 | The app sets the glow colour (white in front, red behind) and this strength, of which a lamp in the hall gives an eighth. 0 is dark |
| `model-swap` | `AssetPath` | `rims-mesh` → slot `Wheel_Slots` → `rims/mesh/v1/rim.glb` | The rim is loaded and placed on all four wheels, scaled to that car's rim size |
| `visibility` | 0 or 1 | `wing-none` → node `Part_Rear_Wing` → 0 | The part is hidden. No option in the seed data uses this yet |
| `texture` | `AssetPath` | `livery-dots` → material `Body_Paint` → `liveries/dots/v1.webp` | The texture is swapped. No option in the seed data uses this yet |

| Target kind | The name refers to |
|---|---|
| `material` | A material in the car file |
| `node` | An object in the car file |
| `light` | A glowing material: `Headlight_Glow`, `Taillight_Glow` in the car, `Accent_Glow` on the floor around it |
| `wall` | `Light_Wall` of the car's bay |
| `slot` | `Wheel_Slots`, the four wheels |

Three rules keep this simple:

1. **All options in a group change the same settings, and no two groups change the same setting of the same target.** `paint` sets the colour of `Light_Wall`, `wall` its `mode`. Choosing another option then always overwrites the last one, and nothing ever needs undoing. A test checks this on the seed data.
2. **Every name must exist** in the car file, or be one of the three things the code makes: `Light_Wall`, `Accent_Glow`, `Wheel_Slots`. CI compares the database with the GLB files ([section 3.7](#37-checks-that-run-by-themselves)). At run time a missing name raises a `problem` event and the rest still works.
3. **One handler per action.** The compiler complains when one is missing:

```ts
// web/src/showroom/effects/handlers.ts
export interface EffectHandler {
  /** Answers whether the target has what the effect changes. */
  apply(effect: OptionEffect, targets: Targets, motion: Motion): boolean;
}

const HANDLERS = {
  color: new ColorHandler(),
  texture: new TextureHandler(),
  visibility: new VisibilityHandler(),
  intensity: new IntensityHandler(),
  'model-swap': new ModelSwapHandler(),
  number: new NumberHandler(),
} satisfies Record<EffectAction, EffectHandler>;

export const handlerFor = (action: EffectAction): EffectHandler => HANDLERS[action];
```

The engine remembers the effects of every car and applies them to each detail level as it loads, so a car painted while only `far` was there keeps its colour when `hero` arrives. `far` has no separate wheels, so new rims only show on `hero` and `lite`.

### 2.7 API

ASP.NET Core minimal APIs on .NET 10, one folder per feature.

| Endpoint | Returns | Notes |
|---|---|---|
| `GET /api/v1/showroom` | `ShowroomDto` | Bays in order, each with its car card |
| `GET /api/v1/cars/{slug}` | `CarDto` | Everything the configurator needs, effects included. The browser calls this when the configurator opens |
| `GET /api/v1/credits` | `CreditDto[]` | The Credits page reads them from the catalogue file, so it never waits for the database |
| `PUT /api/v1/builds/{id}` | `BuildDto` | The browser makes the id (a GUID), so sending it twice saves once |
| `GET /api/v1/builds/by-code/{shareCode}` | `BuildDto` | 404 for an unknown code |
| `GET /api/v1/status` | `{ api, database, commit }` | Opens the database. Only for the check after a deploy that changed tables or seed data. In milestone 1 the page asked it too, and so every visit woke the database |
| `GET /health/live` | 200 | For Azure, which asks whether the API runs. Never touches the database |

The catalogue file holds the answers of the first three. The API caches them for 10 minutes and sends an ETag.

```csharp
public sealed record ShowroomDto(IReadOnlyList<BayDto> Bays);
public sealed record BayDto(string Anchor, int Sequence, CarCardDto Car);
public sealed record CarCardDto(string Slug, string Make, string Model, string? Variant, int Year, string WallText,
    string Blurb, decimal BasePrice, string AssetFolder, IReadOnlyList<SpecDto> Headline);

public sealed record CarDto(CarCardDto Card, IReadOnlyList<SpecDto> Specs, IReadOnlyList<CarViewDto> Views,
    IReadOnlyList<OptionGroupDto> OptionGroups);
public sealed record SpecDto(string Key, string Label, decimal? Number, string? Text, string? Unit, string SourceUrl);
public sealed record CarViewDto(string Code, string Label, string? ShortLabel, decimal AzimuthDeg, decimal ElevationDeg,
    decimal DistanceM, decimal TargetHeightM, decimal FovDeg, decimal AlongM);
public sealed record OptionGroupDto(string Code, string Label, string? ShortLabel, OptionControl Control, OptionPart Part,
    IReadOnlyList<string> ShownIn, string? HiddenHint, IReadOnlyList<OptionDto> Options);
public sealed record OptionDto(string Code, string Label, string? SwatchHex, decimal Price, bool IsDefault,
    IReadOnlyList<OptionEffectDto> Effects);
public sealed record OptionEffectDto(TargetKind TargetKind, string TargetName, EffectAction Action, string? Property,
    string? Color, decimal? Number, string? AssetPath);
public sealed record CreditDto(string? CarSlug, string Title, string Author, string SourceUrl, string Licence,
    string LicenceUrl, string ChangesMade);

public sealed record SaveBuildRequest(
    [Required, StringLength(60)] string CarSlug,
    [Required, MaxLength(20)] IReadOnlyList<string> OptionCodes,
    [Required, StringLength(20)] string ViewCode);
public sealed record BuildDto(string ShareCode, string CarSlug, string ViewCode, IReadOnlyList<BuildLineDto> Lines,
    decimal BasePrice, decimal TotalPrice, DateTime SavedAtUtc);
public sealed record BuildLineDto(string GroupCode, string OptionCode, string Label, decimal Price);
```

**Saving a build**

- The request holds no price. The server works it out: base price plus option prices. A group left out gets the car's default option. The stored build keeps the total and each option's price of that day; the rest of the total is the base price.
- Answers: 201 the first time, 200 for an identical repeat, 409 when the id exists with other content, 400 naming the code that is wrong, 429 above ten saves a minute, after which the page tries again until the minute is over, and 503 with `Retry-After: 10` while the database wakes up. When the month's free allowance is used up (SQL error 42119), the 503 comes without `Retry-After`, and the browser stops trying.
- Two identical requests at the same moment: the second one hits the primary key, reads the stored build and returns 200.
- After a 503 with `Retry-After`, or when no answer comes, the browser sends the same id with the same build again every 10 seconds, even if the visitor has changed something since. A changed build gets a new id the next time somebody asks for a short link.
- A share code has 8 characters from `23456789abcdefghjkmnpqrstuvwxyz` (no 0/o, 1/i/l), made with `RandomNumberGenerator.GetString`. That gives about 850 billion codes. On the rare clash, try a new code.

**Details that save time**

- Validation is built in: `builder.Services.AddValidation()`. Keep the request types in the API project, because the generator only looks there.
- Set `NumberHandling = JsonNumberHandling.Strict`. Otherwise the [OpenAPI document describes numbers with a text pattern](https://learn.microsoft.com/en-us/aspnet/core/release-notes/aspnetcore-10.0) instead of `integer`, and the generated TypeScript types become awkward.
- `OptionControl`, `OptionPart`, `TargetKind` and `EffectAction` are enums, and JSON holds them as `swatch`, `wheels`, `material` or `model-swap`: `new JsonStringEnumConverter(JsonNamingPolicy.KebabCaseLower)`. With plain strings, TypeScript refuses the generated type where `contract.ts` expects its own (tested on 17 December 2026). With enums it compiles, and shows when the two sides differ.
- The build writes the OpenAPI file, `ng-openapi-gen` turns it into TypeScript types and a client, and CI fails when the committed client is out of date.
- Errors use the standard `ProblemDetails` format.
- `dotnet run -- --migrate` applies migrations and seed data, then exits. The same command runs on your machine, in CI and in a deploy.
- A sleeping database must fail with error 40613, so that the API can answer 503. Azure holds the sign-in for about 16 seconds before it sends that error (measured on 17 December 2026), so give the connection 30 seconds instead of the standard 15. Use `UseSqlServer` with `ConnectRetryCount=0` in the connection string and without `EnableRetryOnFailure`. `UseAzureSql` would switch retries on by itself.
- The OpenAPI file (`/api/openapi/v1.json`) and the Scalar page (`/api/docs`) live under `/api/`, so the Worker forwards them. Switch on both in production too, because Microsoft's template offers the file only during development. Empty the document's list of servers with a document transformer. By default it names the API's internal address, and the generated client would put that in front of every path. Do not write `/` there instead: the client would then call `//api/v1/…`, which a browser reads as a server named `api`.
- In production the API answers 403 to every call under `/api/` that does not carry the Worker's secret. Otherwise anybody could go around the Worker and invent the visitor address that the limit on saving relies on.

**Two kinds of link.** The long one (`/cars/…/configure?v=…&o=…`) carries every option code and opens at once. The short one (`/b/7kq2m9xt`) is stored in SQL Server and keeps the price of that day, but it may have to wait until the database is awake. So the page gives everybody the long one, and makes a short one for whoever asks.

### 2.8 Database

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

| Table | Key | Holds | What the database itself refuses |
|---|---|---|---|
| `Bays` | `Id` | Anchor name in `hall.glb`, order | Two bays with the same anchor or place |
| `Cars` | `Id`, unique `Slug` | Names, year, wall text, blurb, base price, bay, asset folder, published or not | Two cars in one bay |
| `CarSpecs` | `CarId, SpecKey` | Label, number or text, unit, source link | A spec with both or neither, or without a source |
| `CameraPresets` | `CarId, Code` | Angle, height, distance, lens, how far the front axle lies from the middle | Values outside a sensible range |
| `OptionGroups` | `Id`, unique `Code` | Paint, finish, rims and so on, which control shows them and in which part of the panel, which views show them, and where they are when a view hides them | An unknown control or part, or a group that no view shows |
| `Options` | `Id`, unique `Code` | Label, swatch colour | A colour that is not a hex value |
| `OptionEffects` | `Id` | The rows of [section 2.6](#26-from-a-database-row-to-a-change-on-the-car) | A value that does not fit the action, or a colour that is not a hex value |
| `CarOptions` | `CarId, OptionId` | Price, default, order | Two defaults in one group for one car |
| `AssetCredits` | `Id` | Title, author, source, licence, changes made | A licence that is not on the allowed list |
| `Builds` | `Id` (GUID from the browser) | Share code, car, view, total price, date | A view that this car does not have |
| `BuildOptions` | `BuildId, OptionGroupId` | Chosen option and its price on that day | Two choices in one group, or an option this car does not offer |

`OptionGroups.ShownIn` holds the codes of the views as a JSON list in one column, not as rows of their own. An entry is only a code, the page always takes the whole list, and no foreign key could point from it to a view, because a view belongs to a car and a group to none. So the seed files are checked when they are read: every car in the showroom has to have each of these views.

[Appendix A](#appendix-a-tested-database-schema) has the full script that was tested. EF Core migrations create the real one. These mappings are easy to miss. Without the delete rules SQL Server refuses to create `Builds`:

```csharp
m.Entity<Option>().HasAlternateKey(x => new { x.Id, x.OptionGroupId });              // lets others point at "option in its group"
m.Entity<CarOption>().HasIndex(x => new { x.CarId, x.OptionGroupId })
    .IsUnique().HasFilter("[IsDefault] = 1").HasDatabaseName("UX_CarOptions_OneDefault");
m.Entity<Build>().HasKey(x => x.Id).IsClustered(false);                              // random ids make a poor clustered key
m.Entity<Build>().HasIndex(x => x.CreatedAtUtc).IsClustered();
m.Entity<Build>().Property(x => x.CreatedAtUtc)                                      // or the browser reads the time as local time
    .HasConversion(v => v, v => DateTime.SpecifyKind(v, DateTimeKind.Utc));
m.Entity<OptionEffect>().HasIndex(x => new { x.OptionId, x.TargetKind, x.TargetName, x.Action, x.Property })
    .IsUnique().HasFilter(null);                                                     // EF would skip rows without a Property
// .OnDelete(DeleteBehavior.Restrict) on Option→OptionGroup, CarOption→Option, Build→Car, Build→CameraPreset, BuildOption→CarOption
```

**Sample seed data.** It lives in JSON files under `api/src/Showroom.Api/Data/Seed/`. A loader makes the tables equal to the files in one transaction: it deletes rows that left the files, clears all bays and defaults, then writes the new values. Without the clearing, swapping the bays of two cars fails. If a saved build still uses a deleted row, the database refuses and nothing changes: put the row back.

`Cars` and `Bays`

| Slug | WallText | BasePrice | Bay | AssetFolder |
|---|---|---|---|---|
| `porsche-911-turbo-1975` | 911 TURBO | 148,000 | `Bay_01` | `porsche-911-turbo-1975/v2` |
| `bmw-m3-1986` | M3 | 92,000 | `Bay_02` | `bmw-m3-1986/v1` |
| `mazda-rx7-1992` | RX-7 | 64,000 | `Bay_03` | `mazda-rx7-1992/v1` |
| `audi-r8-2015` | R8 | 171,000 | `Bay_04` | `audi-r8-2015/v1` |
| `lancia-delta-integrale-1993` | INTEGRALE | 88,000 | `Bay_05` | `lancia-delta-integrale-1993/v1` |

`OptionGroups`, `Options`, `CarOptions` (prices for the Porsche) and `OptionEffects`

| Group (control) | Option | Price | Effects |
|---|---|---|---|
| `paint` (swatch) | `paint-signal-red`, default at the Porsche and the Lancia | 0 | `Body_Paint` colour `#B5121B`; `Light_Wall` colour `#D8232D` |
| | `paint-paper-white` | 0 | `Body_Paint` `#E9EBEE`; `Light_Wall` `#F0B400` |
| | `paint-night-black` | 0 | `Body_Paint` `#0B0B0D`; `Light_Wall` `#F2F2F2` |
| | `paint-lagoon-blue` | 650 | `Body_Paint` `#0B4F8A`; `Light_Wall` `#1E78D2` |
| | `paint-viper-green`, only at the Porsche | 1,650 | `Body_Paint` `#4C945C`; `Light_Wall` `#0F8A45` |
| `finish` (segmented) | `finish-gloss`, default | 0 | `Body_Paint` roughness 0.35, metalness 0, clearcoat 1 |
| | `finish-metallic` | 900 | roughness 0.4, metalness 0.7, clearcoat 1 |
| | `finish-matte` | 2,100 | roughness 0.62, metalness 0, clearcoat 0 |
| `rims` (segmented) | `rims-original`, default | 0 | `Wheel_Slots` model-swap `self` (the car's own rims) |
| | `rims-mesh` | 1,800 | `Wheel_Slots` model-swap `rims/mesh/v1/rim.glb` (the BMW's wheel; the BMW itself offers `rims-turbo`, the Porsche's) |
| `caliper` (swatch) | `caliper-black`, default; `caliper-red` | 0; 350 | `Caliper_Paint` colour `#1A1B1E`; `#C8102E` |
| `headlights` (toggle) | `headlights-on`, default; `headlights-off` | 0 | `Headlight_Glow` intensity 300; 0 |
| `taillights` (toggle) | `taillights-on`, default; `taillights-off` | 0 | `Taillight_Glow` intensity 0.5; 0 |
| `accent` (swatch) | `accent-white`, default; `accent-amber`; `accent-blue` | 0 | `Accent_Glow` colour `#FFFFFF`; `#FFB066`; `#6FB7FF` |
| `wall` (segmented) | `wall-match`, default; `wall-white`; `wall-stripes` | 0 | `Light_Wall` number `mode` 0; 1; 2 |

Four paints are on every car. The fifth belongs to one car alone, because people know the car by it. It comes last in the list and is never the default. It is a real paint of this car, in the colour that it has on photos in soft daylight. Its wall has a colour that no other paint's has: the car stands out from it, and it is dark enough for white letters.

| Car | Its own paint | Price | `Body_Paint` | `Light_Wall` | The real paint |
|---|---|---|---|---|---|
| Porsche | `paint-viper-green` | 1,650 | `#4C945C` | `#0F8A45` | Vipergrün-Diamant (Viper Green Diamond), code 249 in 1974 and 1975 ([Porsche's list](https://files.porsche.com/f/332100/bfe709c226/911-g-overview-paint-colours.pdf)). Porsche showed the first 911 Turbo in it, in Paris on 3 October 1974 ([Porsche](https://newsroom.porsche.com/en/press-kits/50-years-porsche-turbo/The-beginning-of-the-series.html)) |
| BMW | `paint-salmon-silver` | 950 | `#94979A` | `#7A3CC0` | Lachssilber-metallic (Salmon Silver), code 203, from March 1986 to August 1989 ([1](https://www.e30zone.net/e30wiki/index.php?title=M3), [2](https://bimmertips.com/bmw-e30-m3-paint-color-options/)) |
| Mazda | `paint-montego-blue` | 700 | `#1D2F3E` | `#078A8C` | Montego Blue Mica, code M8, in Japan from December 1991 to August 1993 ([1](https://221616.com/catalog/mazda/efinirx7/199112_199710/2501591/), [a car of 1992](https://www.japaneseclassics.com/vehicle/efini-rx-7-type-x/)) |
| Audi | `paint-camouflage-green` | 1,900 | `#4B5A5A` | `#D6550A` | Camouflagegrün Metallic (Camouflage Green), code LX6T ([1](https://www.automotivetouchup.com/touch-up-paint/audi/2017/r8/), [a V10 of 2018](https://autohunter.com/Listing/Details/37084648/6KMile-2018-Audi-R8-V10-Coupe)) |
| Lancia | `paint-ginestra-yellow` | 1,200 | `#F0B31C` | `#1F3FB0` | Giallo Ginestra, only on a series of 220 cars from November 1993 ([1](https://www.artcurial.com/en/sales/6446/lots/44-a), [2](https://rmsothebys.com/auctions/mo23/lots/r0144-1994-lancia-delta-hf-integrale-evoluzione-ii-giallo-ginestra)) |

The finishes, the other rims and the red calipers cost about the same share of the car's price on every car:

| Option | Porsche | BMW | Mazda | Audi | Lancia |
|---|---|---|---|---|---|
| `finish-metallic` | 900 | 550 | 400 | 1,050 | 550 |
| `finish-matte` | 2,100 | 1,300 | 900 | 2,450 | 1,250 |
| `rims-mesh`, at the BMW `rims-turbo` | 1,800 | 1,100 | 800 | 2,100 | 1,050 |
| `caliper-red` | 350 | 220 | 150 | 400 | 210 |

Where each group stands in the panel, and which views show it. The first of its views is the one that the page offers when another one hides it, on a button that names it: *Look closer* for `detail`, or *See the rear*. So it is never `three-quarter`, which makes no English there. Three groups and one view have a short name for small screens and for the words about a choice: `caliper` is *Calipers*, `accent` is *Outline*, `wall` is *Wall*, and `three-quarter` is *¾*.

| Group | Part | Views that show it | Where it is in the others |
|---|---|---|---|
| `paint`, `finish` | `paint` | All six | |
| `rims` | `wheels` | `side`, `three-quarter`, `front`, `rear`, `detail` | at the sides |
| `caliper` | `wheels` | `detail` | behind the rims |
| `headlights` | `light` | `front`, `three-quarter` | at the front |
| `taillights` | `light` | `rear` | at the back |
| `accent` | `light` | All six | |
| `wall` | `light` | `side`, `three-quarter`, `front`, `rear`, `detail` | behind the car |

`CameraPresets`, the same for every car. They were chosen by eye, with the light at a car ([ADR 21](docs/adr/0021-the-light-at-a-car.md)).

| Code | Around | Up | Distance | Looks at height | Lens |
|---|---|---|---|---|---|
| `three-quarter` | 44° | 3.5° | 6.2 m | 0.92 m | 36° |
| `front` | 62° | 3° | 6.0 m | 0.82 m | 36° |
| `side` | 0° | 3° | 6.6 m | 0.95 m | 36° |
| `rear` | −50° | 5° | 6.2 m | 0.85 m | 36° |
| `top` | 0° | 80° | 4.6 m | 0.40 m | 55° |
| `detail` | 12° | 3° | 6.0 m | 0.60 m | 26° |

`detail` is a close view of the wheels. Where the picture is too narrow for both, the camera looks at the front one, so this row also holds how far the front axle lies from the middle of the car. The wheels of `hero.glb` say it: 1.14 m at the Porsche, 1.28 m at the BMW, 1.21 m at the Mazda, 1.33 m at the Audi and 1.24 m at the Lancia.

### 2.9 Hosting and delivery

| Part | Where | Cost | Limits that matter |
|---|---|---|---|
| Web app, models, catalogue file, forwarding of `/api`, notes about visits | Cloudflare Worker with static files | $0 | [25 MiB per file; static files are free and unlimited](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/); 100,000 Worker calls a day |
| API | Azure Container Apps, East Asia, 0.25 vCPU, 0 to 1 instance | $0 within the [monthly grant](https://learn.microsoft.com/en-us/azure/container-apps/billing) | Sleeps when unused, and the first call then takes 20 to 50 s. The newer Express type wakes faster but [does not accept personal Microsoft accounts](https://learn.microsoft.com/en-us/azure/container-apps/express-faq) |
| Database | Azure SQL Database [free offer](https://learn.microsoft.com/en-us/azure/azure-sql/database/free-tier?view=azuresql) | $0 | Sleeps after 15 quiet minutes. The first connection then fails and waking takes up to a minute. 100,000 vCore-seconds a month |
| API image | GitHub Container Registry | $0 | Public image, built by the .NET SDK, so you need no Docker on your machine |
| Domain `longhall.dev` | Cloudflare Registrar | about $12 a year | Worth it: `workers.dev` addresses are often abused for phishing, so a company network may block them |

- **Let the database sleep.** One wake-up uses about 1,000 of the 100,000 free vCore-seconds, so there are about 100 a month. No health check or scheduled call may touch it. Develop against your local SQL Server: a query window left open on the cloud database uses up the month in 40 hours.
- After 30 days Azure switches everything off unless you have moved to pay-as-you-go, which has no spending cap. Set two alerts: *Free amount remaining* below 10,000 on the database on day one, and a budget of $1 as soon as Azure accepts it, because a new subscription [may need up to 48 hours](https://learn.microsoft.com/en-us/azure/cost-management-billing/costs/tutorial-acm-create-budgets). The budget alone would not tell you that the free database is about to stop.
- **Plan B:** [MonsterASP.NET](https://www.monsterasp.net/Pricing/) hosts .NET 10 with SQL Server for $23.40 in the first year, then $30 a year, and does not sleep.

**Serving large models fast**

- Files under `/models/` sit in versioned folders and are cached for a year. The rule is in `web/public/_headers`: `/models/*` gets `Cache-Control: public, max-age=31536000, immutable`. So does `/media/*`, where the build puts the typeface under a name that changes with its content, and since milestone 10 the program and its styles, whose names change the same way. The pictures in `/preview/` are kept for a year too, because a new one gets a new name.
- The small `far` cars load first, together with the hall. `hero` loads when you head for a car or come near it in the hall, its neighbours one after another when the hall is quiet. A download that nobody needs any more is given up ([ADR 19](docs/adr/0019-detailed-models-for-the-nearest-cars-prepared-in-pieces.md)).
- Meshopt shrinks the files themselves, because Cloudflare does not compress GLB on the way. `npm run build` then puts a copy packed with gzip beside each of them, `hero.glb.gz` beside `hero.glb`, which is a fifth smaller again. The page fetches these copies, and its loader unpacks them while they come, in pieces, so that no frame waits. They are never in git, and `npm start` has none: there the page takes the files as they are.
- A missing file must answer 404, or the loader fails with a confusing message. Cloudflare sends existing files without running the Worker and hands it every other path. The Worker forwards `/api/`, takes the page's notes about a visit at `/note` ([ADR 22](docs/adr/0022-the-page-tells-its-own-worker-how-a-visit-goes.md)), answers 404 for a path with a file extension, and returns the app for the rest: `env.ASSETS.fetch(new URL('/', request.url))`. On the way it writes into the page what a chat shows for this address, such as the car in its paint ([ADR 23](docs/adr/0023-the-worker-writes-the-link-preview-of-each-address.md)). Where the app has no page, it returns the app with the status 404, so that a program that checks links notices.

```jsonc
// web/wrangler.jsonc, the part that matters
"main": "worker/index.ts",
// No "not_found_handling" and no "run_worker_first": with both, a missing model would return the start page.
"assets": { "directory": "dist/longhall/browser", "binding": "ASSETS" },
// The automatic log entries would store visitors' IP addresses.
"observability": { "logs": { "enabled": true, "invocation_logs": false } }
```

**What the page may load** (milestone 10). The same file sends the security headers. The content security policy allows this site's own files and nothing else, except what the models need: WebAssembly (`'wasm-unsafe-eval'`), the thread that unpacks them (`worker-src blob:`) and the pictures in them (`blob:`). It names the few lines of script in `index.html` by their fingerprint, and a test tells the new one when they change. Styles keep `'unsafe-inline'`, because Angular puts those of its components into the page while it runs. The browser tests run against the real Worker, so a rule that is too strict fails there.

**A deploy, in order**

1. Test everything. The browser tests also make the catalogue file and build the page, and exactly this tested build goes online. Since milestone 9 four of GitHub's machines share these tests, and since milestone 10 two more run them in Safari's engine. Each builds the page itself, and nothing goes online unless all six built the same one.
2. Publish the API image.
3. Only when a migration or a seed file has changed since the commit that last changed the database: open the database firewall for GitHub's machine, run `--migrate`, and close the firewall again, even after a failure. The database carries that commit as a tag at Azure. A mark in Git would miss a database that was set up again, and a deploy that failed halfway. `--migrate` keeps trying for five minutes, because the database may be asleep and a new firewall rule needs time.
4. Deploy the API.
5. Deploy the web app with the new catalogue file.
6. Check the live site with `/api/v1/status`. If step 3 did nothing, ask for `/api/openapi/v1.json` instead and compare the commit in its header `X-Api-Commit`: it also comes from the API, but lets the database sleep on. `/health/live` would prove nothing here, because the Worker does not forward it and answers with the start page and status 200.

GitHub signs in to Azure without a stored password (OIDC), and the API signs in to the database with a managed identity. Give the migrate step `AZURE_TOKEN_CREDENTIALS: AzureCliCredential`, or [the sign-in can fail on some of GitHub's machines](https://docs.github.com/en/actions/how-tos/troubleshoot-workflows). Right after signing in, run `az account get-access-token --resource https://database.windows.net/ --output none`. GitHub's proof of identity lasts only five minutes, and waiting for the firewall can take that long. After this command the Azure CLI already holds a token for the database. Only the deploy identity may change tables; the API's identity reads and writes rows.

**Going back:** start the job `deploy` of the last good version again on GitHub ([steps](docs/runbook.md#go-back-to-an-earlier-version)). It puts the page and the API of that version online together, in about two minutes. Database changes only add things; removing a column waits for a later release, so the previous version keeps running. The rows go back as well, because each deploy loads the seed files of its own version. Only when a visitor has saved something that the newer version brought does the deploy stop at the migration, and the runbook says what to do then.

### 2.10 Tests

| Layer | Tool | What it proves |
|---|---|---|
| API rules | xUnit | Prices, build rules, share codes |
| API with a real database | xUnit, `WebApplicationFactory`, SQL Server | Endpoints, constraints, saving twice, conflicts. Uses your local SQL Server at home and a container in CI |
| Angular | Vitest | Stores, link codec, components with `NullShowroom` |
| Engine | Vitest, without a browser | Camera maths, state changes, effect handlers, quality rule |
| Agreement between parts | Node scripts in CI | Same prices on both sides, client matches the API, every effect target exists in the car files, file budgets |
| Whole site | Playwright, in Chromium and since milestone 10 also in Safari's engine | Main journeys, keyboard only, with the API blocked, without WebGL 2, a picture that the graphics card drops, the accessibility of every page (axe), whether every word stands out from the picture behind it and everything with the focus can be seen, and what the page weighs |
| Links | A Node script | Every link inside the repository leads to a file or a heading, on every push. Links to other sites are asked once a week, because one that is down for an hour must not stop a deploy |
| The site online, once a week | Playwright in both engines, without waking the database | The hall, a car and the pages to read open, with no error in the browser and no call of the API. On a slow line the files of the hall come within [their limit](#36-performance-budget) |

**The 3D part is tested through its state, not through screenshots.** Every build exposes `window.__showroom` with the current place, view, quality and material colours, and tests wait until those match. It can only be read. There is no separate build for tests, because the build that the browser tests use is the one that goes online. CI machines have no graphics card, so Chromium needs `--use-gl=angle --use-angle=swiftshader-webgl --enable-unsafe-swiftshader`, a small window and the Low level. Pictures are compared by eye on a real machine.

---

## 3. Asset pipeline

### 3.1 Blender or code?

| Blender | Code |
|---|---|
| The hall, built by a script, and its light, baked by Cycles | The light on the cars, reflections, glow and colour |
| Named points for bays, walls and cameras | Light wall, model name, accent light |
| Cleaning a downloaded car: scale, parts, names, materials | Paint, finish, rim swap, lamps |
| Exporting GLB files | Compression, detail levels, checks |

### 3.2 Check a model before you download it

All answers must be yes:

1. The licence field says CC Attribution or CC0. Not "NonCommercial", "NoDerivatives", "Editorial" or "Standard".
2. The author describes making it, or shows work in progress or the working file.
3. The profile looks like one artist's work: not dozens of cars in different styles with empty descriptions.
4. No game is named in the title, text or tags.
5. The paint, glass, wheels and lamps look like separate parts in the preview.

Also look for a **"NoAI" mark**, among the tags and in the page's source text (search for `noai`). [Sketchfab's terms](https://sketchfab.com/terms) forbid giving a marked model to generative AI programs. You may still show such a car, but you must prepare it without Claude.

Then add an entry to `assets/SOURCES.md` and keep a dated screenshot of the page, taken while signed out, in `assets/source/<slug>/`. Pages and owners change: Sketchfab itself was sold in August 2026.

```
## Porsche 911 Turbo 3.0 (1975)
Page, author:           <link>, Lionsharp Studios
Licence:                CC BY 4.0, https://creativecommons.org/licenses/by/4.0/
Author's note:          the design of the car belongs to Porsche AG
Downloaded:             <date>, screenshot in assets/source/porsche-911-turbo-1975/page.png
Made by the author:     <their own words or a work-in-progress link>
NoAI mark:              none on <date>
Changes:                clearcoat shell removed, badges covered, parts split and renamed, compressed
```

The Credits page shows the same facts on a card for each car: title, author, link, licence with link, and what was changed. The heading is the name of the car, because some titles are made for a list of downloads, such as "[FREE] BMW M3 E30". A note that must be repeated goes at the end of the title, for example "Porsche 911 Turbo 3.0 (1975), car design by Porsche AG". Sketchfab [suggests the wording](https://help.sketchfab.com/en/articles/16152215-crediting-users-for-3d-model-downloads).

### 3.3 Names

Use letters, digits and underscores only. Three.js removes `.`, `:`, `/`, `[` and `]` from object names while loading, so Blender's automatic `Rim_FL.001` arrives as `Rim_FL001`. L and R are as seen from the driver's seat.

**Car file**

| Object | Meaning |
|---|---|
| `Wheel_FL`, `Wheel_FR`, `Wheel_RL`, `Wheel_RR` | Empties at the centre of each hub, with tyre and rim as children. **Never a mesh**, because compression changes the position and scale of mesh objects |
| `Rim_FL` …, `Tyre_FL` … | Children of the wheel |
| `Caliper_FL` …, `Disc_FL` … | Beside the wheel, not inside it: a caliper must not turn with the wheel |
| `Headlight_L`, `Headlight_R`, `Taillight_L`, `Taillight_R` | Lamp parts that glow |
| `Interior_…` | Seats, dashboard, engine: left out of `far.glb` |
| `LampGlass_…` | Clear glass over the lamps (milestone 9): left out of `far.glb` too, because all glass is opaque there and would hide them |
| `Part_…` | Anything an option can show or hide, for example `Part_Rear_Wing` |

| Material | Used on |
|---|---|
| `Body_Paint` | Everything in body colour, and nothing else |
| `Glass` | Windows |
| `Rim_Metal` (more: `Rim_…`) | Rims. The app hides materials starting with `Rim_` when rims are swapped |
| `Tyre_Rubber`, `Caliper_Paint`, `Headlight_Glow`, `Taillight_Glow` | As named |
| `Trim_Dark`, `Trim_Chrome`, `Interior`, `Plate` | The rest |

Colour and glow are set on the **material**, so one database row covers all four calipers. Object names matter for things that are shown, hidden, swapped or moved.

**Hall file**

| Object | Meaning |
|---|---|
Since milestone 4 ([ADR 12](docs/adr/0012-factory-hall-in-baked-light-on-a-matte-floor.md)):

| Object | Meaning |
|---|---|
| `Hall_Shell`, `Hall_Ceiling`, `Hall_Outside`, `Floor`, `Ground`, `Ground_Far`, `Neighbours` | The parts in baked light: the walls inside, the ceiling's boards, the front, the floor, the forecourt and the street, the far ground, and the buildings around. Each carries `light_scale`, the number its light is divided by |
| `Hall_Frames` | The seven steel frames: one shape, drawn seven times (`EXT_mesh_gpu_instancing`) |
| `Hall_Steelwork` | The other steel. Its corners and those of the frames carry `_OCCLUSION`: the share of the light around that reaches them |
| `Hall_Lamps` | The shades and housings of the lamps |
| `Hall_Windows`, `Door_01` … `Door_04` | The glass of the windows, and the four leaves of the glass gate. It folds into the hall: on each side the outer leaf turns on the wall, and the inner one on the outer |
| `Light_01` … `Light_44` | The glowing parts of the lamps, numbered from the doors. Custom properties `watts`, `colour`, `brightness`, `kind`, `shape` (lens or diffuser), `size_m` and `axis`; a lens also has `cone_deg` and `blend`, and a car's two spotlights and its hanging lamp have `bay` |
| `Trees`, `Sky` | Lime trees, whose leaves are cut out of a picture, and the sky at blue hour |
| `Bay_01` … `Bay_05` | Empties on the floor where the middle of a car stands. The car is parallel to its wall, nose towards the doors |
| `Wall_Bay_01` … `Wall_Bay_05` | Empties where milestone 5 puts a light wall. Custom properties `width_m`, `height_m` and `walls_layer`: which of the three layers of the light walls' picture holds its light |
| `Cam_Outside`, `Cam_Doors`, `Cam_Hall_Start`, `Cam_Hall_End` | Camera points |
| `Probe_Hall`, `Probe_Outside` | The points from which steel, shades and glass see the hall and the street (milestone 5). Custom properties `box_min` and `box_max`: the box that each picture is fitted to |
| `Sign_Front` | The middle of the sign over the gate, which the code makes. Two extra fields, `width_m` and `height_m`, are the space for its letters |
| The scene | Custom properties `light_map` (the name of the light picture), `light_scale`, `walls_map` (the name of the light walls' picture), `wall_light_scale` and `exposure` |

`hall.py` builds the hall from the numbers of `hall.json`. The main ones:

| Part | Size |
|---|---|
| Hall | 16 m wide and 68 m long inside. The trusses' underside 7.3 m above the floor, the boards of the ceiling above them |
| Frames | Seven, 3, 13, 23 … 63 m from the doors: two columns of H-shaped steel, 30 cm, and a truss 1.8 m deep. No column stands in front of a light wall |
| Bays | Right and left in turn, 10 m apart, the first 18 m from the doors. The middle of each car is 3.5 m from the middle of the hall |
| Light wall | 8.8 × 4.7 m, 35 cm in front of the side wall |
| Lamps | 78, baked. Inside: two spotlights on the trusses for each car, six enamel lamps over the walk, a narrow lamp on every column, four lamps on each truss that wash the boards, and two that light the old gate in the end wall. Outside: two floodlights, a lamp at the foot of each of the four piers, two lanterns and two lit workshop windows. Five more, behind the light walls, wait for milestone 5 |
| Camera | 38° lens, 1.9 m above the floor in the hall |
| Front | 17.5 m wide, of brick and stone, the top of its wall 11.6 m high. A glass gate of four leaves, 8 × 4.8 m, under steel girders, with a tall window on each side |
| Camera points | `Cam_Outside` before the front, so that the whole front is in the picture. `Cam_Doors` in the doorway (position 0). `Cam_Hall_Start` 12 m before the first car (position 1), `Cam_Hall_End` 12 m before the last |

### 3.4 From download to website

You need only these Blender skills: move around, select, rename, hide, separate (P), join (Ctrl+J), apply scale and rotation (Ctrl+A), set the origin, and assign a material to selected faces. Plan 5 hours for your first car and 3 to 5 for each later one.

1. **Download** with your own Sketchfab account into `assets/source/<slug>/`. Keep the original untouched and work in `work.blend`.
2. **Scale and place.** Compare the length with the maker's figure. The nose points to −Y, tyres touch Z = 0, the origin sits midway between the axles. Apply scale and rotation.
3. **Remove** what nobody sees: engine, underbody, doubled parts, a separate clearcoat shell (Three.js makes its own).
4. **Split and rename** to match section 3.3. If paint or wheels cannot be separated within 2 hours, take a substitute car.
5. **Reduce the textures.** Cars like these arrive with 18 to 46 pictures of up to 4096 pixels. Keep at most 12: tyres, rims, lamps, interior, plate. Paint, glass, trim and chrome get plain values, because a colour picture on `Body_Paint` would tint every paint. One exception: if the door gaps exist only in the paint's normal map (a picture that fakes fine surface detail), keep that map and hand it to the app's paint material.
6. **Cover** badges, brand lettering and the number plate where you can: delete a loose badge, give a flat one the paint's material, paint over lettering in the texture.
7. **Export**, then run the pipeline and look at the car from all its views.

**Claude can do much of steps 2 to 6** through Blender's Python. Either ask for a script and run it yourself, or connect Claude to Blender through an MCP server. [Blender Lab has an official one](https://www.blender.org/lab/mcp-server/) (Blender 5.1 or later). Such a server runs code inside Blender, so save first, work on a copy, and keep it on your own machine.

**Rims.** Take them from your own cars: their licence already allows it, and every car you prepare adds a rim for the others. The seed data starts with the BMW's, as `rims-mesh`, and offers the Porsche's on the BMW, as `rims-turbo`. Place each rim around its own centre, with the outer face looking along +X (the car's left side). The app measures the car's own rim, gives the new one the same diameter and width, and turns it round on the right-hand side. Separate rim models need the same checks as cars. Two free ones looked at for this plan fail the first: their text says CC0, their licence field says "Free Standard".

### 3.5 Export and compression

`export.py` writes one uncompressed GLB per car and per rim and one for the hall, using Blender's glTF exporter with: `export_format='GLB'`, `export_yup=True`, `export_apply=True`, `export_extras=True` (custom properties), `export_image_format='AUTO'`, and cameras, lights, animations, Draco and Meshopt all off. Compression comes later, in one place.

```powershell
Set-Alias blender "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
blender --background assets/source/porsche-911-turbo-1975/work.blend --python-exit-code 1 --python assets/blender/export.py
node assets/pipeline/build-car.mjs porsche-911-turbo-1975 v1
node assets/pipeline/check-models.mjs
```

`build-car.mjs` makes three files per car. Its core was tested on the Khronos car:

```js
// assets/pipeline/car-steps.mjs
import { Primitive } from '@gltf-transform/core';
import { clearNodeParent, clearNodeTransform, compactPrimitive, dedup, join, meshopt, prune, simplify, simplifyPrimitive, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { KEEP, markSkins } from './skins.mjs';

// "normals": at 1, normals that turn by 1 over a distance count as much as a surface that moves by that distance.
// "skin": where a part lies on the paint, no further above it than this in metres, both stay as they are.
export const LEVELS = {
  hero: { triangles: 150_000, error: 0.0005, texture: 1024, normals: 1 },
  lite: { triangles: 80_000, error: 0.002, texture: 512, normals: 1, skin: 0.0015 },
  far: { triangles: 30_000, error: 0.006, texture: 128, outsideOnly: true },
};
const UNUSED = ['KHR_materials_variants', 'KHR_materials_transmission', 'KHR_materials_iridescence'];
const OWN_PART = /^(Wheel_(FL|FR|RL|RR)|Part_.+)$/; // parts the app swaps, turns or hides

const nodes = (doc) => doc.getRoot().listNodes();
const ownPart = (node) => { for (let n = node; n; n = n.getParentNode()) if (OWN_PART.test(n.getName())) return n; return null; };
export const countTriangles = (doc) => nodes(doc).flatMap((n) => n.getMesh()?.listPrimitives() ?? [])
  .reduce((sum, p) => sum + (p.getIndices() ?? p.getAttribute('POSITION')).getCount() / 3, 0);

/** Removes what the app never uses. Refracting glass alone made a frame about 2.5 times as expensive. */
const strip = ({ outsideOnly }) => (doc) => {
  for (const ext of doc.getRoot().listExtensionsUsed()) if (UNUSED.includes(ext.extensionName)) ext.dispose();
  for (const mat of doc.getRoot().listMaterials()) if (mat.getName() === 'Glass')
    mat.setAlphaMode(outsideOnly ? 'OPAQUE' : 'BLEND').setMetallicFactor(0).setRoughnessFactor(0.05).setBaseColorFactor([0.02, 0.02, 0.025, outsideOnly ? 1 : 0.35]);
  if (outsideOnly) for (const n of nodes(doc)) if (/^(Interior|LampGlass)_/.test(n.getName())) n.setMesh(null);
};

/** Puts each mesh directly under its part, or under one "Body" object. Only then is joining safe. */
const groupByPart = ({ outsideOnly }) => (doc) => {
  const body = doc.createNode('Body');
  doc.getRoot().listScenes()[0].addChild(body);
  const meshNodes = nodes(doc).filter((n) => n.getMesh());
  const partOf = new Map(meshNodes.map((n) => [n, outsideOnly ? null : ownPart(n)]));
  const loose = meshNodes.filter((n) => !partOf.get(n));
  // Detach everything first, move it second: an object that is moved while it still has children misplaces them (4.5.1).
  for (const n of [...new Set(partOf.values()), ...loose]) if (n) clearNodeParent(n);
  for (const n of loose) {
    const mesh = n.getMesh();
    if (mesh.listParents().filter((p) => p.propertyType === 'Node').length > 1) n.setMesh(mesh.clone()); // copies share one mesh
    body.addChild(n.setName(''));
    clearNodeTransform(n);
  }
  for (const [n, part] of partOf) if (part && part !== n) n.setName('');
};

/**
 * Where paint folds into a gap, its normals turn within a few millimetres. By position alone, the simplifier stretched
 * the triangles along such a fold far into the lid, and the turn of the light with them: dark streaks on the Porsche.
 * So this weighs the normals too. The wheels keep the old way: weighed, their rims and tyres kept 12,400 more
 * triangles in "lite", over its budget, although their small shapes showed no streaks.
 */
const simplifyKeepingTheLight = (ratio, { error, normals: weight }) => (doc) => {
  for (const mesh of doc.getRoot().listMeshes()) {
    const onWheel = mesh.listParents().some((p) => p.propertyType === 'Node' && ownPart(p)?.getName().startsWith('Wheel_'));
    for (const piece of mesh.listPrimitives()) {
      if (onWheel || !weighable(piece)) simplifyPrimitive(piece, { simplifier: MeshoptSimplifier, ratio, error });
      else simplifyWithNormals(piece, ratio, error, weight);
      if (piece.getIndices().getCount() === 0) piece.dispose();
    }
    if (mesh.listPrimitives().length === 0) mesh.dispose();
  }
};
/** Triangles with positions and normals as plain numbers, as Blender exports them. */
const weighable = (piece) => piece.getMode() === Primitive.Mode.TRIANGLES && ['POSITION', 'NORMAL'].every((name) =>
  piece.getAttribute(name)?.getArray() instanceof Float32Array && !piece.getAttribute(name).getNormalized());

/**
 * Marks where a part lies closely on the paint, and where the lens of a lamp lies so on a second layer of its own. "lite"
 * may move a surface by 8 mm, and the Porsche's stone guards lie 1.3 mm above the paint, which showed through in spots.
 */
const keepSkins = ({ skin }) => (doc) => {
  const pieces = nodes(doc).filter((n) => n.getMesh() && !ownPart(n)).flatMap((n) => n.getMesh().listPrimitives()).filter(weighable);
  const of = (name) => pieces.filter((piece) => piece.getMaterial()?.getName() === name);
  const [paint, lamps, glass] = [of('Body_Paint'), of('Lamp_Lens'), of('Glass')];
  markSkins(doc, [[paint, pieces.filter((piece) => !paint.includes(piece) && !glass.includes(piece))], [lamps, lamps]], skin);
};
/** Takes the marks away again, because the website needs none. */
const forgetSkins = (doc) => {
  for (const mesh of doc.getRoot().listMeshes()) for (const piece of mesh.listPrimitives()) piece.setAttribute(KEEP, null);
};

/** simplifyPrimitive() of glTF-Transform 4.5.1, with meshoptimizer's simplifyWithAttributes in place of simplify. */
function simplifyWithNormals(piece, ratio, error, weight) {
  if (piece.getIndices().getCount() < piece.getAttribute('POSITION').getCount() / 2) compactPrimitive(piece);
  const indices = piece.getIndices();
  const before = Uint32Array.from(indices.getArray());
  const [after] = MeshoptSimplifier.simplifyWithAttributes(before, piece.getAttribute('POSITION').getArray(), 3,
    piece.getAttribute('NORMAL').getArray(), 3, [weight, weight, weight], piece.getAttribute(KEEP)?.getArray() ?? null,
    Math.floor((ratio * before.length) / 3) * 3, error);
  piece.setIndices(indices.clone().setArray(after));
  if (indices.listParents().length === 1) indices.dispose();
  compactPrimitive(piece);
  if (piece.getAttribute('POSITION').getCount() <= 65_534) piece.getIndices().setArray(new Uint16Array(piece.getIndices().getArray()));
}

export async function buildLevel(doc, level, encoder) {
  await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
  // Without keepUniqueNames, materials with the same values become one, and the other names disappear.
  await doc.transform(strip(level), dedup({ keepUniqueNames: true }), groupByPart(level), prune({ keepLeaves: false }),
    join({ keepMeshes: false, keepNamed: false }), weld());
  if (level.skin) await doc.transform(keepSkins(level));
  const ratio = Math.min(1, level.triangles / countTriangles(doc));
  if (ratio < 1) await doc.transform(level.normals ? simplifyKeepingTheLight(ratio, level)
    : simplify({ simplifier: MeshoptSimplifier, ratio, error: level.error }));
  await doc.transform(forgetSkins);
  return doc.transform(prune(), textureCompress({ encoder, targetFormat: 'webp', resize: [level.texture, level.texture], quality: 80 }),
    meshopt({ encoder: MeshoptEncoder, level: level.outsideOnly ? 'high' : 'medium' })); // 'high' keeps only 8-bit normals, which bends reflections
}
```

`build-car.mjs` around it reads `assets/source/<slug>/export.glb`, calls `buildLevel` once per level with `sharp` as the encoder, and writes `web/public/models/<slug>/<version>/hero.glb`, `lite.glb` and `far.glb`. It makes the other files too. With `hall <version>` it only compresses, because pruning would delete the named points: the seven steel frames become one shape that the graphics card draws seven times (`EXT_mesh_gpu_instancing`), the photos become WebP of at most 1024 pixels, and `meshopt()` at level `medium` keeps 14 bits for the coordinates in pictures and 16 for colours. It writes `hall/<version>/hall.glb` and, as WebP, the picture of light that `bake.py` left as `light.png` beside the export. `build-hall.mjs` runs `hall.py`, `bake.py`, `export.py` and this step in one go. With `rims/mesh v1` or `rims/turbo v1` it calls `buildLevel` once, with `{ triangles: 11_000, error: 0.002, texture: 512 }`, and writes `rim.glb`. `prune()` also drops texture coordinates that no texture uses, so give it `keepAttributes: true` if you ever add liveries. For KTX2 later, the step needs [KTX-Software](https://github.com/KhronosGroup/KTX-Software/releases) 4.4 or newer and a decoder in the app.

### 3.6 Performance budget

**Files.** The right-hand column is what the script made of the Khronos car, prepared as described in [milestone 3](#milestone-3-the-hall). The original has 11.8 MB and 213,000 triangles.

| File | Size | Triangles | Draw calls | Reached in the test |
|---|---|---|---|---|
| `hero.glb` | ≤ 4.1 MB | ≤ 155,000 | ≤ 45 | 3.83 MB, 150,800, 40 |
| `lite.glb` | ≤ 2.4 MB | ≤ 85,000 | ≤ 45 | 2.25 MB, 82,100, 40 |
| `far.glb` | ≤ 0.6 MB | ≤ 32,000 | ≤ 18 | 0.52 MB, 30,200, 15. Clean from 10 m away; closer, the door gaps show through |
| Each rim | ≤ 0.4 MB | ≤ 12,000 | ≤ 2 | 0.34 MB, 11,000, 2 |
| `hall.glb` with its light picture | ≤ 0.8 MB | ≤ 20,000 as drawn | ≤ 30 once the app has merged the lamps into one mesh | 0.70 MB (0.58 + 0.12), 13,971, 27 (milestone 4) |
| App code, compressed | ≤ 0.5 MB | | | 0.35 MB (milestone 10) |

**Whole page.** First view (hall, five `far` cars, code, fonts) ≤ 4.5 MB: the hall's own limit grew from 0.3 to 0.8 MB in milestone 4. After visiting every car ≤ 26 MB. The heaviest view: ≤ 260 draw calls and ≤ 500,000 triangles on High, ≤ 200 and ≤ 400,000 on Medium on a device that is touched. A computer keeps the `hero` models on Medium ([section 2.4](#24-the-3d-engine)), so the limits of High hold for it there. Measured with all five cars in milestone 10: 2.68 MB for the first view and 10.31 MB after every car on High. Since the models travel packed (25 December 2026) it is 2.15 MB and 8.23 MB. The most draw calls are 143, on the street, and the most triangles 497,032, in the hall with three detailed cars. With `lite` they are 320,949.

**The first wait.** On a first visit to the street, measured on the desktop below with `node e2e/measure-loading.mjs`, which plays the slower lines and processors. The limits are the measured times of 25 December 2026 and a quarter to a half more ([numbers](docs/performance.md#loading)). The still pictures of the street and the hall weigh ≤ 45 kB, ≤ 30 kB for an upright phone, and those of a car ≤ 60 kB.

| Line | Still picture of the street | 3D street |
|---|---|---|
| Computer, 40 Mbit/s | ≤ 0.5 s | ≤ 1.5 s |
| Phone, 9 Mbit/s and 85 ms, processor twice slower | ≤ 0.5 s | ≤ 3.5 s |
| Phone, 1.6 Mbit/s and 150 ms, processor four times slower | ≤ 1 s | ≤ 10 s |

**On a slow line**, 1.6 Mbit/s and 150 ms, every file of the hall's first picture is there after 16 s. That is what today's 2.16 MB need, and a third more. The weekly check measures it on the live site ([how the limit came about](docs/performance.md#files)).

**Frame rate, with bloom and reflections on unless the level says otherwise**

| Device | Level | Goal | Not acceptable |
|---|---|---|---|
| Desktop with graphics card, 1080p | High | 60 frames a second. Its screen can show 180, so the proof is the frame time: no frame longer than 16.7 ms | Below 60 |
| Mid-range laptop, 1080p | High or Medium | 60 | Below 45 |
| Mid-range phone | Medium or Low | 45 | Below 30 |

**What costs time.** Measured at 1600 × 900 on a desktop with a Radeon RX 9060 XT. That card is fast, and runs differ by up to 0.15 ms, so read the table as a hint, not as numbers for your visitors.

| Change | Draw calls | Triangles | Time on the graphics card |
|---|---|---|---|
| Everything on | 264 | 449,000 | 0.60 ms |
| Refracting glass instead of plain transparent glass | 724 | 1,288,000 | 1.47 ms |
| Without the floor reflection | 140 | 225,000 | 0.45 ms |
| Without bloom and tone mapping | 247 | 449,000 | 0.21 ms |
| Pixel ratio 1 → 1.5 → 2 | 264 | 449,000 | 0.75 → 1.51 → 2.57 ms |
| Detailed car left out of the reflection | 264 → 149 | 449,000 → 226,000 | 0.73 → 0.66 ms |
| Reflection at quarter size instead of half | 264 | 449,000 | 0.75 → 0.71 ms |
| Making a new environment map | | | 2.7 ms. The very first one takes 260 ms, so do it on the loading screen |

So never use refracting glass, lower the pixel ratio first, and switch off bloom second. The floor's reflection, the largest cost in this table, went with milestone 4. Phones work differently: measure again there.

**How to measure**

1. A developer panel (`?perf`) shows frame time, graphics time, draw calls and triangles (`stats-gl` and `renderer.info`). A frame is drawn in several passes, so set `renderer.info.autoReset = false` and call `reset()` once per frame. Otherwise you only see the last pass. Not every browser can measure the graphics time: the browser of the tests cannot, and most phones cannot either. The panel then says "not available", and that cell in `docs/performance.md` stays empty.
2. `/?bench` plays a fixed tour: the street, the opening, every car, every view, and the hall again. It prints the median, the slowest 5% and the worst frame, for each part and together, and how many frames missed their turn.
3. On a phone and on a laptop the same address plays the tour. *Copy* under the report puts it on the clipboard, for a message to yourself.
4. Write every run into `docs/performance.md`: date, commit, device, level, numbers. Start in milestone 3, not in milestone 10.

### 3.7 Checks that run by themselves

`check-models.mjs` runs in CI and fails when:

- a file is over budget (`budgets.json`),
- a required name is missing in `hero` or `lite`: four wheels, `Body_Paint`, `Glass`, `Caliper_Paint`, both lamp materials, or any material or object that an option of this car changes (the three things the code makes are not looked for),
- a car file has more than 12 textures,
- a wheel carries a mesh or is scaled,
- in `hero` or `lite`, the box around all parts of one material has moved by more than 2 cm compared with `export.glb` (checked on your machine, because the source files are not in git),
- the newest `lite` of a car shows its paint on more than 20 cm² of one side where `hero` shows another part (`paint-spots.mjs` draws both from five sides, milestone 10),
- a published car has no credit, or its folder is missing a file,
- a rim on the website came from a car that is not published, because its author is credited only through that car (`rims.json`),
- a bay of `bays.json` is missing in the newest hall file, has no light wall there or another place in its order, or there are more bays than the shader of the floor has places for their shadows.

The tests for this plan showed why. One version of the script put all four wheels in the wrong place. Another merged three materials into one, because their values happened to be equal. Neither gave an error.

---

## 4. Patterns and decisions

### 4.1 Design patterns

| Pattern | Where | What it solves here |
|---|---|---|
| Facade | `ShowroomEngine` | Angular sees ten methods instead of Three.js |
| State | Camera rig | Each state decides what input does and where it may lead. No pile of `isFlying` flags |
| Strategy | Effect handlers | Each action is a small class that can be tested alone |
| Simple factory | `createStageKit(level)` | Returns floor, bloom and car detail as one matching set per quality level. One function is enough here; a Factory Method would need a subclass per level |
| Observer | Engine events, Angular signals | The engine reports what happened without knowing who listens |
| Repository | `CatalogueRepository` and `BuildRepository` in Angular | Hide whether catalogue data comes from the file or the API, and how often a save asks until the database is awake |
| Null Object | `NullShowroom` | Tests and devices without WebGL need no special cases |
| Adapter | `SceneBridge` | Turns signals into commands, and events into signals |

**Left out on purpose:** a repository layer over EF Core (`DbContext` already is one), [MediatR and AutoMapper](https://www.jimmybogard.com/automapper-and-mediatr-commercial-editions-launch-today/) (commercial licences since July 2025, free for small companies, and little to gain with seven endpoints), NgRx (three small stores are enough), and Singleton (Angular's injector already provides one instance).

### 4.2 Decisions to record

One file each in `docs/adr/`, half a page: context, decision, alternatives, consequences. Write it in the milestone where the choice is made.

| # | Decision | Milestone |
|---|---|---|
| 1 | Cloudflare for files, Azure for API and database | 1 |
| 2 | No server-side rendering | 1 |
| 3 | One API project with feature folders | 1 |
| 4 | EF Core used directly: no repository layer, MediatR or AutoMapper | 2 |
| 5 | Options describe their own effects as rows; no `KHR_materials_variants` | 2 |
| 6 | The showroom opens from a catalogue file; the API is called when a visitor configures | 2 |
| 7 | TypeScript client generated from OpenAPI | 2 |
| 8 | Plain Three.js with `WebGLRenderer`; not angular-three, not WebGPU | 3 |
| 9 | Mirrored floor with distance blur. Replaced by 12 | 3 |
| 10 | 3D tested through state, not screenshots | 3 |
| 11 | Own model script instead of `gltf-transform optimize`; Meshopt and WebP | 3 |
| 12 | A hall of your own, and a floor that mirrors no lights | 4 |
| 13 | Cars lit by the hall, not by an HDRI | 5 |
| 14 | Real cars: licence and brand rules | 5 |
| 15 | The address decides where the visitor is | 6 |
| 16 | Bay positions in the hall file, camera views in the database | 6 |
| 17 | Signals in three small stores, no NgRx | 7 |
| 18 | Two kinds of share link, and build ids made by the browser | 8 |
| 19 | Detailed models for the nearest cars, prepared in pieces | 9 |
| 20 | Quality levels, the step-down rule, and WebP or KTX2 | 10 |

WebGPU is left out because the `postprocessing` library works only with `WebGLRenderer` (and so did Three.js' `Reflector`, which the floor used until milestone 4), and [users report slower frames with many objects](https://discourse.threejs.org/t/webgpurenderer-2x-slower-cpu-and-5-10x-slower-first-frame-than-webglrenderer-on-many-mesh-scenes-r183-same-on-both-backends/91904).

---

## 5. Milestones

| # | Milestone | Hours | Really spent | Total | Ends in week at 5 h | at 10 h | at 15 h |
|---|---|---|---|---|---|---|---|
| 1 | A page, an API and a database online | 18 | about 8 | 8 | 2 | 1 | 1 |
| 2 | The catalogue | 19 | about 15 | 23 | 5 | 3 | 2 |
| 3 | The hall | 27 | about 12 | 35 | 7 | 4 | 3 |
| 4 | A hall of your own | 16 | 16 | 51 | 11 | 6 | 4 |
| 5 | The first real car in its bay | 25 | 19 | 70 | 14 | 7 | 5 |
| 6 | Camera and navigation | 16 | 20 | 90 | 18 | 9 | 6 |
| 7 | The configurator | 21 | 16 | 106 | 22 | 11 | 8 |
| 8 | Save and share | 11 | 11 | 117 | 24 | 12 | 8 |
| 9 | All five cars and the opening | 17 | 17 | 134 | 27 | 14 | 9 |
| 10 | Speed, phones, accessibility | 18 | 18 | 152 | 31 | 16 | 11 |
| 11 | Launch | 11 | about 8 | 160 | 32 | 16 | 11 |

These are your hours: deciding, reviewing, accounts, Blender, testing on devices. The time Claude Code needs to write the code is small next to them and is not counted. They are estimates, so compare them with the hours you really spent after milestones 2 and 5, and adjust the rest. Milestone 4 took 3 hours from milestone 9: the front and the street are built, and there are no blades to open. Milestone 5 loses its blades too, but gains the light of the light walls on the room and on the floor near the car, so it keeps its 25. After milestone 5, milestones 1 to 5 had taken 70 of the 105 hours planned. Milestones 2, 4 and 5, where you decided, prepared a car in Blender and reviewed pictures as the rest asks of you, took 50 of 60. So milestones 6 to 11 keep 80% of their hours, 99 of 124, and *Total* counts the real hours of the milestones that are done. Milestone 6 timed the BMW: at your request Claude ran its stages in Blender, in 1 min 48 s, after about 45 minutes of work on its recipe and on the script, and you looked at the pictures. So the three cars of milestone 9 no longer cost you 3 to 5 hours each, and milestone 9 drops from 22 to 17 hours. In the end all eleven took about 160 hours, where the column *Hours* adds up to 199.

**You can show the site on a computer from the end of milestone 7:** two real cars, fully configurable, with a working link. Phones follow in milestone 10. Milestone 8 adds the part that shows most .NET skill. If time runs short, cut in this order: the fifth car, the fourth car, accent light. The end wall is part of the hall since milestone 4. Three cars are enough for the MVP.

Open the live site on your phone at the end of every milestone from 3 on.

### Milestone 1: A page, an API and a database online

**Goal:** a push to `main` puts a page, an API and a database online at no cost. Everything later is added to something that already works.

**Tasks**

- [x] **You:** install the tools: `winget install Microsoft.DotNet.SDK.10`, `winget install Microsoft.AzureCLI` and `winget install OpenJS.NodeJS.LTS` (Node 26). For Visual Studio 2026 name the web workload, because [winget leaves it out](https://learn.microsoft.com/en-us/visualstudio/install/use-command-line-parameters-to-install-visual-studio): `winget install Microsoft.VisualStudio.Community --override "--passive --add Microsoft.VisualStudio.Workload.NetWeb --includeRecommended"`. VS Code works too.
- [x] **You:** make the GitHub repository public. Look through its history first, because that becomes public too.
- [x] **You:** set up the accounts before any code is written.
  - Azure wants a credit card, or a debit card that is not prepaid. Create a free Azure SQL database in East Asia and see that the free offer is applied. (Southeast Asia accepted no new SQL servers on 17 December 2026.) If Azure refuses to create it, [register the SQL service for the subscription or take another region](https://learn.microsoft.com/en-us/azure/azure-sql/capacity-errors-troubleshoot). Only if that fails too, switch to plan B now.
  - Create a standard Container Apps environment. Express does not accept personal Microsoft accounts ([section 2.9](#29-hosting-and-delivery)).
  - Set both alerts from [section 2.9](#29-hosting-and-delivery) and a calendar reminder to switch to pay-as-you-go before day 30.
  - Create a Cloudflare account, and in it an API token from the template *Edit Cloudflare Workers*. Save the token and the account ID [as GitHub secrets](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/): `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
- [x] **You**, with commands from Claude: let GitHub and the API into Azure without passwords.
  - Make yourself the Microsoft Entra admin of the SQL server and allow only Entra sign-in. Switch on "Allow Azure services", because the API has no fixed address. Services of other Azure customers can then reach the login too, so the login is what protects the database.
  - Create two user-assigned managed identities, one for deploys and one for the API. The first becomes Contributor of the resource group and trusts your repository through a federated credential. For repositories created after 15 July 2026 its subject [contains two numbers](https://docs.github.com/en/actions/reference/security/oidc): `repo:OWNER@OWNER-ID/REPO@REPO-ID:ref:refs/heads/main`. The command `gh api repos/OWNER/REPO --jq ".owner.id, .id"` prints them in that order.
  - In the database, run `CREATE USER [name] FROM EXTERNAL PROVIDER` for both. The API gets `db_datareader` and `db_datawriter`, the deploy identity also `db_ddladmin`.
- [x] Set up the repository: `CLAUDE.md` with the rules above, `global.json`, `.nvmrc`, `.editorconfig`, an ADR template, and a licence for the code that points to `assets/SOURCES.md` for the models.
- [x] Create `web/` with `ng new longhall --directory web`, without server-side rendering. The name decides the build folder, `dist/longhall/browser`, which the deploy looks for. Add ESLint with a rule that bans `@angular/*` inside `src/showroom/` and `three` outside it. Forward `/api` to the local API during development. The page shows the project name and a status line: API, database, and the commit that is live. Without the commit nobody can prove which version a deploy or a roll back left online.
- [x] Create `api/` with `/health/live`, `/api/v1/status`, OpenAPI, `ShowroomDb` with the `Bays` table, the first migration and the `--migrate` switch. The switch needs its own five-minute retry loop: EF Core can retry while the database wakes up, but not while a new firewall rule is still unknown (error 40615).
- [x] Write the Worker and the cache rule in `web/public/_headers`, both described in [section 2.9](#29-hosting-and-delivery). When the Worker forwards `/api/*`, it adds two headers of its own: a secret, and the visitor's address, copied from `CF-Connecting-IP`.
- [x] Let the API check that secret ([section 2.7](#27-api)). Store it once, as a GitHub secret, and let the deploy hand it to both sides. If it is missing in production, the API refuses every call. Do not let the API stop at the start instead: the build starts it for a moment to write the OpenAPI file, and would fail. On your machine and in CI nothing is checked.
- [x] Write `ci.yml`: web, API with a SQL Server container, one browser test. Use `ubuntu-24.04` for the container job.
- [x] Write `deploy.yml` in the order given in [section 2.9](#29-hosting-and-delivery).
- [x] **You:** after the first run, look at the settings of the container image on GitHub. If it is private, make it public and run the deploy again, because Azure cannot fetch a private image.
- [x] Roll back once on purpose and write the steps into `docs/runbook.md`.

**Accepted when**

- [x] A push to `main` is live within 10 minutes with no manual step. *Measured: 4 minutes and 18 seconds.*
- [x] The page shows the status of API and database. After 35 quiet minutes it shows "waking up", then "ok" within about a minute and a half. (Falling asleep: the API stays up for 5 minutes, then the database needs 15 quiet ones and up to 10 more. Waking up: first the API, in about 20 seconds, then the database, in up to a minute.) *Measured: 79 seconds.*
- [x] `/models/missing.glb` answers 404, with `curl` and in the address bar. `/cars/anything` opens the app. *Checked online, and the browser tests check it on every push.*
- [x] Calling `/api/v1/status` at the API's own Azure address answers 403. *Checked online.*
- [x] Going back to the previous version took less than 5 minutes. *Measured: 1 minute and 53 seconds.*
- [x] Azure shows a cost of $0. *Checked on 18 December 2026: Azure lists the use of the first day, 17 December, at 0.00 USD, and the budget shows 0 of 1 USD spent. The API is not in that list. It has used about 2,400 of the 180,000 vCPU-seconds that are free each month.*

**Tests:** status endpoint with and without a database; a call without the secret is refused; Worker routing (API call, missing file, deep link); the page loads and shows the status.

**Deployed:** a page with the project name and a live status line that names the commit.

### Milestone 2: The catalogue

**Goal:** cars, options, prices, specifications and views live in SQL Server and come from a documented API.

**Tasks**

- [x] Add the entities and mappings from [section 2.8](#28-database), all but `Builds` and `BuildOptions`, which follow in milestone 8. Compare the generated migration with [Appendix A](#appendix-a-tested-database-schema).
- [x] **You:** run the checks of [section 3.2](#32-check-a-model-before-you-download-it) on all five models, download them now and add them to `SOURCES.md`, because models disappear from the web. Find out which R8 the Audi is (year, version, power) and correct its row. Replace a car that fails.
- [x] Write the seed files: all bays, groups, options, effects and credits, and the five cars with their figures, views and option prices. The other four cars start with the Porsche's prices. On the BMW, `rims-turbo` takes the place of `rims-mesh` at the same price. Set `IsHeadline` on the four figures of the info card: power, 0 to 100 km/h, top speed and weight. Publish all five for now, because the page is only a list.
- [x] **You:** check every figure against its source.
- [x] Write the seed loader described in [section 2.8](#28-database).
- [x] Build the three read endpoints with output caching and an ETag.
- [x] Write `PriceCalculator` and `shared/price-cases.json`. First case: Porsche with `paint-lagoon-blue`, `finish-metallic`, `rims-mesh` and `caliper-red` costs 151,700.
- [x] Write the OpenAPI file during the build, generate the TypeScript client, and fail CI when they differ.
- [x] Publish an API reference page with Scalar at `/api/docs`.
- [x] Write `web/tools/make-catalogue.mjs`. It asks a running API for the first three endpoints and saves the answers as `web/public/catalogue/catalogue.json`. CI runs it before the web build. Run it on your machine after every change to the seed files, because this file stays out of git: add its folder to `.gitignore`.
- [x] Build `CatalogueRepository` and `CatalogueStore`, and a plain page: the list of cars from the file, and the options and figures of one car from the API. The list asks the API nothing. The page of one car is `/cars/:slug/configure`, so that only configuring wakes the database. It says when API and database are waking up.

**Accepted when**

- [x] A paint added to the seed file shows up in the API without a code change. *A test adds a paint only to the seed files and finds it in the API, on every push. Tried by hand too, with one built program before and after.*
- [x] With the API stopped, the page still lists the cars. *Checked online with every call of the API cut off: all five cars are listed, and the list asks the API nothing. The browser tests check both on every push.*
- [x] A warm `GET /api/v1/showroom` takes less than 100 ms on your own machine. A second request with the ETag answers 304. *Measured: a median of 0.4 ms over 200 calls, and 6.6 ms for the slowest of 400. With the ETag the answer is 304, on this machine and online.*

**Tests:** nine of the 13 bad writes in [Appendix A](#appendix-a-tested-database-schema) are refused (the four about builds follow in milestone 8), and so are the four about effects that were added there; all options in a group change the same settings, and no two groups change the same setting of the same target; an older seed set followed by the current one leaves the same rows as the current one alone; each car has exactly one default per group and all five views; every specification has a source; prices are whole dollars; all price cases; nothing in `Pricing/` uses EF Core or web types.

**Deployed:** the public API with its reference page, and a list of cars.

### Milestone 3: The hall

**Goal:** a visitor moves through the lit hall, and it already feels like the video.

Read the [Three.js manual](https://threejs.org/manual/) first: Fundamentals, Scene Graph, Materials, Textures, Cameras. About 4 hours, included above.

**Tasks**

- [x] **You:** install Blender 5.2 LTS (`winget install BlenderFoundation.Blender --version 5.2.3`) and try the skills listed in [section 3.4](#34-from-download-to-website) on a cube.
- [x] Write `export.py`, and `hall.py` from the numbers in [section 3.3](#33-names). Running `hall.py` twice must give the same hall, not two halls. Until `build-car.mjs` exists, use the exported file as `hall/v1/hall.glb`, without compression.
- [x] Build the engine shell: renderer, one drawing loop that runs only when needed, resizing, clean-up, `NullShowroom`, and `window.__showroom`, which can only be read ([section 2.10](#210-tests)).
- [x] Load the hall and find its anchors. Merge the strips into one mesh that can switch on rib by rib. Add the hanging light panels. Make the neutral environment map from both ([section 2.4](#24-the-3d-engine)). Until it exists, the hall and the car are black.
- [x] Build the floor, then bloom and tone mapping, with the settings from [section 2.4](#24-the-3d-engine). Put what differs between quality levels behind `createStageKit(level)`, with High and Low for now.
- [x] Write `rename-stand-in.mjs`. It reads the downloaded Khronos car (`CarConcept.glb`), prepares it and saves it as `assets/source/stand-in/export.glb`:
  - Give the parts this project's names. The object `WheelFrontL` becomes `Wheel_FL`, and so on. The material `Paint 1 …` becomes `Body_Paint`, `Headlight` becomes `Headlight_Glow`, `Brakelight` becomes `Taillight_Glow`, `Brake` becomes `Caliper_Paint`. Everything called `Interior…`, the engine and the axles get a name starting with `Interior_`.
  - Remove the logos. They sit in three pictures without names: the glow picture of `Rim1`, which five other materials and the number plate also use, and the colour and the bump picture of the tyre material `Tireside`, which shows them printed and raised. Delete all three, then set the glow of those six materials to black, or they light up white, and the tyre's colour to dark grey. Drop the number plate and the wipers.
- [x] Write `build-car.mjs` around the script in [section 3.5](#35-export-and-compression) and run it on that file and on the hall. The car needed no Blender work, so any problem with it is in the script. Place the result at `Bay_01` as `stand-in/v1`, and credit it on the page.
- [x] Unpublish the four cars without a model, and point the Porsche's `AssetFolder` at `stand-in/v1`. No code changes for that.
- [x] Add `ShowroomCanvas`, `SceneStore`, the half of `SceneBridge` that needs no `BuildStore`, and a loading screen that shows real progress.
- [x] Move along the hall by scrolling, dragging and arrow keys.
- [x] Add the `?perf` panel with the four values of [section 3.6](#36-performance-budget), a switch between High and Low, and buttons that jump to any of the five views (milestone 6 adds the flight and fits the view to the screen). Until milestone 10 every device starts on High; `?quality=low` starts on Low, and the browser tests use it. **You:** write the first numbers from desktop and phone, on both levels, into `docs/performance.md`.

**Accepted when**

- Next to three frames of the video, the strips and the depth look alike, the floor and the walls do not. You chose not to copy the video's hall: milestone 4 designs your own from scratch, its front included. Keep those frames out of the repository.
- Only light sources glow.
- The desktop holds 60 frames a second. Phone numbers are written down, whatever they are. The laptop was skipped, because none was at hand.
- Switching ten times between High and Low leaves `renderer.info.memory` where it started.

**Tests:** hall position to camera position and back; a missing anchor raises `problem`; loading screen with `NullShowroom`; in CI the engine reports that it arrived in the hall.

**Deployed:** the hall with a stand-in car.

### Milestone 4: A hall of your own

**Goal:** a hall of your own replaces the one after the video. It is designed from scratch and chosen from generated designs, and its floor no longer mirrors the lights.

Milestone 3 built a hall after the video, and its tag `m3` keeps it. This milestone copies nothing from the video's hall: not its room, floor, walls or front. What the engine needs stays: a place for each car, a way in, and a walk past the cars.

**Tasks**

- [x] **You:** write the brief with Claude: how the hall and its front should feel, which materials and lights, and three or four directions to try. Decide too whether the light walls, the blades and the dial of the later milestones stay. Photos of real showrooms help; keep them out of the repository.
- [x] Teach `hall.py` to build a hall from a design: a set of numbers and shapes, the front included. Build one hall for each direction into a folder that git ignores. Each uses the names of [section 3.3](#33-names) for the parts it has, and the engine learns any new kind of part first.
- [x] Show any of them with the stand-in car at `/hall?design=<name>` on your machine, from inside and from in front, with two floors: `&floor=matte` mirrors nothing, `&floor=cars` mirrors only the cars. Put pictures of all of them, from the same places, side by side on one page.
- [x] **You:** walk through the halls on High and Low, look at each from in front, and pick one hall and one floor. Or say what to change, and get one more round.
- [x] Build the chosen design as `hall/v2`; `hall/v1` stays for one more release. Then remove `?design`, `&floor` and the halls that were not chosen.
- [x] Build the chosen floor. A matte floor gets a soft shadow under each car, or the car seems to float. A glossy floor leaves the room and the lamps out of its mirror image.
- [x] Make the environment map ([section 2.4](#24-the-3d-engine)) and the painted glow of Low from the lights of the new hall.
- [x] Write ADR 12 on the hall and its floor. If the mirror goes, ADR 12 replaces ADR 9. Rewrite the tasks of milestones 5 to 9 that assume the video's hall, above all the front and the opening in milestone 9. If the brief drops the light walls, the blades or the dial, that includes their rows in the database and the hours of those milestones.

**Accepted when**

- The hall on the live site looks like the design you picked. Visitors see its front from milestone 9 on, when the opening starts outside. You picked E and then let Claude rebuild it in round 3 of [the brief](docs/hall-brief.md#round-3-a-real-frame-and-real-light); the live site shows that hall since `4c2edcc`.
- No light shows in the floor, and the cars still mirror the lights.
- Only light sources glow.
- The desktop holds 60 frames a second. Desktop and phone numbers are written down next to those of milestone 3. The desktop's window ran at 179 Hz, with no frame longer than 5.7 ms, and no 60 Hz screen was measured. The iPhone drew 30 frames a second, as in milestone 3.
- Switching ten times between High and Low leaves `renderer.info.memory` where it started.

**Tests:** the new hall file has every name the engine looks for; the floor shows no part of the room; the browser tests of milestone 3 pass in the new hall.

**Deployed:** your own hall with the stand-in car.

### Milestone 5: The first real car in its bay

**Goal:** the Porsche stands in front of its light wall, credited and within budget.

**Tasks**

- [x] **You:** prepare the Porsche in Blender with Claude's scripts ([section 3.4](#34-from-download-to-website)) and complete its entry in `SOURCES.md`.
- [x] Write `check-models.mjs` and `budgets.json`. Then point the Porsche's `AssetFolder` at its own folder.
- [x] Write the car loader and `PartIndex`, which finds materials and objects by name. Show `far` first and swap in `hero` as soon as it is ready.
- [x] Replace `Body_Paint` at load with the app's own paint material (`MeshPhysicalMaterial` with clearcoat). Write the colour handler now, with the four paints as buttons in the `?perf` panel.
- [x] Add the light wall to the car's light picture, which milestone 4 made from the hall and the bay's two spotlights, and rebuild it when the wall colour changes.
- [x] Build the light wall. Load the font before drawing the name, or the first wall shows a substitute. Declare the wide version of the font as a family of its own (`@font-face` with `font-stretch: 125%`) and draw with that name, because Safari has [not released](https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/fontStretch) the canvas setting for wide text.
- [x] Let the light walls fade up and down, and light them up in the hall. Nothing fades them down before milestone 6, so add a button for both to the `?perf` panel.
- [x] Bake the light that the five light walls throw on the floor, the brick and the boards into a layer of its own, as `hall/v3`, and let each wall colour and fade its part of that layer. The lamps for it, `Wall_Light`, are already in the Blender file. The steel is not baked, so the columns show a wall's colour as a reflection ([the brief, round 3](docs/hall-brief.md#round-3-a-real-frame-and-real-light)).
- [x] Near the detailed car, work out the light of its two spotlights and its hanging lamp on the floor in the browser, so that the car casts their shadows there. All other light stays baked.
- [x] Let steel, shades and glass mirror the hall from `Probe_Hall` and the street from `Probe_Outside`, each fitted to its box, and let glass mirror more where it is seen at a glancing angle, as real glass does.
- [x] Add the accent light on the floor and the Credits page. The contact shadow came with milestone 4, and the footer text from [section 1.5](#15-using-real-cars) is on the page since milestone 2.

**Accepted when**

- The car passes `check-models.mjs` and looks right from all five views (jump to them from the `?perf` panel).
- Any wall text of up to 16 characters fits its wall, in Chrome, Firefox and Safari (**You:** on your iPhone 14). Sixteen W's, the widest name, take 79.3% of the wall's width in Edge and 79.9% in Firefox, as the engine measures them. In Safari on the iPhone 14 they take 80.3% in a picture of the side view, where a picture from Chromium, measured the same way, gives 79.2%: they keep the font's wide shape and leave a tenth of the wall red on each side.
- Switching from red to white clearly changes the light on the car. White paint looks white from all five views and does not glow.
- The light wall's colour shows on the floor, the brick and the boards around it, and fades with the wall. Near the car, the floor shows the shadows that its two spotlights cast.
- The Credits page shows author, source, licence and changes.
- With `hero.glb` blocked, the `far` car stays and a *Try again* button appears.

**Tests:** `check-models.mjs` in CI; `PartIndex`; text fitting; the blocked download; `hall/v3` holds the layer of each light wall, and `bake.py` checks its light as it checks the lamps'.

**Deployed:** the hall with the Porsche, and the Credits page.

### Milestone 6: Camera and navigation

**Goal:** fly to a car, see it from five sides, go on to the next, go back. The address always matches.

**Tasks**

- [x] Build the camera states of [section 2.4](#24-the-3d-engine) and refuse moves that are not in the table.
- [x] Turn a view from the database into a camera position. Widen the lens until all eight corners of the car's box fit the free area.
- [x] Build both kinds of path: around a car, and along the hall. Every move starts fast and lands softly: about 0.8 s from view to view and 1 to 1.2 s from car to car, with no cut and no frame drawn twice on the desktop.
- [x] Light up and fade down the light walls by the rule in [section 2.4](#24-the-3d-engine).
- [x] Give each car the light picture of its own bay, as milestone 4 did for the stand-in car. Moved here from milestone 9 on 21 December 2026: with two cars in the hall, a car mirrored the bay and the light wall of the car that came last.
- [x] Let each car cast the shadows of its own bay's lamps on the floor. Added on 21 December 2026: with two cars in the hall, only the car whose model came last cast them, and the other stood on a bright floor.
- [x] Let the visitor turn the car by dragging and zoom, within the limits of [section 2.4](#24-the-3d-engine).
- [x] Add the routes and connect them through `SceneBridge`. Until milestone 7, `/cars/:slug/configure` shows only the view buttons. Until milestone 9, `/` leads to `/hall`.
- [x] Build the info card with the rolling counter, the dial, previous and next (inactive at the ends of the hall), back to the hall, and the view buttons. A click on a car in the hall, or on its name on the dial, goes there.
- [x] Add keys. At a car and in the configurator: arrows for the neighbouring car, unless a control in the panel has the focus, and Escape to go back. In the configurator also 1 to 5 for the views. In the hall the arrows keep moving the camera.
- [x] Respect "reduce motion": cut with a short fade.
- [x] Compare the views from `Cam_Hall_Start` and `Cam_Hall_End` with Blender's renders too, with `e2e/compare-views.mjs`, now that the camera can stand there. Milestone 4 compared the doorway and the street.
- [x] Take the BMW through the pipeline and time it. That is the real cost per car. Since 21 December 2026 Claude runs the stages in Blender, at your request, and you look at the pictures of the result.

**Accepted when**

- *Next*, *Previous*, *Next* clicked quickly end at the right car in one smooth move.
- A move between two views takes about 0.8 s and one between two cars 1 to 1.2 s. Each starts fast and lands softly, and the desktop draws no frame twice during it. Milestone 9 does the same for a detailed model that comes during the move.
- One press on the browser's Back button returns to the previous place, also after trying all five views.
- In the hall both light walls are lit. At a car only its own is.
- The camera never enters a car, a column, a wall or the ceiling, also while you drag. On an upright phone, all five views show the whole car.
- The walk's two views match Blender's renders as closely as the doorway did in milestone 4.
- With "reduce motion" on, nothing flies.

**Tests:** allowed and refused state changes; no jump when a move is interrupted; no frame of a move repeats the one before it; 200 points on every path stay clear of the cars, the columns, the walls and the ceiling; browser tests for quick clicks, Back and keys.

**Deployed:** two cars with full navigation.

### Milestone 7: The configurator

**Goal:** every option works, the price follows, and the address can be shared. **The site is now worth showing.**

**Tasks**

- [x] Build `BuildStore`: one choice per group, price, effects, reset. Connect it in `SceneBridge`.
- [x] Write the other five effect handlers.
- [x] Make the paint glide, with the light wall, its light on the room and the light on the car following.
- [x] **You:** put the rims of the Porsche and the BMW into files of their own ([section 3.4](#34-from-download-to-website)).
- [x] Load these files with the `model-swap` handler and show them on all four wheels.
- [x] Connect calipers, headlights, tail lights, accent light and the three wall modes.
- [x] Build the panel: swatches with the paint's name, segmented controls, toggles, specifications, and a summary with the base price, every chosen option with its price, and the total. Shift the picture so the car stays centred beside the panel.
- [x] Write every choice into the address, next to the view, and read them back.
- [x] Ask the API for the car when the configurator opens. If it does not answer, keep working from the file.
- [x] **You:** spend one session with Claude on looks alone: spacing, type, hover, focus.
- [x] **You:** buy a domain, add it to your Cloudflare account and connect it to the Worker, so that the links you send from now on stay valid.

**Accepted when**

- The car starts to change within 100 ms of a click. A rim seen for the first time may take a second.
- The price equals the API's price in every shared case.
- A copied address opens the same car, options and view in a private window.
- An address with an unknown option opens with that group's default and says so.
- A paint added to the seed file works in the panel without a code change.
- Going to the next car and back keeps the choices.
- Everything works by keyboard, and a screen reader announces the new price.

**Tests:** each handler; every option survives the trip into the address and back; price cases; every effect target exists in every published car; browser tests for a paint change, keyboard-only use and accessibility.

**Deployed:** two cars, fully configurable, with long links.

### Milestone 8: Save and share

**Goal:** *Save* gives a short link that reopens the same build. The server never trusts a price from the browser.

**Tasks**

- [x] Add `Builds` and `BuildOptions`, `BuildRules` and the `PUT` endpoint ([section 2.7](#27-api)).
- [x] Generate share codes, and add `GET /api/v1/builds/by-code/{shareCode}` and the `/b/:code` route.
- [x] Handle the sleeping database: the API answers 503, but only after about 16 seconds ([section 2.7](#27-api)). So the panel says "Waking the database, this can take two minutes" as soon as an answer takes longer than 2 seconds. It tries again every 10 seconds with the same id and the same build. Offer the long link meanwhile. A short link opened at such a moment shows the hall first, and the build when it arrives. If the free allowance is used up (SQL error 42119), retrying is pointless before the first of the month, so say that instead.
- [x] Show a saved build with the price of that day. If its car has been taken down, say so.
- [x] Limit saves to ten a minute per visitor, using the address the Worker passes on. Keep that address in memory only, never in the logs or the database.
- [x] Add the link preview to `index.html`: title, text and a 1200 × 630 picture. Preview services do not run JavaScript, so it must be in the page itself. *Since 25 December 2026 the Worker writes a preview of its own for the link of a car, and for a few other pages ([ADR 23](docs/adr/0023-the-worker-writes-the-link-preview-of-each-address.md)).*

**Accepted when**

- Pressing *Save* twice, or a retry after a timeout, stores one build.
- Saving and opening a short link both work from a sleeping database within three minutes, for as long as the page keeps asking, and without an error on screen. *Measured: 73 to 124 seconds. The line said 90 until then, but Azure alone can need 117 ([numbers](docs/performance.md#waking-up)).*
- A later price change leaves saved builds as they were.
- The eleventh save within a minute gets a clear message.

**Tests:** the remaining four bad writes; same id twice; same id with other content; two requests at once; wrong option, car or view; the limit; a build changed while a retry is waiting. In the browser: save and reopen, and the site with `/api/*` blocked.

**Deployed:** the complete journey with two cars.

### Milestone 9: All five cars and the opening

**Goal:** the full hall, and its entrance as designed in milestone 4.

**Tasks**

- [x] Prepare and publish the Mazda, the Audi and the Lancia, one at a time, as the BMW in milestone 6: Claude runs the stages in Blender, and **you** look at each car's pictures before it is published. Tune their views, and give neighbouring bays different default paints.
- [x] Add the sign over the gate at `Sign_Front`, the headline and the *Open the hall* button. The front and the street came with milestone 4.
- [x] Swing the four leaves of the glass gate, `Door_01` to `Door_04`, open on their hinges. A click on the gate or on the button starts the opening.
- [x] Fit the front to the screen, as milestone 6 fits a car: on an upright phone the lens widens until the whole gate and both tall windows show. In milestone 4's pictures from the iPhone, the view from the street cuts off the sides of the front.
- [x] Put the opening on one timeline of about 7 seconds, as [the brief](docs/hall-brief.md#the-first-picture-and-the-opening) describes: the gate opens, the camera glides in, the dial appears, and last the five light walls light up one after another, each in the colour of its car's paint. The lamps are on from the start, and the exposure follows the camera, as it does since milestone 4. The glide gathers speed for 0.8 s and then brakes evenly until it lands: on this way of 24 m, a move like those of milestone 6 would start with a jerk and creep for its last second and a half. *Skip* is there from the first moment. Returning visitors start in the hall.
- [x] Plan the downloads: all `far` cars first, `hero` for the car you head to or come near, neighbours when idle. Cancel what is no longer needed.
- [x] Spread the work that a model brings over several frames: reading its file and sending its pictures and shaders to the graphics card while the camera moves, and working out its shadows and its light after the camera lands, one bay at a time. Moved here from milestone 6 on 21 December 2026: when the detailed models came during the first flight, the desktop showed 7 pictures twice on High while the camera flew, and the frame after landing took 61 ms on High and 45 ms on Low, which held the fading light walls and the counter.
- [x] Free the memory of cars you left two stops ago.
- [x] Make the dial fit five names. Side by side they need 476 px at the smallest letters, and the dial of an iPhone 14 is 358 px wide. So below 64rem show only the name of the nearest car: at 48rem, 768 px, five names would touch.

**Accepted when**

- Five cars are published, each within budget and fully credited.
- *Skip* works at any moment. Switching to another browser tab during the opening and back breaks nothing.
- The first view is still ≤ 4.5 MB, and the desktop shows no frame longer than 50 ms during the opening, and no frame twice. *Measured: 2.68 MB. In ten first openings on High and two on Low the longest frame took 11.2 ms, and ten of the twelve showed no frame twice. The other two showed the still street twice, at the click, before anything moved ([numbers](docs/performance.md#the-opening)).*
- A detailed model that comes during a move shows no picture twice on the desktop while the camera flies, and makes no frame longer than 16.7 ms after it lands. *Measured: while a model came, no picture was shown twice, on High in four fresh browsers and on Low in one, on flights to all five cars. In two of the five the first frame of the first flight came late, by 5.6 ms, when the page of the car appears. After landing the longest frame took 5.9 ms ([numbers](docs/performance.md#after-landing)).*
- Visiting all cars twice uses no more memory the second time. *Measured: exactly the same number of shapes and pictures at every stop ([numbers](docs/performance.md#memory)).*

**Tests:** timeline at its start, after a skip and at its end; cancelled downloads; a browser tour of all five cars.

**Deployed:** the full showroom.

### Milestone 10: Speed, phones, accessibility

**Goal:** good on a mid-range laptop and a mid-range phone, and usable without a mouse.

**Tasks**

- [x] Build `/?bench`. **You:** run it on all three devices before anything is changed. The phone and the desktop did. You left the laptop out.
- [x] Add the Medium level, the starting choice, the step-down rule and the menu.
- [x] Before a phone starts on Low by itself, keep the black stone guards in front of the Porsche's rear wheels black in `lite.glb`, in a new version of its files: lite may move a surface by about 8 mm, more than a guard lies above the paint, so the red shows through in spots.
- [x] Compare WebP and KTX2 on the phone: memory, and stutter when a car loads. Keep the better one. WebP stays, and [ADR 20](docs/adr/0020-three-quality-levels-chosen-by-the-frames.md) says why.
- [x] Build the phone layout: the panel becomes a sheet from below, dragging turns the car, and the page does not scroll along. The footer shrinks to one line with a link to the Credits page, because on an upright iPhone 14 it covers a third of the hall. Sideways, the page of an iPhone 14 is 750 px wide, so the card of a car's page still lies below the picture as on an upright phone, and covers the car. Check upright and sideways.
- [x] Survive a lost graphics context, which phones do under memory pressure: restore at a lower level, or explain and offer a reload.
- [x] Without WebGL 2, show one still picture per car with the full panel, prices and specifications. Take the pictures in the app itself (three-quarter view, default paint), and say on the page that they do not follow the choices.
- [x] Give the canvas a text description that follows the visitor. **You:** check with a screen reader (NVDA is free), at 200% zoom and with reduced motion.
- [x] Finish the look where milestone 7 left it: larger titles on the Credits page and on the page for an unknown address, with a button to the hall there; every control visible in the high contrast mode of Windows; a way to switch the number keys 1 to 5 off (WCAG 2.1.4); no scrolling sideways in the panel of a tablet with a reader's text spacing (WCAG 1.4.12); the inactive neighbour on the page of a car within reach of the keyboard, as in the configurator; and *Try again* within reach on an upright phone, where it lies behind the card when the hall does not load.
- [x] Load the engine only when needed. Add security headers. The content security policy must allow `'wasm-unsafe-eval'` for the Meshopt decoder and `blob:` for images and connections, or no model loads. Since milestone 9 it must also allow `blob:` for workers (`worker-src`), because the decoder runs in a thread of its own: where a browser refuses that thread, the models never come and nothing says why.

**Accepted when**

- The goals of [section 3.6](#36-performance-budget) are met, or `docs/performance.md` says which one is not and why.
- The headline shows within 2.5 seconds on the phone over 4G.
- Lighthouse gives accessibility and best practices at least 95.
- A full configuration and save works on the phone with one hand, and in Safari on your iPhone 14.

**Tests:** step-down rule; each level starts; a simulated lost context; accessibility check on every route; page weight in CI.

**Deployed:** the same site, now good on phones.

### Milestone 11: Launch

**Goal:** someone who has never heard of the project understands it in a minute.

**Tasks**

- [x] Write the README and the case study ([section 7](#7-showing-it)). **You:** record the video. A program took it instead, picture by picture from the live site, as it takes the moving picture of the README, so that nothing in it jerks.
- [x] Write the About page: what it is, what inspired it (with a link to Bayline), how it was built, and the not-affiliated text.
- [x] **You:** test the link preview in LinkedIn and in a chat app.
- [x] **You:** check every credit, licence, badge and figure once more.
- [x] **You:** watch three people use the site without helping them. Fix what stops them. Nobody got stuck, so there was nothing to fix.
- [x] Clone the repository into an empty folder and follow your own README.
- [x] Tag `v1.0.0`.

**Accepted when**

- Three people each configured and saved a car without help. *They did, as you reported on 24 December 2026. The links to their cars were not kept.*
- The README shows a moving picture and the live link without scrolling, and a fresh clone runs in under 15 minutes. *Measured: 87 seconds, with nothing downloaded before.*
- All links on the Credits page and in the README work. *The weekly check asks each of them.*

**Tests:** link check in CI, for the links inside the repository; a weekly check of the links to other sites; a weekly test of the live site that opens the hall and a car but not the configurator, so the database can sleep. GitHub stops scheduled runs after 60 days without activity in the repository.

**Deployed:** version 1.0 on its own domain.

### After launch

In this order, the most value for the least work first:

1. **Admin page** with sign-in (ASP.NET Core Identity): cars, options and prices are already data. The catalogue file must then be rebuilt after each change.
2. **PNG export** of the current view, drawn once at a fixed size.
3. **Accounts**, for a visitor's cars and short links on every device: a nullable owner on `Builds`. On the same device the browser keeps them already.
4. **Compare two builds:** specifications and prices first, two cars in one hall later.
5. **Doors, bonnet, interior camera:** name the parts `Part_…` and add views as rows.
6. **Day and night, AR:** AR needs its own export of the configured car.
7. **Cars driving in** during the opening, as in the video.
8. **A copy of each saved build at Cloudflare**, so that a short link opens at once while the database sleeps. It needs a rule for a car that has been taken down.

---

## 6. Risks

| Risk | How likely | Reduce it by | Act when |
|---|---|---|---|
| Bloom and reflections are too slow on phones | High | Phone numbers from milestone 3 on; Low level without bloom; the detailed car never in the reflection | The phone is below 30 frames a second in milestone 3: start phones on Low |
| A model was not the uploader's to give away | Medium | Checklist in section 3.2, dated screenshots, substitutes | Any doubt: take it down first, ask later |
| A car maker or an artist objects | Low | No logos, "not affiliated", no sales, full credits | A message arrives: take the car down the same day, as described below |
| Paint or wheels cannot be separated in a model | Medium | 2-hour limit, two substitutes | The limit is reached |
| Blender takes longer than planned | High | Stand-in car in milestone 3, one car at a time, three cars are enough | The second car takes more than 6 hours: stop at three cars |
| The project grows | High | The scope table in 1.2, the cut list in section 5, "not in a later milestone" in every session prompt | An idea is not in this plan: write it under "After launch" |
| The database sleeps when somebody visits | Certain | The hall opens from a file, opening the configurator wakes the database early, long links work without it | Saving takes longer than three minutes |
| The free allowance runs out or changes | Medium | Only configuring, saving and short links wake the database; alert on the free amount; plan B | The free amount left drops below 10,000 vCore-seconds |
| A phone runs out of graphics memory | Medium | `lite` cars, freeing cars you left, KTX2 | The context is lost in normal use |
| An upgrade changes the look | Medium | Exact version of `three`, before and after pictures | The pictures differ |

**Taking a car down.** Switching off `IsPublished` hides the car, but its files can still be downloaded. So also delete its folder under `web/public/models/` and any rim taken from it, give options that used that rim another one, deploy, and remove the files from the git history. Saved builds of that car then say that it is gone.

---

## 7. Showing it

### 7.1 README outline

1. Name, one sentence, live link, moving picture of the paint change.
2. What to try in 60 seconds: open the hall, stop at a car, change the paint, save, open the link.
3. What it shows: real-time 3D, Angular signals, .NET API, SQL Server constraints, tests, deployment. One line each, with a link to the code.
4. Diagram from section 2.1, and "From a database row to a change on the car" with one real row.
5. Measured numbers: file sizes and frame rates per device.
6. Run it yourself, in five commands.
7. Decisions: links to the ADRs.
8. Credits, licences, inspiration, the not-affiliated text.
9. How it was made, in one honest sentence, for example: "Built with Claude Code: I made the decisions, reviewed the code, prepared the models and tested on real devices."

### 7.2 Video and moving picture

A 75-second screen recording, without sound or with quiet music you are allowed to use:

| Seconds | Shot |
|---|---|
| 0–5 | The hall from outside, at night, with the name |
| 5–13 | The opening |
| 13–22 | Travelling the hall, the dial moving |
| 22–32 | To a car and on to the next: its wall opens, the power counts up |
| 32–47 | Paint with the wall following, rims, headlights, the price |
| 47–55 | Save, then open the link on a phone |
| 55–70 | Split screen: one row in SQL Server, the car that changes because of it, then the API page |
| 70–75 | Address and repository |

The film of 24 December 2026 follows this table: 74 s, without sound. Its phone shows the real page in a phone's layout, drawn on a computer. The film is not in git, because it has 39 MB.

The README has the paint change as a GIF of 7.2 seconds, which `e2e/paint-picture.mjs` takes. It stays a GIF, although other formats are smaller, because GitHub gives a reader a button to stop a GIF, and nothing else that moves. On GitHub the README begins below the list of files, so links to it end in `#readme`. [GitHub's limit is 10 MB](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/attaching-files) for pictures, and for videos on the free plan.

### 7.3 Case study

Written in [docs/case-study.md](docs/case-study.md). This was its outline, with gaps for the measurements. One of its hard parts is no longer true: since milestone 4 the floor mirrors nothing ([ADR 12](docs/adr/0012-factory-hall-in-baked-light-on-a-matte-floor.md)). The case study tells of the light of 78 lamps in one picture instead, and of the car that arrives while the camera flies ([ADR 19](docs/adr/0019-detailed-models-for-the-nearest-cars-prepared-in-pieces.md)).

> **Longhall: a car configurator where every option is data**
>
> I wanted to know whether a business application developer could build something that feels like a car maker's showroom, and still have a back end worth reading.
>
> **The idea.** Most 3D demos hard-code their options. Here, a paint is a few rows in SQL Server that name the material to change, its new value, and the colour of the wall behind the car. The Angular panel and the 3D engine both work from those rows. Adding a paint takes no code.
>
> **The hard parts.** A glossy floor draws the scene twice, so I let the reflection use a lighter copy of each car, which cut the drawing work from ___ to ___ . The free database sleeps, so the showroom opens from a file, and opening the configurator wakes the database before anyone presses *Save*. Pressing *Save* twice must not save twice, so the browser makes the id and the server treats a repeat as the same request.
>
> **The result.** ___ frames a second on a ___ , ___ on a ___ . First view in ___ MB. ___ automated tests. $___ a month.
>
> **What I would change.** ___

**Questions the write-up should answer:** why there is no repository layer, what happens when two people save at once, how a car is added, what would come first with a paying customer, and which part Claude Code got wrong and how that was noticed.

---

## Appendix A: Tested database schema

Run on SQL Server 2022 on 16 December 2026. EF Core migrations are the source of truth once milestone 2 is done. Use this script to compare.

The rules for `OptionEffects` were corrected on 17 December 2026. A check refuses only what is false, and `NumberValue >= 0` without a number is neither true nor false. So an `intensity` without a number got in. On 25 December 2026 `OptionGroups` got `Part`, `ShownIn` and `HiddenHint`, `CameraPresets` got `AlongM`, and both got `ShortLabel`.

<details>
<summary>Show the script</summary>

```sql
SET NOCOUNT ON; SET XACT_ABORT ON; SET QUOTED_IDENTIFIER ON; SET ANSI_NULLS ON;

CREATE TABLE dbo.Bays (
  Id            int IDENTITY      NOT NULL CONSTRAINT PK_Bays PRIMARY KEY,
  AnchorName    varchar(40)       NOT NULL CONSTRAINT UQ_Bays_AnchorName UNIQUE,   -- object name in hall.glb, e.g. Bay_01
  Sequence      tinyint           NOT NULL CONSTRAINT UQ_Bays_Sequence UNIQUE      -- order of the Previous / Next buttons
);

CREATE TABLE dbo.Cars (
  Id            int IDENTITY      NOT NULL CONSTRAINT PK_Cars PRIMARY KEY,
  Slug          varchar(60)       NOT NULL CONSTRAINT UQ_Cars_Slug UNIQUE,
  Make          nvarchar(40)      NOT NULL,
  Model         nvarchar(60)      NOT NULL,
  Variant       nvarchar(60)      NULL,
  ModelYear     smallint          NOT NULL,
  WallText      nvarchar(16)      NOT NULL,                                          -- the huge word on the light wall
  Blurb         nvarchar(280)     NOT NULL,
  BasePrice     decimal(12,2)     NOT NULL CONSTRAINT CK_Cars_BasePrice CHECK (BasePrice >= 0),
  BayId         int               NULL CONSTRAINT FK_Cars_Bays REFERENCES dbo.Bays(Id),
  AssetFolder   varchar(80)       NOT NULL,                                          -- e.g. porsche-911-turbo-1975/v1
  IsPublished   bit               NOT NULL CONSTRAINT DF_Cars_IsPublished DEFAULT 0,
  RowVersion    rowversion        NOT NULL
);
CREATE UNIQUE INDEX UX_Cars_BayId ON dbo.Cars(BayId) WHERE BayId IS NOT NULL;        -- one car per bay

CREATE TABLE dbo.CarSpecs (
  CarId         int               NOT NULL CONSTRAINT FK_CarSpecs_Cars REFERENCES dbo.Cars(Id) ON DELETE CASCADE,
  SpecKey       varchar(30)       NOT NULL,
  Label         nvarchar(40)      NOT NULL,
  NumberValue   decimal(9,2)      NULL,
  TextValue     nvarchar(80)      NULL,
  Unit          nvarchar(12)      NULL,
  SortOrder     tinyint           NOT NULL,
  IsHeadline    bit               NOT NULL CONSTRAINT DF_CarSpecs_IsHeadline DEFAULT 0,
  SourceUrl     nvarchar(300)     NOT NULL,
  CONSTRAINT PK_CarSpecs PRIMARY KEY (CarId, SpecKey),
  CONSTRAINT CK_CarSpecs_OneValue CHECK ((NumberValue IS NULL AND TextValue IS NOT NULL) OR (NumberValue IS NOT NULL AND TextValue IS NULL))
);

CREATE TABLE dbo.CameraPresets (
  CarId         int               NOT NULL CONSTRAINT FK_CameraPresets_Cars REFERENCES dbo.Cars(Id) ON DELETE CASCADE,
  Code          varchar(20)       NOT NULL,                                          -- three-quarter | front | side | rear | top | detail
  Label         nvarchar(30)      NOT NULL,
  ShortLabel    nvarchar(10)      NULL,                                              -- where a screen is small, e.g. ¾
  AzimuthDeg    decimal(6,2)      NOT NULL,
  ElevationDeg  decimal(5,2)      NOT NULL,
  DistanceM     decimal(5,2)      NOT NULL,
  TargetHeightM decimal(4,2)      NOT NULL,
  FovDeg        decimal(4,1)      NOT NULL,
  AlongM        decimal(4,2)      NOT NULL CONSTRAINT DF_CameraPresets_AlongM DEFAULT 0, -- the front axle, for a view of the wheels
  SortOrder     tinyint           NOT NULL,
  CONSTRAINT PK_CameraPresets PRIMARY KEY (CarId, Code),
  CONSTRAINT CK_CameraPresets_Range CHECK (ElevationDeg BETWEEN 0 AND 89 AND DistanceM BETWEEN 1 AND 15 AND FovDeg BETWEEN 15 AND 75 AND AlongM BETWEEN 0 AND 3)
);

CREATE TABLE dbo.OptionGroups (
  Id            int IDENTITY      NOT NULL CONSTRAINT PK_OptionGroups PRIMARY KEY,
  Code          varchar(30)       NOT NULL CONSTRAINT UQ_OptionGroups_Code UNIQUE,
  Label         nvarchar(40)      NOT NULL,
  ShortLabel    nvarchar(20)      NULL,                                              -- e.g. Calipers, also for "Red calipers"
  Control       varchar(12)       NOT NULL CONSTRAINT CK_OptionGroups_Control CHECK (Control IN ('swatch','segmented','toggle')),
  Part          varchar(10)       NOT NULL CONSTRAINT CK_OptionGroups_Part CHECK (Part IN ('paint','wheels','light')),
  ShownIn       varchar(200)      NOT NULL CONSTRAINT CK_OptionGroups_ShownIn CHECK (ISJSON(ShownIn) = 1 AND ShownIn LIKE '[[]"%"]'), -- ["three-quarter","front"]
  HiddenHint    nvarchar(40)      NULL,                                              -- e.g. behind the rims
  SortOrder     tinyint           NOT NULL
);

CREATE TABLE dbo.Options (
  Id            int IDENTITY      NOT NULL CONSTRAINT PK_Options PRIMARY KEY,
  OptionGroupId int               NOT NULL CONSTRAINT FK_Options_OptionGroups REFERENCES dbo.OptionGroups(Id),
  Code          varchar(40)       NOT NULL CONSTRAINT UQ_Options_Code UNIQUE,         -- used in share links, never reused
  Label         nvarchar(60)      NOT NULL,
  SwatchHex     char(7)           NULL CONSTRAINT CK_Options_SwatchHex CHECK (SwatchHex LIKE '#[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]'),
  CONSTRAINT UQ_Options_Id_Group UNIQUE (Id, OptionGroupId)                            -- target of the composite keys below
);

CREATE TABLE dbo.OptionEffects (
  Id            int IDENTITY      NOT NULL CONSTRAINT PK_OptionEffects PRIMARY KEY,
  OptionId      int               NOT NULL CONSTRAINT FK_OptionEffects_Options REFERENCES dbo.Options(Id) ON DELETE CASCADE,
  TargetKind    varchar(10)       NOT NULL CONSTRAINT CK_OptionEffects_TargetKind CHECK (TargetKind IN ('material','node','light','wall','slot')),
  TargetName    varchar(60)       NOT NULL,                                          -- Body_Paint, Headlight_Glow, Wheel_Slots ...
  Action        varchar(12)       NOT NULL,
  Property      varchar(24)       NULL,                                              -- only for action = number: roughness, metalness ...
  ColorHex      char(7)           NULL CONSTRAINT CK_OptionEffects_ColorHex CHECK (ColorHex LIKE '#[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]'),
  NumberValue   decimal(9,4)      NULL,
  AssetPath     varchar(160)      NULL,
  SortOrder     tinyint           NOT NULL CONSTRAINT DF_OptionEffects_SortOrder DEFAULT 0,
  CONSTRAINT UQ_OptionEffects UNIQUE (OptionId, TargetKind, TargetName, Action, Property),
  CONSTRAINT CK_OptionEffects_Value CHECK (
       (Action = 'color'      AND ColorHex IS NOT NULL AND Property IS NULL AND NumberValue IS NULL AND AssetPath IS NULL)
    OR (Action = 'texture'    AND AssetPath IS NOT NULL AND Property IS NULL AND ColorHex IS NULL AND NumberValue IS NULL)
    OR (Action = 'model-swap' AND AssetPath IS NOT NULL AND Property IS NULL AND ColorHex IS NULL AND NumberValue IS NULL)
    OR (Action = 'visibility' AND NumberValue IS NOT NULL AND NumberValue IN (0,1) AND Property IS NULL AND ColorHex IS NULL AND AssetPath IS NULL)
    OR (Action = 'intensity'  AND NumberValue IS NOT NULL AND NumberValue >= 0 AND Property IS NULL AND ColorHex IS NULL AND AssetPath IS NULL)
    OR (Action = 'number'     AND NumberValue IS NOT NULL AND Property IS NOT NULL AND ColorHex IS NULL AND AssetPath IS NULL))
);

CREATE TABLE dbo.CarOptions (
  CarId         int               NOT NULL CONSTRAINT FK_CarOptions_Cars REFERENCES dbo.Cars(Id) ON DELETE CASCADE,
  OptionId      int               NOT NULL,
  OptionGroupId int               NOT NULL,
  Price         decimal(10,2)     NOT NULL CONSTRAINT CK_CarOptions_Price CHECK (Price >= 0),
  IsDefault     bit               NOT NULL CONSTRAINT DF_CarOptions_IsDefault DEFAULT 0,
  SortOrder     tinyint           NOT NULL,
  CONSTRAINT PK_CarOptions PRIMARY KEY (CarId, OptionId),
  CONSTRAINT UQ_CarOptions_Group UNIQUE (CarId, OptionId, OptionGroupId),
  CONSTRAINT FK_CarOptions_Options FOREIGN KEY (OptionId, OptionGroupId) REFERENCES dbo.Options(Id, OptionGroupId)
);
CREATE UNIQUE INDEX UX_CarOptions_OneDefault ON dbo.CarOptions(CarId, OptionGroupId) WHERE IsDefault = 1;

CREATE TABLE dbo.AssetCredits (
  Id            int IDENTITY      NOT NULL CONSTRAINT PK_AssetCredits PRIMARY KEY,
  CarId         int               NULL CONSTRAINT FK_AssetCredits_Cars REFERENCES dbo.Cars(Id),
  Title         nvarchar(120)     NOT NULL,
  AuthorName    nvarchar(80)      NOT NULL,
  SourceUrl     nvarchar(300)     NOT NULL,
  LicenceCode   varchar(20)       NOT NULL CONSTRAINT CK_AssetCredits_Licence CHECK (LicenceCode IN ('CC-BY-4.0','CC0-1.0','OFL-1.1','MIT')),
  LicenceUrl    nvarchar(300)     NOT NULL,
  ChangesMade   nvarchar(300)     NOT NULL,
  RetrievedOn   date              NOT NULL
);

CREATE TABLE dbo.Builds (
  Id            uniqueidentifier  NOT NULL CONSTRAINT PK_Builds PRIMARY KEY NONCLUSTERED,   -- made by the browser, so a retry cannot save twice
  ShareCode     char(8) COLLATE Latin1_General_100_BIN2 NOT NULL CONSTRAINT UQ_Builds_ShareCode UNIQUE,
  CarId         int               NOT NULL CONSTRAINT FK_Builds_Cars REFERENCES dbo.Cars(Id),
  CameraCode    varchar(20)       NOT NULL,
  TotalPrice    decimal(12,2)     NOT NULL,
  CreatedAtUtc  datetime2(0)      NOT NULL CONSTRAINT DF_Builds_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
  CONSTRAINT UQ_Builds_Id_Car UNIQUE (Id, CarId),
  CONSTRAINT FK_Builds_CameraPresets FOREIGN KEY (CarId, CameraCode) REFERENCES dbo.CameraPresets(CarId, Code)
);
CREATE CLUSTERED INDEX CX_Builds_CreatedAtUtc ON dbo.Builds(CreatedAtUtc);

CREATE TABLE dbo.BuildOptions (
  BuildId       uniqueidentifier  NOT NULL,
  OptionGroupId int               NOT NULL,
  OptionId      int               NOT NULL,
  CarId         int               NOT NULL,
  PriceAtSave   decimal(10,2)     NOT NULL,
  CONSTRAINT PK_BuildOptions PRIMARY KEY (BuildId, OptionGroupId),                          -- one choice per group
  CONSTRAINT FK_BuildOptions_Builds FOREIGN KEY (BuildId, CarId) REFERENCES dbo.Builds(Id, CarId) ON DELETE CASCADE,
  CONSTRAINT FK_BuildOptions_CarOptions FOREIGN KEY (CarId, OptionId, OptionGroupId) REFERENCES dbo.CarOptions(CarId, OptionId, OptionGroupId)
);
```

</details>

The 13 writes it refused, which become integration tests: two cars in one bay; two default paints for one car; an option filed under the wrong group; an option the car does not offer; two paints in one build; a build row for another car; a view the car does not have; a colour effect without a colour; a number effect without a property; an unknown action; a specification with both a number and a text; a malformed colour; a non-commercial licence.

Four more, added with the correction: an `intensity` without a number; a `visibility` without a number; an effect with a malformed colour; a colour effect with a property.

## Appendix B: Shader code that worked

These two pieces took the most trial and error in the test page. Since milestone 4 the floor mirrors nothing and the hall has no blades ([ADR 12](docs/adr/0012-factory-hall-in-baked-light-on-a-matte-floor.md)), so both are kept only for the record. The tag `m3` has the floor that used the first one.

**Floor: blur without patterns.** Sample each of the two nearest blur levels on its own pixel grid, then mix. One sample between the levels gave a ladder pattern, twelve scattered samples gave a woven one, and random blur gave swirls. `tDiffuse` is the mirrored picture. Leave out the tone mapping and colour space lines that Three.js shaders usually end with, because the last pass does that work.

```glsl
vec4 cubic(float v) { vec4 n = vec4(1., 2., 3., 4.) - v; vec4 s = n * n * n; float x = s.x, y = s.y - 4. * s.x, z = s.z - 4. * s.y + 6. * s.x; return vec4(x, y, z, 6. - x - y - z) / 6.; }

vec3 oneLevel(vec2 uv, float lod) {
  vec2 size = vec2(textureSize(tDiffuse, int(lod)));
  uv = uv * size - .5; vec2 f = fract(uv); uv -= f;
  vec4 xc = cubic(f.x), yc = cubic(f.y), c = uv.xxyy + vec2(-.5, 1.5).xyxy;
  vec4 s = vec4(xc.xz + xc.yw, yc.xz + yc.yw), o = (c + vec4(xc.yw, yc.yw) / s) / size.xxyy;
  vec3 a = textureLod(tDiffuse, o.xz, lod).rgb, b = textureLod(tDiffuse, o.yz, lod).rgb;
  vec3 d = textureLod(tDiffuse, o.xw, lod).rgb, e = textureLod(tDiffuse, o.yw, lod).rgb;
  float sx = s.x / (s.x + s.y), sy = s.z / (s.z + s.w);
  return mix(mix(e, d, sx), mix(b, a, sx), sy);
}

vec3 mirrored(vec2 uv, float metresAway) {
  float lod = clamp(2. + metresAway * .04, 0., 5.);
  return mix(oneLevel(uv, floor(lod)), oneLevel(uv, ceil(lod)), fract(lod));
}
// V = direction from the floor point to the camera
// result: floorColour + mirrored(uv, metresAway) * .62 * (.22 + .78 * pow(1. - V.y, 3.))
```

**Blade wall: turn first, fold second.** `uOpen` runs from 0 to 1. Each blade knows its slot (0 to `BLADES` − 1) and its delay (0 to 1, by distance from the click). The result goes into the vertex shader of one `InstancedMesh` per wall.

```glsl
float turn = clamp((uOpen * 1.9 - aDelay * .55) / .6, 0., 1.);              turn = 1. - pow(1. - turn, 3.);
float fold = clamp((uOpen * 1.9 - .75 - (1. - aDelay) * .2) / .8, 0., 1.);  fold = fold * fold * (3. - 2. * fold);
float angle = turn * 1.5708;
float closedAt = (aSlot + .5) / BLADES;
float foldedAt = aSlot < BLADES * .5 ? aSlot * .0035 : 1. - (BLADES - 1. - aSlot) * .0035;   // half to each side. Use .002 on the two 16 m walls
float x = (mix(closedAt, foldedAt, fold) - .5) * WALL_WIDTH;
// rotate position.xz and normal.xz by `angle`, then add x
```
