# 19. Detailed models for the nearest cars, prepared in pieces

Date: 2026-12-23. Status: accepted.

## Context

Each car has a light model, `far`, of about 0.3 MB, and a detailed one, `hero` on High or `lite` on Low, of 0.8 to 2 MB ([section 3.6](../../PLAN.md#36-performance-budget)). `far` looks clean only from 10 m away. With five cars, three questions need an answer: which cars are detailed at a time, when their files come, and when they leave the memory again.

There is a second limit, time. A detailed model that has arrived is not ready to be drawn. Its shapes must be unpacked, its shapes and pictures must go to the graphics card, and the graphics card needs a program, a shader, for each new kind of material. In milestone 6 all of that happened in one frame, and then the shadows of the car on the floor were worked out. While the camera flew, that showed 7 or 8 pictures twice on a screen of 179 Hz, and the frame after landing took 61 ms ([numbers](../performance.md#moves)). On such a screen, a frame has 5.6 ms.

## Decision

- **The first picture waits for the light models that it shows,** and the others follow. On the street that is none, because its gate is closed, and on the page of a car it is that car. The doorway shows all five, so it waits for all five, and so does the opening before it begins. Until 25 December 2026 every first picture waited for all five, which a visitor on a slow line paid for with 5 to 6 s ([numbers](../performance.md#loading)).
- **All light models come before any detailed one.** So the hall is soon whole, also when nothing else comes.
- **Up to three cars are detailed:** the one at the visitor's stop and its two neighbours. The model of the stop comes at once, also while the camera still flies there. Those of the neighbours come one after another, once the hall is quiet: the camera stands, nothing fades, and no other work waits. So the next step of the walk usually finds its car ready.
- **A download that nobody needs any more is given up,** as when the visitor clicks through the cars quickly.
- **A detailed model is freed** when its car stands two bays away or more, and only when the hall is quiet. No car changes before the eyes of a visitor who flies away from it.
- **Work comes in pieces.** A thread of its own, a web worker, unpacks the shapes. Everything else is a list of small pieces: one shape, one picture or one material at a time. Once the hall shows, each frame does one piece, and behind the loading screen eight. The pictures of light, one for each bay, are such pieces too, and wait until the camera stands. One of them takes the graphics card longer than a frame of a quick screen, so the frame after it makes none.
- **The shadows of a car come from its light model,** once, behind the loading screen. Pictures of the hall with them differ by less than 0.1 of 255 steps on average from those with the shadows of the detailed models. So a detailed model brings no shadows to work out.

## Alternatives

- **One detailed car at a time,** as the plan said until now. It needs the least memory. But every step in the hall then begins with a car that changes when the visitor already stands before it.
- **All five detailed from the start.** That is 7.6 MB on High before the visitor has seen anything, and more memory than a phone should give a page.
- **Two pieces in a frame.** The models would be ready sooner, but at 180 Hz pictures were shown twice again.
- **Drawing in a worker** (`OffscreenCanvas`), so that the page and the pictures never wait for each other. The engine would have to leave the page altogether, with every click and every measured panel sent across. That is a rebuild for a problem that small pieces already solve.
- **Leaving out the light models** and showing a simple shape until the car comes. Then the view from the street, which looks through the whole hall, would show shapes instead of cars.

## Consequences

- **No flight showed a picture twice while a detailed model came,** to any of the five cars. What is left is one late frame at the start of some first flights, when the page of the car appears. After a landing no frame takes longer than 11.2 ms.
- **The first view is 2.2 MB,** and a visitor who sees all five cars downloads 8.2 MB on High. Before the models travelled packed ([ADR 11](0011-own-model-script-meshopt-and-webp.md)) it was 2.7 MB and 10.3 MB. A second tour of the hall uses exactly the memory of the first.
- **A detailed model takes longer** to stand in its bay: about 0.2 s after its file has come, on this computer. On a slow screen each piece still waits for a frame, so there it takes longer.
- **Whoever adds work for a new model** must cut it into pieces (`render/chores.ts`), or a frame waits again. `node e2e/measure-moves.mjs --late` shows it.
- **An option that shows or hides a part of a car** would need the shadows worked out again. None does today.
- **When to think again:** when a phone needs a whole frame for the smallest piece, which milestone 10 measures, or when a hall has many more cars, whose light models alone would make the first view heavy.
