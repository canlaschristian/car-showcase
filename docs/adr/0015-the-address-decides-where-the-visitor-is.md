# 15. The address decides where the visitor is

Date: 2026-12-21. Status: accepted.

## Context

Since milestone 6 the camera flies: from the doorway to a car, from car to car, and around a car from view to view ([the engine](../engine.md#the-camera)). A visitor gets there in many ways: a link on the dial, Previous and Next on the card, a view button, the arrow keys, Escape, a click on a car in the picture, the browser's Back and Forward, a reload, and an address that somebody shared. Two things could each claim to know where the visitor is: the address of the page, and the camera of the engine. When both decide, they drift apart. Back would then lead somewhere other than where the visitor came from, a reload would open another place, and a shared address would not show what its sender saw.

Two limits come from the plan. Angular code never imports Three.js (rule 2 in `CLAUDE.md`), and one press on Back must return to the previous place, also after the visitor has tried all five views ([section 2.3](../../PLAN.md#23-angular-application)).

## Decision

- **Every place has an address.** `/` is the street, `/hall` is the hall, `/cars/:slug` a car with its story, and `/cars/:slug/configure?v=side` a car with its options in one of its views. An address that names no car, or a car that is not in the showroom, shows the page "not found" with a way back to the hall.
- **Buttons and keys only navigate.** The dial, the card, the view buttons, the keys and a click on a car in the picture change the address and nothing else. Each page turns its address into one `Destination`, which it gives to `Place` for as long as it is open ([ADR 17](0017-signals-in-three-small-stores.md)). `SceneBridge` is the only class that tells the engine, with `goTo(destination, how)`. The engine never changes the address. It reports `departed`, `arrived`, the needle of the dial and a clicked car, and for a clicked car the bridge navigates.
- **A new place adds an entry to the history, a new view replaces it** (`replaceUrl: true`). So Back after all the views returns to the car page, and Back again to the hall.
- **Back to a car that is open already keeps what the visitor has made of it,** since 25 December 2026. The address that comes back is older than their last choice, and nobody wants to lose a paint by going from the options to the story. One thing is stronger: a link can bring another version of the same car. Then Back shows the visitor's own version again, and Forward the one of the link, until they change something by hand.
- **The newest address wins.** The engine flies on from wherever the camera is to the latest destination, without a jump. Previous, Next and Previous clicked quickly therefore end at the right car in one move.
- **A view chosen again goes back to that view** after the visitor has turned or zoomed the car. The address stays the same, so `Place` counts such presses.
- **The visitor's wish for less motion is a way to go, not a place.** With "reduce motion" the bridge asks for a cut with a short fade instead of a flight.
- **The hall remembers where the visitor stood.** `/hall` opens where they last stopped in the hall, before the car that they come from, or in the doorway. The needle of the dial follows the camera on every flight, but passing a place on the way does not count as standing there.
- **The keys follow the address too.** At a car and in the configurator the left and the right arrow key open the neighbouring car's address, unless a control of the panel has the focus or one of the buttons that turn the car, which use these keys themselves, and Escape goes up one level: from the configurator to the car, from the car to the hall. Up and down scroll, as everywhere. In the hall the arrows move the camera, because the hall position is not part of the address.
- **So does the focus,** since 25 December 2026 (`core/page-focus.ts`). A browser puts it at the top of a page that it loads, but here only a part of the page changes, and the focus was lost with it or stayed on a link far below. Now another kind of page gives it to its heading. From car to car the page stays, and so does the focus.
- **What a car is and what it can have are two tabs of one panel,** since 25 December 2026. They keep their two addresses, because a link to the options has to open them. But both routes show the same component, and `core/same-page.ts` tells the router to keep it. So the panel stays while its address changes, and the open tab takes the focus. On an upright phone each part of the options has a tab as well, and its name stands in the address (`part=wheels`). It replaces the entry in the history, as a view does.
- **The camera may show another view than the address** while such a part is open: the wheels from close by, because only that view shows the calipers. The address keeps the visitor's own view, and the next tab leads back to it, exactly as they had turned the car. The button beside a choice that does not show from where they look (`features/car/out-of-sight.ts`) leads to another view in the same way, and then back.

## Alternatives

- **The engine decides, and the page writes the address afterwards.** The page would replace the address when the camera arrives. Back would then step through places that the camera happened to pass, and a flight that the visitor interrupted would leave an address that nobody chose.
- **A store decides, and the address follows the store**, for example with NgRx and its router store. It gives the same result with more parts, and [section 4.2](../../PLAN.md#42-decisions-to-record) plans small stores of signals instead (ADR 17, milestone 7).
- **One history entry for each view.** Back would then step back through every view that the visitor tried, before it left the car.

## Consequences

- **Back, Forward, a reload and a shared address all show the same place**, and the browser tests drive everything through addresses (`e2e/cars.spec.ts`).
- **Each new thing that a visitor can choose becomes part of the address first.** The options stand beside the view in the query, as `o=…`, and replace the entry as views do.
- **The engine must accept a new destination at any moment** and go on from where the camera is, without a jump. The tests of `flight.spec.ts` and `three-showroom.spec.ts` interrupt moves for that reason.
- **The hall position is not in the address.** A reload of `/hall` starts in the doorway, and an address cannot point at a place between two cars.
- **When to think again:** when a place matters that an address cannot name, such as a point of the walk that somebody wants to share.
