# The page

What the visitor sees and reads: the Angular part in `web/src/app/`. [Architecture](architecture.md) shows where it stands beside the rest.

Standalone components, signals, no zone.js, Vitest: all defaults of Angular 22. Nothing is rendered on a server ([ADR 2](adr/0002-no-server-side-rendering.md)).

## What a visitor does

1. **Arrives outside, at blue hour.** An old brick workshop stands across a forecourt, its lamps on. One headline, one sentence, one button: *Open the hall*.
2. **Opens it.** The gate folds open, the camera glides in, and the light walls behind the cars light up one after the other. That takes 8 s, and can be skipped.
3. **Travels the hall.** Scrolling, dragging or the arrow keys move the camera from car to car, and a small moving sign teaches it. A dial along the bottom names the cars. A click on a car, on its wall or on its name goes there, and beside the mouse stands which one it will be.
4. **Stops at a car.** A panel tells about it: a story, three large figures, its paints to try. A bar on top leads to the next car. A drag, the wheel or two fingers turn the car, and six buttons do the same.
5. **Configures it.** The second tab of the same panel holds all options, each a tile with its name and what it costs. The foot always shows the total. No choice moves the camera.
6. **Shares it.** *Share* gives a link at once that opens the same car. Whoever wants a short one, which keeps the price of the day, asks for it.

## The addresses

**The address decides where the visitor is** ([ADR 15](adr/0015-the-address-decides-where-the-visitor-is.md)). Buttons only navigate, and the picture follows. Another place adds an entry to the browser's history. A new view or option replaces the entry that is there, so one press on *Back* returns to the place before, however many paints the visitor has tried.

*Back* and *Forward* can also bring an older address of the car that is open already. What the visitor has made of the car since then counts more, so such an address changes nothing. It counts when a link has brought another version of the same car meanwhile: then *Back* shows the visitor's own again, and *Forward* the one of the link (`bringsBack` in `data/build-store.ts`).

| Address | Visitor sees |
|---|---|
| `/` | The street before the hall. Whoever has stood in the hall before starts in the hall: the browser remembers it (`longhall.been-in-the-hall`), and a private window shows the street again |
| `/hall` | The hall, where the visitor left it, or its doorway |
| `/cars/:slug` | A car in its first view, and the tab *The car* of the panel |
| `/cars/:slug/configure?v=side&o=paint-lagoon-blue.finish-gloss…` | The tab *Options*, and the car in this view. The link lists every choice, so a later change of the defaults does not alter old links. On an upright phone `part=wheels` opens one part of the options |
| `/b/:code` | *Somebody made a car for you*, until the build has come. Then its car opens, and the long address takes the place of this one. On another page a line offers the car. The panel shows the saved price until the visitor changes something |
| `/about` | *How it works*: the rows of one paint beside a picture of the car in it, what was measured, what was hard, who made it. It loads no model |
| `/about/rows` | *Change a row*: the rows of a paint with a field for each colour, and the same change as a statement in SQL. The car follows. Nothing of it is sent or kept. `paint=paint-night-black` opens the rows of this paint |
| `/credits` | Who made the models, their licences, and what was changed |
| Anything else, or a car that is not published | What is missing, the cars that are there, and a button to the hall |

`quality=high`, `medium` or `low` chooses the level of the picture in every address. Two addresses are for measuring:

- `/?bench` plays a tour of about a minute, the street, the opening, every view of every car and the hall again, and shows what its frames took as a report to copy.
- `/hall?perf` adds a panel with the time of a frame, a switch between the levels, the views and paints of each car, and buttons for what is hard to reach otherwise: *Fade up* and *Fade down* for the light walls, *Hall* and *Outside*, and *Drop the picture*, after which the page has to bring it back as after a real loss.

## The frame of every page

