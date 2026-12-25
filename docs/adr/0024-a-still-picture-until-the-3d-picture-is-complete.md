# 24. A still picture until the 3D picture is complete

Date: 2026-12-26. Status: accepted.

## Context

The engine, the hall and the cars that the first 3D picture shows come to 1 to 2 MB. On a slow phone line that of a car is there after 10 s, and that of the hall after 14 s ([numbers](../performance.md#loading)). Until then there was a black page with a bar. Only the street has shown a still picture of itself since 25 December 2026.

A picture of a car is harder than one of the street, because the visitor has chosen it. The link of a friend holds a paint, rims and a view. A picture that shows another car for five seconds and then changes says that the link does not work.

## Decision

Every place has a still picture: the street, the hall from its doorway, and every car in each of its paints, in its first view. They are taken in the page itself (`e2e/take-stills.mjs`) and lie in `web/public/stills/<version>/`, 27 to 52 kB each. A visitor needs one of them.

- **It never shows another car than the one that comes.** A car has its picture only when everything that can be seen in this view is as the picture has it: one of its paints, and all else as it is by default (`data/stills.ts`). For every other view, for other rims, for a metallic paint and for a short link it is the hall. Whoever has made a car of their own gets no picture of the hall, because their car would stand in it without its changes.
- **It lies exactly where the engine draws the same.** In each of these places the camera stands at one point, and the window changes only its lens. So a few lines of CSS in `index.html` move and scale one picture to fit every window, also beside the panel of a car. The names on the light walls move with the shape of the window, so the pictures have none.
- **It is there before the program.** `index.html` holds the street and the hall, and a few lines of script choose between them. They do not know the cars, so the Worker writes the car of the address into the page (`worker/still.ts`), from the same catalogue file and with the same rule as the app. `core/still-pictures.ts` takes over when the program is there.
- **It stays until the 3D picture is complete,** which the engine says with its event `complete`: the detailed car stands there, and its light wall glows. The first 3D picture alone would have a simpler car before a dark wall. Whoever turns the car or walks on before that gets the 3D picture at once.
- **One melts into the other only where both show the same,** in 0.2 s. The hall that stood in for a car goes dark first, and then the car comes up. Once it has gone, it does not come back in this visit.
- **Without a 3D picture it stays,** in a browser without WebGL 2 or after a lost graphics card. There it follows the paint that the visitor chooses, and the page says that it follows only that.

## Alternatives

- **A blurred or empty shape of the page** says that something comes, but not what. A picture weighs half as much as the typeface.
- **The script in `index.html` finds the car itself.** It would have to fetch the catalogue file first, one more way to the server and back before anything shows, and it would hold the rule of `data/stills.ts` a second time.
- **A page for each car, made by the build.** The paint stands behind the question mark of the address, and files do not know that part.
- **A picture for every view, rim and finish.** Five cars with five paints, six views, two rims and three finishes are 900 pictures in place of 25, and all of them again whenever the hall changes.
- **A fade from the hall into the car.** For half a second two rooms stand in each other. That looks like a mistake.

## Consequences

- **A new look of the hall, a car, a paint or a standard option needs these pictures again**, in a new version, as those of the link previews do. A new paint needs one, and a test fails until it is there.
- **The camera's numbers stand in two places,** in the engine and in the styles of `index.html`. `street.spec.ts` and `first-picture.spec.ts` compare both, in seven shapes of a window and at every car.
- **The first view of a car is part of its picture.** Whoever changes it takes its pictures again, and writes down how far the car reaches now, which the script prints.
- **The Worker changes the page of a car a little more** ([ADR 23](0023-the-worker-writes-the-link-preview-of-each-address.md)). When it cannot read the catalogue, the page comes without a picture, as it did before.
- **Between two cars there is none.** The hall is there then, and the camera flies.
