# Brief: a hall of your own

Date: 2026-12-19. Milestone 4 of [the plan](../PLAN.md#milestone-4-a-hall-of-your-own). Status: approved on 2026-12-19.

## Why

Milestone 3 built a hall after the reference video, and the tag `m3` keeps it. You want a hall of your own instead, designed from scratch: nothing of the video's room, floor, walls or front. You choose it after walking through halls that are built from this brief.

## How it should feel

A gallery. Calm and bright, so that each car stands in it like a work of art. You chose this from five examples; the others are listed under [Directions considered](#directions-considered).

## Goals

- A hall that feels like a gallery, in three versions to compare, each with two floors.
- A front that makes a strong first picture at night, and an opening that moves: the first thing a visitor sees when the site loads.
- A floor that shows no lamp: matte, or reflecting only the cars. The cars themselves still reflect the lamps.
- Inside the [performance budget](../PLAN.md#36-performance-budget): the desktop holds 60 frames a second.

## Not in this milestone

- The light walls themselves (milestone 5), the opening (milestone 9), the real cars, and the speed on phones (milestone 10).
- Joints in a concrete floor or planks in a wooden one: in the pictures the floors are plain colours. The chosen floor gets its pattern later in this milestone.

## Must not happen

- Anything that reminds of the video's hall: a pointed roof, arched light strips, hanging light panels, a floor that mirrors the lamps, a front of blades, wet ground outside.
- Walls that glow. Only lamps glow.
- Text that cannot be read on top of the bright hall.

## What every design keeps

These stay as they are, so the camera code of milestones 3 and 6 stays too.

| What | Where |
|---|---|
| The room inside | 16 m wide, 68 m from the doors to the end wall |
| Five places for cars, `Bay_01` to `Bay_05` | Right and left in turn, 10 m apart, the first 18 m from the doors, each 3.5 m from the middle. The database knows these names |
| A point behind each car, `Wall_Bay_01` to `Wall_Bay_05` | Where milestone 5 puts the light walls: 8.8 × 4.7 m, 35 cm in front of the side wall. A car's five views are measured from it |
| Camera points `Cam_Doors`, `Cam_Hall_Start`, `Cam_Hall_End` | As in [section 3.3](../PLAN.md#33-names). `Cam_Outside` moves so that the whole front is in the picture |
| A ceiling at least 6.5 m high | The camera rises to 5 m for the view from above |

The hall is lit only by its lamps: the engine takes a picture of them and lights walls and cars from it. That light is the same everywhere in the hall, so a pool of light under a lamp has to be painted onto the floor.

## Directions considered

Five examples were offered: a gallery (bright and calm), a night studio (dark, a pool of light over each car), a factory (brick, steel, warm hanging lamps), a timber pavilion (wooden ceiling slats, a glass front) and a concrete monument (heavy, a lamp in each deep ceiling hollow). You chose the gallery. One gallery alone gives nothing to compare, so the directions are three galleries that differ in how bright they are, where the light comes from, and their front.

## The three galleries

| | A. White field | B. Skylights | C. Grey |
|---|---|---|---|
| Name in the address | `white-field` | `skylights` | `grey` |
| Feel | The brightest and calmest | Warmer, with pools of light | The most contrast: cars and colours stand out most |
| Height inside | 8 m, flat ceiling | 7 m, flat ceiling | 8 m, flat ceiling |
| Walls | White plaster, `#F2F1EE` | Warm white, `#EFE8DD` | Light grey, `#A9ACB0`; the ceiling a darker grey |
| Light | The whole ceiling is one glowing field, 0.8 m in from the walls, in pieces of 4 m along the hall | Above each car a skylight 7 × 4 m and 1.5 m deep, its top glowing. Between the cars small skylights, 1.6 × 1.6 m, every 4 m along the middle | A glowing panel 7 × 4.5 m above each car, and none above the walk between them |
| Pools of light on the floor | None: the light is even | Under each skylight | Under each panel; the walk between them stays dimmer |
| Floor | Light grey concrete, `#BFC1C4` | Pale wood, `#C9A97F` | Dark grey concrete, `#3B3D41` |
| Under the cars | A white platform, 12 cm high, 6.4 × 3.2 m | The floor | The floor |
| Front, at night | A white block with one tall slit, 1.6 m wide and 6.5 m high, closed by one tall glass door | A white block with two glass doors, together 4 m wide and 5.5 m high, in a white frame | A white block with one square opening, 6 × 6 m, closed by one wide glass sliding door |

Outside, every hall stands on dark, matte ground that mirrors nothing. The outside of the block has a light of its own, much dimmer than inside, like moonlight, so that the lit entrance stands out.

## The first picture and the opening

When the site loads, the visitor stands outside at night. The hall is already lit: through the closed glass doors they see into it. A click on the doors or on *Open the hall* starts the opening: the doors open, the camera glides in, and the five light walls fade up one after another, each in the colour of its car's paint. The lamps of the hall are on from the start, so nothing in the room switches on.

## What stays from the later milestones

| | Decision | What it means |
|---|---|---|
| Light walls | Keep | In a white room they become large coloured light panels behind each car, like light art. They carry the car's name and light the car in the colour of its paint. No seed row changes |
| Blades | Drop | A gallery shows things with light, not with moving panels. A light wall fades up when you arrive and down when you leave. The end wall becomes a plain wall of the hall. About 5 of your hours less in milestones 5, 6 and 9. No seed row changes |
| Dial | Keep | Unchanged |
| Opening | Keep | As [above](#the-first-picture-and-the-opening): the glass doors open instead of a wave of blades, the camera glides in, and the light walls fade up one after the other. The hall is lit from the start, so the light on the cars no longer has to rise with the lamps |

The tasks of milestones 5, 6 and 9 that this changes are rewritten at the end of this milestone, together with ADR 12.

## What the bright hall changes elsewhere

- **Text on the picture.** The footer and the "All cars" link lie directly on the 3D picture, in light grey. On white walls they can't be read. They get a dark backing when the chosen hall goes in.
- **Glow.** White walls in bright light come close to the brightness at which the engine adds a glow. They are kept below it, so that only lamps glow.
- **The page's colours.** They were chosen for a dark hall. The session on looks in milestone 7 checks them against the chosen gallery.

## How you will see them

Each hall is shown with the stand-in car at `/hall?design=<name>`, with `&floor=matte` (mirrors nothing) or `&floor=cars` (mirrors only the cars). Pictures of all six, taken on High from the same three places (outside in front, in the doorway, at the first car), lie side by side on one page. The picture from outside shows the closed doors with the lit hall behind them, as a visitor first sees it. The light walls are not in them yet: milestone 5 builds them, in the same place in all three halls. Then you walk through the halls yourself on High and Low and pick one hall and one floor, or ask for one more round.

## Decided by Claude, to check

1. The room, the five places, the points behind the cars and the camera points stay where they are (above), so no camera code changes.
2. Each design is a file of numbers next to `hall.py`, in `assets/blender/halls/`. `hall.py` builds the hall that a file describes. The designs that you don't pick are deleted after the pick.
3. Colours and roughness travel with the hall file, as properties of its parts, so a new design needs no new engine code.
4. Every lamp is one new kind of part, `Light_01` and up, numbered from the doors, each with its brightness. The engine merges them into one shape, as it does with the strips of milestone 3.
5. Pools of light are a soft bright patch on the floor, all of them one shape, because the light from the lamp picture is the same everywhere.
6. The ground outside and the doors of the entrance are parts of the hall file. Every entrance has glass doors: plain see-through glass, never glass that bends the light, which [section 3.6](../PLAN.md#36-performance-budget) rules out. The doors are separate parts, so that milestone 9 can open them. In the pictures they are closed.
7. The outside of the block and the ground get their dimmer light from a property of their parts, so the engine needs no second light.
8. The opening starts when the visitor clicks the doors or *Open the hall*, as [section 2.4](../PLAN.md#24-the-3d-engine) has it. Until then the front is a still picture, and the visitor can look around a little. It does not start by itself when the page loads.
9. A hall file stays within the budget of [section 3.6](../PLAN.md#36-performance-budget): at most 0.3 MB, 20,000 triangles and 30 draw calls.