- **The picture** lies behind every page and survives every change of page, because the canvas stands outside the router's outlet.
- **The bar on top** (`core/top-bar.ts`) is on every page but the street. It leads to the hall, to the car before and to the next, to a list of all cars and to *How it works*, and opens *Settings*. There visitors choose the level of the picture, and whether the camera glides from place to place or the picture fades. On an upright phone the bar has the hall, the list and *Settings*.
- **The two pages of a car are one page** with two tabs (`features/car/car-page.ts`). `core/same-page.ts` keeps it while only the tab or the car changes, so the panel does not flicker.
- **What opens lies where the options lie:** *Settings* and *Share* (`core/side-panel.ts`). The car beside them stays in view. What they cover gets `inert` (`appGivesWay`).
- **A part that lies on the picture says so** with `appCovers` (`core/covers.ts`), and the camera brings the car into the middle of what is free. Without it the car hides behind the part.
- **The floor of the picture** (`core/picture-floor.ts`) is on every page with a car: the button *Turn*, the six buttons that turn the car (`ui/turn-pad.ts`), [the hint](#the-hints), and what the page puts beside or above them, such as the views. What comes and goes there does without `appCovers`, or the car would move each time.
- **The last line** says who made it and what is invented. Over the hall it is one line. The pages to read have a whole foot, which also names the commit that is online.

The shapes of a window, such as an upright phone or one on its side, are mixins in [`_layouts.scss`](../web/src/styles/_layouts.scss). Use them, because the panel, the bar and the camera have to change at the same width.

## The hints

**One gesture at a time** ([ADR 25](adr/0025-one-gesture-at-a-time-drawn-on-the-picture.md)) lies on the picture, without a box: a small drawing that moves as the hand does, and a few words (`ui/hint.ts`). It lets every click and drag through.

| Where | First | Then |
|---|---|---|
| In the hall | *Scroll to walk* | *Click a car to view it* |
| At a car | *Drag to rotate* | *Scroll to zoom*, until the visitor leaves this car |

A finger reads *Swipe*, *Tap* and *Pinch*. What the visitor has done once, by hand or with a button, does not come again in this visit, and no clock takes a hint away (`hint` in `data/scene-store.ts`). The drawing moves for less than five seconds, and with less motion not at all.

**Beside the mouse** a label says what a click opens, such as *View BMW M3* (`core/pointer-label.ts`). It goes during a drag, while the hall passes by, and with Escape. A finger points at nothing before it taps, so in a narrow window the dial names the car ahead. The name that shows there opens its car.

*How to move* in *Settings* lists all gestures, for whoever wants to read them again.

## The panel of a car

**The options are tiles** (`ui/option-tiles.ts`): a colour, a shine, stripes or a picture, with the name and the price. On an upright phone each part has a tab of its own, *Paint*, *Wheels* and *Light*, and fits without scrolling on most phones. On an upright tablet all options stand there at once, in two columns.

**A choice never moves the camera**, because whoever compares two options needs a picture that stands still. When the view does not show what was chosen, a line on the picture says where it is, such as *Red calipers: behind the rims.* (`features/car/out-of-sight.ts`). Its words and the view behind its button are rows ([the catalogue](catalogue.md#option-groups)). The press is a detour: the address keeps the visitor's own view, and the same button leads back to exactly where they stood. The same holds for a part's tab on a phone, which brings the first view that shows most of the part when the own view shows less.

**The first options come from the catalogue file, and the prices of today from the API**, which the panel asks once when it opens. When no answer comes, everything still works from the file. An answer without a field that the file has comes from an earlier version of the API, and does not count either.

**What the browser keeps** (`data/own-cars.ts`):

| Key in `localStorage` | Holds |
|---|---|
| `longhall.cars` | What the visitor has made of each car, as codes of options, for each car that is not standard |
| `longhall.links` | Their last ten short links with the builds, which so open without the database |
| `longhall.quality`, `longhall.glide` | The two choices of *Settings* |
| `longhall.found-level` | A lower level of the picture that the engine has found, for 30 days |
| `longhall.been-in-the-hall` | That they have stood in the hall |

A test that chooses options clears it before and after itself, because the tests of one file share it.

**A short link goes on by itself** (`data/short-links.ts`), whatever the visitor does while the database wakes up: a mark on *Share* says when the link is here. When somebody opens a link, a line on every page says when its car is (`core/shared-car.ts`).

## The look

The values are in [`styles.css`](../web/src/styles.css), and [`look.spec.ts`](../e2e/look.spec.ts) checks the rules on every page. The contrasts are measured.

| Token | Value | Use |
|---|---|---|
| Night | `#07080A` | The ground of the page and of the hall |
| Panel | `#111418` | Panels |
| Text | `#ECEEF1` | 17.2:1 on Night. Also the keyboard's ring and the border under the mouse |
| Muted text | `#9AA3AD` | 7.8:1 on Night, 7.2:1 on Panel |
| Lines | `#5F6873` | Borders of controls, 3.3:1 on Panel |
| Accent | `#FF7A3D` | What is chosen, the main button, the needle of the dial. 7.7:1 with Night |
| Typeface | [Mona Sans](https://fontsource.org/fonts/mona-sans), free (OFL) | One file for all widths and weights: wide and heavy for the name of a car, its large figures and the total |
| Motion | Next car 1 to 1.2 s, view 0.8 s, paint 0.6 s, light wall 1.1 s, opening 8 s | A move starts fast and lands softly. No cuts, unless the visitor asks for less motion |

- **Orange is what is chosen, white is where the visitor is.** Something changes under the mouse only where a click changes something, and what is pressed looks different again.
- **No text below 12 px**, and nothing leaves its box on seven sizes of phones.
- **What a finger presses is at least 44 px high**, or 24 px in the last line.
- **Nothing jumps when the cars come.** Whatever waits for something keeps its place free.
- **Every word stands out from the picture** by 4.5:1, over a white picture as over a black one, because a new wall is only a row. So words on the picture get a ground, a shade or a soft dark edge.
- **A new button takes the class `button`.** A component with a colour of its own for a link needs its own rule for the mouse, because its rule beats the one of the page.
- **A new control needs its lines for the high contrast mode of Windows** (`forced-colors`), which takes every shadow and ground away.
- **A rounded box with a ground gets an opaque border, and a large panel gets no round corners.** The first box of a new kind makes the graphics card prepare a shader, and the car would stand still for about 80 ms ([numbers](performance.md#the-first-way-to-the-options)). A gradient in a box with round corners and a border costs even more. The tiles of the paints need two kinds of it, so `core/showroom-canvas.ts` draws one of each behind the picture while the hall loads. The first whole picture that fades needs a shader as well, so the still picture lets a hundredth through from the start. So does the first thing that moves, so the drawing of a hint settles as soon as it is there ([numbers](performance.md#the-first-hint)).

## The first seconds

Whoever comes in sees the street, the hall or their car at once, before the program has come ([ADR 24](adr/0024-a-still-picture-until-the-3d-picture-is-complete.md)). A few lines of script and style in [`index.html`](../web/src/index.html) lay a still picture exactly where the engine draws the same later. The Worker writes the car of the address into the page (`web/worker/still.ts`), and `core/still-pictures.ts` takes over. The picture gets brighter with the files that come, and stays until the 3D picture is complete, or until the visitor turns the car or walks on.

The dial shows before the hall is there. A press on one of its arrows counts all the same: words above it say so, and the visitor takes one step as soon as they stand in the hall (`stepAhead` in `data/scene-store.ts`).

Whoever changes a camera point of the hall, the first view of a car, the lens, `camera/street-view.ts` or what the page covers changes the numbers in `index.html` and in `data/stills.ts` too. `street.spec.ts` and `first-picture.spec.ts` fail otherwise. The script is named by its fingerprint in `web/public/_headers`, and a test tells the new one.

## More ways to see it

- **For whoever does not see the picture**, it has words that follow the visitor (`core/picture-words.ts`): the place, and at a car its view and every option that it shows. After a turn it says from where the car is seen now (`core/seen-from.ts`).
- **With the keyboard or a screen reader** each kind of page begins at its heading, which gets the focus when the page opens (`core/page-focus.ts`). From car to car the focus stays on the link, and a line that only a screen reader reads names the car. The ring around the heading shows only for whoever has used the keyboard last. A list or a panel that lies over what gets the focus closes (`core/seen-focus.ts`).
- **With less motion**, asked for in the system or in *Settings*, the picture changes with a short fade, and nothing flies.
- **On a phone on its side**, and at a zoom of 200% and more, the panel stands beside or under the car and the page scrolls. Nothing is pinned over the text there.

## When something fails

| What | What the page shows |
|---|---|
| No WebGL 2, an engine that cannot start, or a graphics card that has given up | The still picture of the car in its paint, of the hall or of the street, beside the same panel. *Try the 3D picture again* loads the page again. The tab remembers a card that has given up (`longhall.lost-card` in `sessionStorage`): the next load starts on Low, and after the second time no engine starts until the visitor asks for it |
| The files of the hall do not come | *Try again*: without them there is no picture |
| The files of a car do not come, or the light of the hall | The hall goes on, and a notice says what is missing, with *Try again*. It goes when they are there, also when newer prices of a car made the page ask for them by itself |
| The catalogue file does not come, or lacks something | *The cars did not load*, with *Try again* |
| A mistake in the page itself | *Something went wrong*, with two ways on (`core/unexpected-errors.ts`) |
| The program is gone, as after a deploy | The page loads itself again: the script in `index.html` every 3 s for half a minute, and `core/reload.ts` once for what comes later |

Nothing loads for ever.

## What a chat shows for a link

A chat runs no JavaScript. So the Worker writes title, words and picture into the page, for each address its own ([ADR 23](adr/0023-the-worker-writes-the-link-preview-of-each-address.md), `web/worker/preview.ts`). The link of a car shows the car in the paint that the link holds. The words come from the catalogue file, never from the address, and there is no price among them, because a chat keeps its copy. A new page needs its title there too.
