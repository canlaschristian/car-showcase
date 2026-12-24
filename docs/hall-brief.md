# Brief: a hall of your own

Date: 2026-12-19. Milestone 4 of [the plan](../PLAN.md#milestone-4-a-hall-of-your-own). Status: round 2, approved on 2026-12-19. Picked on 2026-12-19: [E, white brick](#what-was-picked). Rebuilt in [round 3](#round-3-a-real-frame-and-real-light), on 2026-12-19, as you asked. Built and checked on 2026-12-20: see [what round 3 delivered](#what-round-3-delivered).

## Why

Milestone 3 built a hall after the reference video, and the tag `m3` keeps it. You want a hall of your own instead, designed from scratch: nothing of the video's room, floor, walls or front. You choose it after walking through halls that are built from this brief.

The first round built three galleries ([Round 1](#round-1-three-galleries)). You watched them and asked for something realistic instead: a hall that looks like a real place, the way the car already does. You chose an old factory turned into a showroom.

## How it should feel

An old brick factory, turned into a showroom for classic cars: brick walls, steel columns and beams, a concrete floor, tall windows. Old, but cared for: clean brick, whole windows, no rust and no moss. At night, lit by its own lamps. It should look like a photo of a real place, not like a model.

It suits the cars: four of the five are from 1975 to 1993.

## Goals

- A factory hall that looks real, in three versions to compare, each with two floors.
- A front that makes a strong first picture at night: brick, lit windows, glass doors.
- A floor that shows no lamp: matte, or reflecting only the cars. The cars themselves still reflect the lamps.
- The desktop holds 60 frames a second on High. The download budget changes: see [What being real costs](#what-being-real-costs).

## Not in this round

- The light walls themselves (milestone 5), the opening (milestone 9), the real cars, and the speed on phones (milestone 10).
- A name or sign on the front, and daylight. Both can come later.

## Must not happen

- Anything that reminds of the video's hall: a pointed roof or gable, arched light strips, hanging light panels, a floor that mirrors the lamps, a front of blades, wet ground outside.
- A ruin: broken windows, moss, rust stains, peeling paint.
- A surface picture that visibly repeats, such as the same dark brick every two metres.
- Walls that glow. Only lamps glow.
- Text that cannot be read on top of the hall.

## What every design keeps

These stay as they are, so the camera code of milestones 3 and 6 stays too.

| What | Where |
|---|---|
| The room inside | 16 m wide, 68 m from the doors to the end wall |
| Five places for cars, `Bay_01` to `Bay_05` | Right and left in turn, 10 m apart, the first 18 m from the doors, each 3.5 m from the middle. The database knows these names |
| A point behind each car, `Wall_Bay_01` to `Wall_Bay_05` | Where milestone 5 puts the light walls: 8.8 × 4.7 m, 35 cm in front of the side wall. A car's five views are measured from it |
| Camera points `Cam_Doors`, `Cam_Hall_Start`, `Cam_Hall_End` | As in [section 3.3](../PLAN.md#33-names). `Cam_Outside` moves so that the whole front is in the picture |
| A ceiling at least 6.5 m high | The camera rises to 5 m for the view from above |
| Steel columns along both walls | One every 10 m, 3, 13, 23 … 63 m from the doors. So no column stands in front of a light wall: each light wall keeps 0.6 m from the columns on both sides |

## How it becomes real

Three things make a room look real, and the galleries had none of them.

1. **Light that behaves like light.** Blender works out once how the light of every lamp and of the moon falls and bounces: bright under a lamp, darker further away, soft shadows in the corners, a little red from the brick on the floor. It stores the result as a picture laid over the walls, floor and ceiling. That picture is called a *light map*, and making it is called *baking*. The browser only shows the picture, so it costs the phone almost nothing per frame. Pools of light are no longer painted on: they are real.
2. **Real surfaces.** Photos of real brick, concrete and asphalt from Poly Haven, which allows any use without credit (CC0). Each shows at its real size: a brick is as big as a brick. Steel, ceiling boards, window frames and lamps are painted in real life, so they get plain colours.
3. **Details.** Columns and beams with the profile of real steel, windows with small panes between steel bars, joints in the concrete floor every 5 m, shades on the lamps.

The cars are not baked, because they change. They get their light from a picture of the lit hall, so their paint reflects the real lamps, windows and brick. The soft shadow under each car stays.

## What was picked

E, white brick, on a matte floor that mirrors nothing and shows only the soft shadow of each car. Two changes came with the pick: E's front got the depth and the night sky that its row in the table below describes, and the camera's walk from car to car lands softly, without a jolt at its end.

E is now the hall of the website, `hall/v2`. Its design file is `assets/blender/hall.json`, and `node assets/pipeline/build-hall.mjs <version>` builds it. The trial halls D and F, the addresses `?design` and `&floor`, the mirror floor and the far copy of each car are gone. Git keeps them: the design files of all three factories are in the commit "Give hall E a front with depth and a night sky".

## Round 3: a real frame and real light

You saw E built as `hall/v2` and found it cheap: the outside, the architecture inside, and above all the "columns". You asked me to take my pick, to let several agents deliberate, and to light the hall so that the light is not the same everywhere and does not break the laws of physics. `hall/v2` was never online, so it is rebuilt in place.

**How it was decided.** Three agents each wrote a proposal: an architect, a lighting designer and an engineer for the browser. Each read the other two, objected and revised. A lead merged the three into one design. A skeptic checked it against the real files and found 17 problems, and the lead fixed all of them. The design is kept outside git, in `assets/source/hall/design/final.md`.

**Inside.** A workshop of about 1930 that now serves as a showroom.

- White-limed brick between brick piers, with a dark grey-green band 1.2 m high along the foot of the walls.
- Every 10 m a frame of dark steel: two H-shaped columns on bolted plates, joined by a truss 1.8 m deep. Above, a ceiling of limewashed boards. Each car stands between two frames like a painting in its frame.
- The light comes from lamps you can point at:
  - two spotlights on the trusses for each car;
  - an enamel lamp hanging over the walk beside each car;
  - a narrow lamp on every column that grazes the brick;
  - lamps on the trusses that wash the boards;
  - two lamps on the old goods gate in the end wall.
- The car is the brightest thing in the hall. Then come the floor around it, the walk, the brick and the boards. The steel stays dark and shows its shape in soft highlights.
- Along the walk the light changes. There are pools at the cars and scallops beside the columns, with darker stretches between.

**Outside, at blue hour, just after sunset.**

- The front is deeper, of brick and stone, with a parapet on top and steel girders over the glass gate. Two floodlights and the lamps at the foot of the piers light it.
- Before it lie a forecourt, a pavement with two lanterns, and a road.
- On the left stands a blank fire wall with a factory chimney behind it.
- On the right are a yard wall, a workshop with two lit windows, and three lime trees.
- Far behind lies a low skyline with lit windows.

**What changes from E as you picked it.**

- The raised strip of roof windows goes, and so does the box above the front. At night the strip was a dark slot.
- The steel is dark instead of white, and the ceiling is boards instead of paint.
- The light has contrast instead of E's even, bright light. The walk is about five times darker than the pool around a car.
- There is no moon any more: E's moon was about 1,000 times brighter than real moonlight. The sky is the deep blue just after sunset.
- The hall file may weigh its measured size rounded up to the next 0.1 MB, as [What being real costs](#what-being-real-costs) proposed. Expected: 0.8 or 0.9 MB.
- Decision 3 below changes in one place. Near the detailed car, the browser works out the light of that car's two spotlights and its hanging lamp on the floor. That lets the car cast the shadows that those lamps would cast. All other light stays baked.
- Decision 10 below changes in one place. The steel is no longer baked, so in milestone 5 the columns get a light wall's colour as a reflection.

**Decided by Claude, to check.**

1. **No real-time lamps on the car.** The car gets its spotlights' light from its light picture, which holds each spotlight as a disc 45 cm wide of the same strength. The lead proposed two real-time spotlights with shadows for the car. They would be the first real-time lamps in the project, against [section 2.4](../PLAN.md#24-the-3d-engine), and they would cost the phone time. What they add, the car's shadows on itself, can come with milestone 10.
2. **The light walls' layer is baked into `hall/v2` now,** as decision 10 says. The engine colours it from milestone 5 on.
3. **Low keeps its painted glow,** unless the pictures show that it no longer matches High.
4. **Proof of the physics.**
   - Before each build, Blender checks its own units on three test lamps.
   - After each build, it checks the light at about 30 points against the design's numbers.
   - At the end, Blender's own renders of four views lie next to the browser's pictures of the same views. They show that the browser shows the light that Blender worked out.

## What round 3 delivered

Built as `hall/v2` and checked on 2026-12-20, with [ADR 12](adr/0012-factory-hall-in-baked-light-on-a-matte-floor.md). Of the four decisions above:

1. **Done.** Each car's light picture is taken 1.6 m above its bay and holds the bay's two spotlights as discs 45 cm wide, so the paint shows them.
2. **Not done: moved to milestone 5.** The layer of the light walls' light is not in `hall/v2`. Nothing could show it or check it before the light walls exist, so it would only have added to the download. Milestone 5 bakes it together with the light walls, as `hall/v3`. Its five lamps are already in the Blender file.
3. **Done.** Low keeps its painted glow. Like the lamps on High, it now glows only where a lamp's light goes, so a spotlight seen from behind stays dark.
4. **Done for all four views,** two of them in milestone 6.
   - Before the build, Blender's units agreed within 0.2%.
   - After it, all 30 light points passed. The light that falls on the inside surfaces is 1.24 times what the lamps send out, as bouncing light adds to it.
   - The browser's pictures of the doorway and the street match Blender's renders. Every area that counts is within the limit of 10%: most within 3.4%, the forecourt within 7.1%. The steel, which mirrors the picture of the hall instead of showing a light map, is within 7%.
   - In milestone 6 the camera walks to the two points along the hall, before the first and the last bay, where it turns 16° towards the bay; `render_views.py` turns Blender's camera the same way. On 2026-12-21 every area that counts was within the limit again: at the first point from −6.9% (the roof) to +4.2%, at the last within 1.5%. The steel column in the corner of the last point is 73% brighter, and does not count.

**The floor near the detailed car,** where round 3 changed decision 3, also moves to milestone 5, where the first real car stands in its bay.

**Two light points of the design changed** while the hall was baked. O7 now lies on the forecourt beside a lantern's post. E3, high on the end wall, is reached only by bouncing light, so physics gives no number for it. It now expects 80 lux, as Cycles found 76 there.

## The three factories

| | D. Red brick | E. White brick | F. Dark brick |
|---|---|---|---|
| Name in the address | `red-brick` | `white-brick` | `dark-brick` |
| Feel | Warm and classic, a factory from around 1900 | Bright and calm, the closest to a gallery | Dark and dramatic: each car stands in its own light |
| Walls | Red brick | White-painted brick | Dark brown brick |
| Steel | Black columns and beams | White columns and beams | Black columns and beams, and a yellow overhead crane across the hall |
| Ceiling | 9 m high, wooden boards between the beams | 9 m high, with a raised strip along the middle, 6 m wide and 3 m higher, with windows along both its sides | 10 m high, dark |
| Windows | Two tall windows with arched tops in each 10 m of wall that has no light wall | The same with straight tops, and the windows of the raised strip | A row of windows high under the ceiling, along both walls |
| Lamps | Enamel lamps hanging from the beams in two rows above the cars, one every 5 m, warm white. They hang no lower than 6.5 m, so the view from above passes under them | Long lamps in two lines along the hall, under the raised strip, neutral white | Two spotlights on the beams aimed at each car, and small lamps on the walls along the walk |
| Light on the floor | Warm pools under each lamp | Even and bright | Bright under each car, dim between |
| Floor | Mid-grey concrete | Light grey concrete | Dark grey concrete |
| Front, at night | Red brick with a straight top; a pair of steel-and-glass doors under a brick arch, a lit arched window on each side, and two enamel lamps on curved arms over the doors | White brick between brick piers on stone bases, with a stone cornice on top and the raised strip behind it; a wide steel-and-glass gate with a window over it and a tall window of clear glass on each side, through which the lit hall shows; lamps at the foot of the piers and two floodlights on the ground before it wash the brick with light, under a deep blue night sky | Dark brick with a straight top; one tall steel-and-glass gate like a loading door, a row of small lamps above it, the high windows lit |

All three have a concrete floor with joints every 5 m and an end wall of brick. Outside lies dry asphalt. At night the front is lit by its own lamps and by the light from its windows and doors. A faint, cool moonlight adds a little everywhere, and the windows show the night sky.

## The first picture and the opening

As agreed in round 1. When the site loads, the visitor stands outside at night. The hall is already lit: through the closed glass doors and the windows they see into it. A click on the doors or on *Open the hall* starts the opening: the doors open, the camera glides in, and the five light walls fade up one after another, each in the colour of its car's paint. The lamps of the hall are on from the start.

## What stays from the later milestones

| | Decision | What it means |
|---|---|---|
| Light walls | Keep | Large coloured light panels in front of the brick behind each car. They carry the car's name and light the car in the colour of its paint. Their light also falls on the floor, the columns and the brick around them, as real light would. No seed row changes |
| Blades | Drop | As agreed in round 1. The end wall is a brick wall of the hall |
| Dial | Keep | Unchanged |
| Opening | Keep | As [above](#the-first-picture-and-the-opening) |

## What being real costs

**Download.** [Section 3.6](../PLAN.md#36-performance-budget) allows 0.3 MB for the hall file and 4 MB for the first view: the hall, five `far` cars, code and fonts. The galleries weighed 0.014 to 0.025 MB. A real hall carries pictures: brick, concrete, asphalt, the light map and the layer of the light walls' light, each about 0.1 to 0.4 MB at 1024 pixels. I expect 1 to 1.5 MB per hall, and a first view of about 4.7 MB once all five cars are in. Triangles (20,000) and draw calls (30) should stay within the budget.

**Proposed correction**, made only with the measured numbers of the chosen hall: `hall.glb` at most its measured size rounded up to the next 0.1 MB, and never more than 1.5 MB. The first view at most 5 MB. Until then the old lines stay.

**Made on 2026-12-20,** with the measured 0.70 MB of `hall/v2`: the hall file and its light picture at most 0.8 MB, and the first view at most 4.5 MB, the old 4 MB plus the 0.5 MB by which the hall's limit grew.

**The phone.** The pictures need about 40 to 60 MB more graphics memory, as much as one detailed car. Milestone 10 compared WebP and KTX2 and kept WebP ([ADR 20](adr/0020-three-quality-levels-chosen-by-the-frames.md)), because the phone never ran out of memory.

**Work.** `hall.py` learns brick, steel, windows and the new lamps. A new step bakes the light in Blender, the export carries the pictures, and the engine learns to show a light map. This round is bigger than the first.

**Plan lines that change** at the end of the milestone, together with ADR 12: [section 2.4](../PLAN.md#24-the-3d-engine) (the hall row, which says "plain shapes" and "material set in code", and the light on the car), [section 3.3](../PLAN.md#33-names) (the hall's parts), section 3.6 (above), and the hall steps in `CLAUDE.md`.

## What I download, with your OK

From [Poly Haven](https://polyhaven.com/license), all CC0. They go to `assets/source/textures/`, which git ignores, and each gets a line in `assets/SOURCES.md`.

| Files | For | Size |
|---|---|---|
| `brick_wall_001_diffuse_2k.jpg`, `brick_wall_001_arm_2k.jpg` | D's red brick | 1.95 + 0.42 MB |
| `whitewashed_brick_diff_2k.jpg`, `whitewashed_brick_arm_2k.jpg` | E's white brick | 3.16 + 2.16 MB |
| `brick_wall_10_diff_2k.jpg`, `brick_wall_10_arm_2k.jpg` | F's dark brick | 2.85 + 2.31 MB |
| `concrete_floor_worn_001_diff_2k.jpg`, `concrete_floor_worn_001_arm_2k.jpg` | The floors | 0.46 + 0.62 MB |
| `clean_asphalt_diff_1k.jpg`, `clean_asphalt_arm_1k.jpg` | The ground outside | 0.67 + 0.73 MB |

Ten files, 15.3 MB together. A *diff* file is the colour of the surface. An *arm* file holds, in one picture, where the surface's cracks are dark, how rough it is, and whether it is metal.

## How you will see them

As in round 1: each hall with the stand-in car at `/hall?design=<name>`, with `&floor=matte` (mirrors nothing) or `&floor=cars` (mirrors only the cars). These addresses were removed once E was picked. Pictures of all six, taken on High from the same three places, lie side by side on one page, and a film of each, about 30 seconds, goes to your phone. The measured sizes come with them. Then you pick one hall and one floor, or ask for one more round.

## Decided by Claude, to check

1. The room, the five places, the points behind the cars and the camera points stay where they are, so no camera code changes.
2. Each design is a file of numbers in `assets/blender/halls/`, and `hall.py` builds the hall that a file describes. The three factory files replace the three gallery files; git keeps the old ones.
3. Blender's renderer Cycles bakes the light in a step after `hall.py`, into one light map per hall, which travels in the hall file. The browser computes no light per lamp, and nothing casts a shadow while the page runs. Changed in [round 3](#round-3-a-real-frame-and-real-light): the floor around the detailed car.
4. Surface pictures go into the hall file in WebP, at 1024 pixels at most, as the car files do.
5. The ceiling, steel, frames, lamps and glass get plain colours, because paint and metal look plain at this distance. The surfaces get no normal maps (pictures that fake bumps): with baked light they change too little to pay for their size.
6. The textures get no row in `AssetCredits`: CC0 asks for no credit, and rule 6 is about models. They are listed in `assets/SOURCES.md`.
7. The light picture of the cars is taken from the lit hall, so their paint reflects the real lamps and the brick.
8. The glass doors stay separate parts, so that milestone 9 can open them. All glass is plain see-through glass, never glass that bends the light.
9. The hall stays at night, as agreed in round 1. The front has lamps of its own, because a faint moonlight alone would leave its brick almost black next to the lit hall. They are baked like the lamps inside. Changed in [round 3](#round-3-a-real-frame-and-real-light): no moon, and a sky at blue hour.
10. The light that the light walls throw onto the floor, the columns and the brick is baked in this round, for all five walls, into a layer of its own in the hall file. From milestone 5 on, the engine colours and fades each wall's part of that layer together with the wall. So the chosen hall needs no new version when the light walls come. In this round's pictures the light walls are not there yet, the same in all three halls. Changed in [round 3](#round-3-a-real-frame-and-real-light): the columns get that light as a reflection.
11. The joints of the floor are part of its pictures, not separate shapes.
12. Left to Claude: how the light map and the light walls' layer travel in the file, the numbers of each design in its design file, the brightness of the lamps, and the settings of the bake.

## Round 1: three galleries

The first brief, approved on 2026-12-19, asked for a gallery: calm and bright, each car like a work of art. You chose it from five examples: a gallery, a night studio, a factory, a timber pavilion and a concrete monument. Three galleries were built: A White field, B Skylights and C Grey. They had plain colours, light that was the same everywhere in the hall, and pools of light painted onto the floor. You saw them in pictures and films and asked for something realistic instead. In round 2 you chose the factory.
