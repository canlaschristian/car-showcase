# 13. Cars lit by the hall, not by an HDRI

Date: 2026-12-20. Status: accepted.

## Context

Shiny paint shows mostly what it mirrors. Most car viewers on the web wrap their car in an HDRI: a photo of another place, often a studio, that lights it and that it mirrors. This hall has light of its own instead, baked by Cycles from its 78 lamps ([ADR 12](0012-factory-hall-in-baked-light-on-a-matte-floor.md)), and the light wall behind each car takes the colour of its paint ([section 2.4](../../PLAN.md#24-the-3d-engine)). Three.js mirrors such a picture, an environment map, at every pixel at little cost, but it makes none by itself.

## Decision

- **Each car mirrors its bay.** The engine draws the hall in its baked light into an environment map, seen from 1.6 m above the floor of the car's bay. In it, the bay's two spotlights are discs 45 cm wide, as ADR 12 says, and the light wall glows in its colour.
- **The picture follows the wall.** When a wall changes colour or fades, the engine makes the picture again: four times a second on High while the wall changes, and once at the end on Low.
- **Steel and glass mirror the place where they are.** They mirror a picture of the hall made at `Probe_Hall` and one of the street made at `Probe_Outside`. Each face reads the picture of the box that its mirrored ray enters first, at the point where the ray meets the walls of that box. So the steel by the doors mirrors the walls beside it, and the lamp posts in the street mirror the front. The street's picture is made once: the light walls, deep in the hall, hardly reach it.
- **Glass mirrors as glass does:** about 4% when it is seen straight on, almost everything at a glancing angle, and it hides what lies behind it by as much as it mirrors. Three.js dimmed the mirror image of a see-through material by its opacity, which is 12% here.
- **The bay's lamps cast the car's shadows.** Near the detailed car, the floor shows the shadows of the bay's two spotlights and its hanging lamp. The engine works them out once, when a model arrives in its bay, from 16 points on each lamp: 14 to 23 ms on the desktop. All other light stays baked.

## Alternatives

- **A studio HDRI**, for example a free one from [Poly Haven](https://polyhaven.com/license). It needs no work and suits cars. But the car would mirror a room that it does not stand in, a new wall colour would not reach it, and the photo is a download of its own.
- **One picture of the whole hall for all steel and glass**, as in milestone 4. The steel by the doors mirrored the far end of the hall, and the gate seen from the street mirrored the inside of the hall.
- **Real-time lamps with shadow maps.** Two spotlights for each car would cost every pixel in every frame, and the phone pays most for that (ADR 12).
- **Light baked onto the car.** The visitor changes the paint, and Cycles would have to know every car in every bay.

## Consequences

- **The paint mirrors this hall:** two round spotlights, the trusses, the windows, and the light wall in the colour of the car. Switching from red to white changes the light on the car.
- **Little cost per frame.** The pictures are read like any environment map. With them, the graphics card works 1.2 ms per frame on High and 0.5 ms on Low at 1080p on the desktop ([docs/performance.md](../performance.md)).
- **Some cost at load and while a wall changes.** The engine makes three pictures when the hall and the car arrive, and makes the car's picture again while its wall changes. A picture takes about 3 ms, and the very first one about 260 ms ([section 3.6](../../PLAN.md#36-performance-budget)).
- **A car mirrors neither itself nor other cars.** Its picture shows the hall without cars, so a wheel arch never mirrors its wheel.
- **How strongly a car mirrors it** depends on where the visitor stands since [ADR 21](0021-the-light-at-a-car.md): half as strongly in the hall, where the camera opens up by one stop more.
- **One bay's picture at a time.** All cars mirror the bay of the car that arrived last. That is right while the Porsche stands alone. Before a second car stands in the hall, each car needs the picture of its own bay, or of the bay that the visitor stands at.
- **When to think again:** if a real car looks flat in this light, a studio HDRI can join at low strength, as [section 1.4](../../PLAN.md#14-where-this-plan-departs-from-the-brief) suggests. And if a phone cannot make the pictures fast enough while a wall changes.
