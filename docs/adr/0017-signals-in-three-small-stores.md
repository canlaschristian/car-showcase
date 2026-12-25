# 17. Signals in three small stores, no NgRx

Date: 2026-12-22. Status: accepted.

## Context

With the configurator of milestone 7, the page gets state that many parts read. For each car of a visit there is one option per group, and from that come a price, the effects that the engine shows, and the choices in the address ([ADR 15](0015-the-address-decides-where-the-visitor-is.md)). The panel, the total, the bar with the neighbouring cars and the bridge to the engine all read it, and the bridge lives in the app shell, outside the router outlet. The state that came before changes at very different rates: the cars of the catalogue file arrive once a visit, while the needle of the dial moves in every frame of a flight.

Angular 22 runs without zone.js and is built on signals ([section 2.3](../../PLAN.md#23-angular-application)). Angular code never imports Three.js, so only one class, `SceneBridge`, turns state into commands for the engine (rule 2 in `CLAUDE.md`).

## Decision

- **Three injectable classes with signals** live in `web/src/app/data/`, each with one instance for the whole visit (`providedIn: 'root'`):
  - `CatalogueStore` holds the cars of the catalogue file, and the cars that the API sent during this visit, which replace those of the file. It works out the bays, the credits and the neighbours of a car.
  - `BuildStore` holds the car in the configurator and, for every car of this visit, the chosen option of each group. It works out the choices with their defaults, the price, the effects and the choices for the address.
  - `SceneStore` holds what the page knows about the picture: where the visitor is meant to be, the progress of the files, where the camera stands, the level, problems, and how much of the picture the panels cover.
- **Changes have names.** `CatalogueStore` and `BuildStore` keep their writable signals private and change them only in methods named after what happens: `open`, `choose`, `reset` and `close` a build, `reload` the file, or `refresh` a car with the prices of today. `SceneStore` has such methods where several parts share one value, such as `cover` and `report`. Its other signals are written by the bridge from the engine's events, and by the pages and the `?perf` panel.
- **Only `BuildStore` reads another store**, because it needs the options and prices of `CatalogueStore`.
- **Two smaller classes stand beside them** since 25 December 2026. `ShortLinks` holds the short links that the visitor has asked for and what is known about each, and `OwnCars` what the browser keeps of their cars ([ADR 18](0018-two-kinds-of-share-link-and-build-ids-made-by-the-browser.md)). Both were a part of `BuildStore` until the page of a short link needed them too.
- **The view stays in the address**, and `SceneStore` holds it as part of the destination. `BuildStore` holds no view, unlike the table in section 2.3, because ADR 15 already lets the address decide where the visitor is.
- **The address keeps the choices.** A click changes `BuildStore` first, and then the page writes the store's link into the address, replacing the entry. An address from outside opens the store with its choices.
- **`SceneBridge` reads the stores in `effect`s**, one for each command, and calls the engine in `untracked`. A command therefore never makes its effect depend on something it did not mean to read.

## Alternatives

- **NgRx Store**, with actions, reducers, effects and selectors. For about 300 lines of state it adds four kinds of files and RxJS around every change. Its router store would also make the store a second place that knows the address, against ADR 15.
- **NgRx SignalStore** (`@ngrx/signals`). It is built on the same signals, but adds a library and its own way of writing (`withState`, `withComputed`, `withMethods`) for what `signal` and `computed` in a plain class already do.
- **One store for everything.** Every reader would depend on all of it, the panel too on the needle of the dial, which moves in every frame of a flight.
- **The choices in the browser's storage alone.** The address already carries them, and a link has to show the same car to somebody else. Since 25 December 2026 the storage keeps a copy for the next visit. It counts only for a car that this visit has not opened with choices in its address.

## Consequences

- **Each store is tested alone**, with `TestBed` and a catalogue from Angular's HTTP test backend, and the bridge with a fake engine: `build-store.spec.ts`, `catalogue-store.spec.ts`, `scene-store.spec.ts` and `scene-bridge.spec.ts`.
- **A value is up to date right after a change**, because signals update at once. After `choose` the price and the effects are new, and the first new picture of the car came 6 to 12 ms after the click on this computer ([Choices](../performance.md#choices)).
- **The choices of a visit survive leaving the configurator.** The stores live as long as the page, so going to the next car and back keeps them, and the link to a neighbouring car carries its choices of this visit. A reload keeps what the address holds, and the browser keeps what the visitor has chosen by hand.
- **Nothing records the history of changes**, as the developer tools of NgRx would. The address and `window.__showroom` show the state instead.
- **When to think again:** when choices must be undone and redone step by step, when state must be shared between tabs, or when the page needs many more stores. Then a library with actions and a log of changes may pay for itself.
