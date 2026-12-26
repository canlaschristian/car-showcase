# Performance

What the site may cost, and what it does cost. Every measurement goes here, with its date, commit, device, level and numbers. [Testing](testing.md#measuring) names the programs that measure.

## The budget

Every visual effect stays inside it. Measure before and after.

**Frames.** What falls behind the last column has to change before it goes online.

| Device | Level | Goal | Not acceptable |
|---|---|---|---|
| Desktop with graphics card, 1080p | High | No frame longer than 16.7 ms | Below 60 frames a second |
| Mid-range laptop, 1080p | High or Medium | 60 frames a second | Below 45 |
| Mid-range phone | Medium or Low | 45 frames a second | Below 30 |

**A view** takes at most 260 draw calls and 500,000 triangles on High, and 200 and 400,000 on Medium on a device that is touched. The one with the most draw calls is the street, and the one with the most triangles the hall ([Tours](#tours)).

**Files**

| File | Size | Triangles | Draw calls |
|---|---|---|---|
| `hero.glb` | 4.1 MB | 155,000 | 45 |
| `lite.glb` | 2.4 MB | 85,000 | 45 |
| `far.glb` | 0.6 MB | 32,000 | 18 |
| Each rim | 0.4 MB | 12,000 | 2 |
| `hall.glb` with its pictures of light | 0.8 MB | 20,000 as drawn | 30 once the lamps are one mesh |
| Program and page, compressed | 0.5 MB | | |
| Still picture of the street or the hall | 45 kB, 30 kB for an upright phone | | |
| Still picture of a car | 60 kB | | |

A file of a car holds at most 12 pictures.

**The whole page:** 4.5 MB for the first view, with the hall, five `far` cars, the program and the typeface, and 26 MB after visiting every car.

**A choice** starts to change the car within 100 ms of the click. Rims that come for the first time may take a second ([numbers](#choices)).

**The first wait**, on a first visit to the street ([numbers](#loading)):

| Line | Still picture of the street | 3D street |
|---|---|---|
| Computer, 40 Mbit/s | 0.5 s | 1.5 s |
| Phone, 9 Mbit/s and 85 ms, processor twice slower | 0.5 s | 3.5 s |
| Phone, 1.6 Mbit/s and 150 ms, processor four times slower | 1 s | 10 s |

On that slowest line every file of the hall's first picture is there after 16 s. The weekly check measures it on the live site ([how the limit came about](#files)).

`check-models.mjs`, `weight.spec.ts` and the weekly check fail when a file, the page or the wait goes over its limit. The frames need [a graphics card](#how-to-measure), so nobody checks them but you.

## How to measure

**The whole tour**, since milestone 10:

1. Open <https://longhall.dev/?bench>, or add `&quality=low` for Low. On a computer, make the window fill the screen (F11) and leave the mouse still. On a phone, do not touch the screen.
2. It leads through the showroom by itself for about a minute: the street, the opening, the page and every view of every car, and the hall again. It stays a second at each stop once the camera stands and every detailed model there has come.
3. At the end it shows a report. **Copy** puts it on the clipboard, and **Again on High**, **Medium** or **Low** plays it once more in a page that opens anew.

`node e2e/measure-bench.mjs [site] [level]` does the same in Edge and prints the report. What it says, for each part of the tour and for all of it:

- **median**: half of the frames took less.
- **5%**: where the slowest 5% begin. 19 of 20 frames took less.
- **worst**: the slowest frame.
- **late**: how many frames took one and a half times the median or longer. The screen showed the picture before them once more.
- **While a car loads**: only the frames in which a detailed model was on its way or was drawn for the first time.
- **Slowest frames**: the five longest one by one, each with its stop and how long after setting off for it the frame began. What a page costs that opens shows at 0.0 s, and what the camera meets on its way later.
- **First words**: how long after the start of the visit the first text of the page showed, which on the street is the headline, and how much had come over the line by then. For the time of a first visit, open the address in a private tab: a browser that has the page already loads almost nothing.
- **Hall shown**: when the first 3D picture was on the canvas, and how much of that came after the last file it needs, while the browser got everything ready for the graphics card. A test tool that asks for the largest picture of a page does not see it, because a canvas does not count there. The engine writes both moments into the browser's own clock (`performance.mark`), under the names in `MARKS` of `contract.ts`. For the first of them there is [a limit on a slow line](#files).

The frames behind the loading screen do not count, and neither does the time in a hidden tab.

**One place**, as in every milestone before:

1. Open the hall with `?perf` at the end of the address, for example <https://longhall.dev/hall?perf>. Add `&quality=low` to start on Low. A panel at the top right shows what the frames of the last second cost. With `?perf` the hall is drawn frame after frame, also when nothing moves, so that there is something to measure.
2. On a computer, make the window fill the screen (F11) and leave the mouse still.
3. Wait five seconds in the doorway, and write down the four values. Then choose **Front** under the car and do the same there.
4. Switch the level in the panel, and measure both places again.

What the panel shows:

- **Frame**: the middle frame time of the last second, and the slowest. A screen that shows 60 frames a second gives about 16.7 ms even when the computer could do more. The slowest frame is what the goal of the desktop is about. A frame that misses its turn takes twice the screen's time, 33.3 ms at 60 frames a second, so a slowest frame of 16.8 ms on such a screen is its own time plus a little measuring noise.
- **Graphics**: how long the graphics card worked on a frame. Many phones, and the browser of the tests, cannot measure it. The panel then says "not available", and the cell here stays empty.
- **Draw calls** and **triangles**: everything the last frame drew, in all its passes.

A phone shows the panel on its own screen. To see its messages as well, connect it by USB and open `chrome://inspect` in Chrome on the computer.

## Files

Made by `assets/pipeline/build-car.mjs`. The last column is [the budget](#the-budget).

| Date | File | Size | Triangles | Draw calls | Budget |
|---|---|---|---|---|---|
| 2026-12-18 | `stand-in/v1/hero.glb` | 2.25 MB | 150,789 | 40 | 4.1 MB, 155,000, 45 |
| 2026-12-18 | `stand-in/v1/lite.glb` | 1.45 MB | 82,142 | 40 | 2.4 MB, 85,000, 45 |
| 2026-12-18 | `stand-in/v1/far.glb` | 0.41 MB | 30,220 | 15 | 0.6 MB, 32,000, 18 |
| 2026-12-20 | `hall/v2/hall.glb` and `hall/v2/light.webp` | 0.58 + 0.12 = 0.70 MB | 13,971 as drawn | 27 once the 44 lamps are one mesh (70 in the file) | 0.8 MB, 20,000, 30 |
| 2026-12-20 | `hall/v3/hall.glb`, `light.webp` and `walls.webp` | 0.58 + 0.12 + 0.05 = 0.76 MB | 13,971 as drawn | 27 once the 44 lamps are one mesh (70 in the file) | 0.8 MB, 20,000, 30 |
| 2026-12-20 | `porsche-911-turbo-1975/v1/hero.glb` | 2.01 MB | 151,355 | 19 | 4.1 MB, 155,000, 45 |
| 2026-12-20 | `porsche-911-turbo-1975/v1/lite.glb` | 1.05 MB | 81,563 | 19 | 2.4 MB, 85,000, 45 |
| 2026-12-20 | `porsche-911-turbo-1975/v1/far.glb` | 0.33 MB | 31,055 | 13 | 0.6 MB, 32,000, 18 |
| 2026-12-21 | `bmw-m3-1986/v1/hero.glb` | 1.49 MB | 114,455 | 18 | 4.1 MB, 155,000, 45 |
| 2026-12-21 | `bmw-m3-1986/v1/lite.glb` | 1.01 MB | 79,999 | 18 | 2.4 MB, 85,000, 45 |
| 2026-12-21 | `bmw-m3-1986/v1/far.glb` | 0.34 MB | 30,000 | 12 | 0.6 MB, 32,000, 18 |
| 2026-12-23 | `mazda-rx7-1992/v1/hero.glb` | 1.38 MB | 149,998 | 20 | 4.1 MB, 155,000, 45 |
| 2026-12-23 | `mazda-rx7-1992/v1/lite.glb` | 0.80 MB | 79,997 | 20 | 2.4 MB, 85,000, 45 |
| 2026-12-23 | `mazda-rx7-1992/v1/far.glb` | 0.27 MB | 29,996 | 14 | 0.6 MB, 32,000, 18 |
| 2026-12-23 | `audi-r8-2015/v1/hero.glb` | 1.41 MB | 149,985 | 22 | 4.1 MB, 155,000, 45 |
| 2026-12-23 | `audi-r8-2015/v1/lite.glb` | 0.84 MB | 82,357 | 22 | 2.4 MB, 85,000, 45 |
| 2026-12-23 | `audi-r8-2015/v1/far.glb` | 0.28 MB | 29,992 | 16 | 0.6 MB, 32,000, 18 |
| 2026-12-23 | `lancia-delta-integrale-1993/v1/hero.glb` | 1.36 MB | 115,977 | 20 | 4.1 MB, 155,000, 45 |
| 2026-12-23 | `lancia-delta-integrale-1993/v1/lite.glb` | 0.87 MB | 79,995 | 20 | 2.4 MB, 85,000, 45 |
| 2026-12-23 | `lancia-delta-integrale-1993/v1/far.glb` | 0.27 MB | 29,998 | 14 | 0.6 MB, 32,000, 18 |
| 2026-12-24 | `porsche-911-turbo-1975/v2/hero.glb` | 2.00 MB | 149,999 | 19 | 4.1 MB, 155,000, 45 |
| 2026-12-24 | `porsche-911-turbo-1975/v2/lite.glb` | 1.04 MB | 79,999 | 19 | 2.4 MB, 85,000, 45 |
| 2026-12-24 | `porsche-911-turbo-1975/v2/far.glb` | 0.32 MB | 29,990 | 13 | 0.6 MB, 32,000, 18 |
| 2026-12-22 | `rims/mesh/v1/rim.glb` | 0.13 MB | 3,840 | 1 | 0.4 MB, 12,000, 2 |
| 2026-12-22 | `rims/turbo/v1/rim.glb` | 0.12 MB | 8,196 | 1 | 0.4 MB, 12,000, 2 |

Since milestone 5 the hall also loads one file of the typeface, for the names on the light walls: `mona-sans-latin-wdth-normal.woff2`, 98,124 bytes (0.10 MB) of the first view's 4.5 MB. Since milestone 7 it is the typeface of the whole page. Measured on 2026-12-22 in Chromium: each page loads this file and no other font, as long as its letters are Latin, and a browser keeps it for a year. A frame costs the same as before, because the wall's picture keeps its size and is drawn once.

**What a visitor downloads**, added up on 2026-12-26 with packed models (`86c71de`) by the browser test `weight.spec.ts`, which fails above the budget. It compresses the code with gzip, and Cloudflare sends about as much: at `25f8c10` it was 0.35 MB with gzip and Brotli, and 0.36 MB with zstd, which Edge asks for. The first view is the street and the hall behind it with its five cars. Since `57f89bc` its first 3D picture does not wait for the cars, and needs 1.16 MB: the hall, the code, the still picture that shows before it, and the typeface. The detailed models of the first two cars follow while the visitor looks at it, 2.77 MB on High and 1.60 MB on Low.

| | Hall | Five `far` cars | Code, page and still picture | Typeface | Detailed models | Together | Budget |
|---|---|---|---|---|---|---|---|
| First view | 0.62 MB | 1.08 MB | 0.44 MB | 0.10 MB | | 2.24 MB | 4.5 MB |
| Every car visited, High | 0.62 MB | 1.08 MB | 0.44 MB | 0.10 MB | 6.08 MB | 8.32 MB | 26 MB |
| Every car visited, Medium on a phone, or Low | 0.62 MB | 1.08 MB | 0.44 MB | 0.10 MB | 3.59 MB | 5.83 MB | 26 MB |

Do not measure this on `ng serve`, also not with the production configuration: it writes its source maps into the code, which then looks three times as large, and it has no packed models.

**Packed models.** Until 2026-12-24 the models came as `build-car.mjs` writes them, and the three sums were 2.68, 10.31 and 7.24 MB (`b2e6ed4`), and 2.15, 8.23 and 5.74 MB with packed ones (`199b815`). The build packs each with gzip, which makes all 18 of them 11.38 MB instead of 14.49. How long the street took to show, in Edge without a window on the desktop, as an iPhone 14 with an empty profile, on 2026-12-25 (`199b815`):

| Line | Processor | Plain | Packed |
|---|---|---|---|
| 1.6 Mbit/s and 150 ms | As it is | 20.2 s | 17.1 s |
| 9 Mbit/s and 60 ms | As it is | 4.2 s | 3.8 s |
| 9 Mbit/s and 60 ms | Four times slower | 5.8 s | 5.3 s |
| 50 Mbit/s and 20 ms | Four times slower | 3.1 s | 3.0 s |

Unpacking has a price: with the processor four times slower, 20 ms for the detailed Porsche in all. The browser unpacks each part that it is given in one go, and it brings a file that it has kept in one or two large parts, so that held the page for 23 ms. In pieces of 128 KB, with a pause after each, the longest hold is 8 ms, and it was 18 ms with the plain file. `measure-moves.mjs --late` counted as many late frames as before, 16 to 18 in seven moves.

**The limit on a slow line.** Every Monday `e2e/live.ts` opens the live hall on a line of 1.6 Mbit/s and 150 ms, and fails when the last file of its first picture is there later than after 16 s. It does not look at the picture itself: GitHub's machines have no graphics card, so that would tell how fast their processor is. Measured on 2026-12-25 (`dc47d6c`) in Chromium, which draws on the processor of the desktop:

| What comes over the line | Processor | Size | All files there after |
|---|---|---|---|
| The hall as it is, on Low | As it is | 2.16 MB | 12.1 s |
| The same | Four times slower | 2.16 MB | 13.1 to 13.3 s |
| One car with its detailed model in place of the light one | As it is | 2.75 MB | 14.7 to 14.8 s |
| Two such cars | As it is | 3.29 MB | 17.4 to 18.0 s |

The line alone needs 10.8 s for 2.16 MB, and 14.4 s for a third more. Five ways there and back and the unpacking come on top, 1.3 s here and up to 2.5 s with the slower processor. So the limit is 16 s: the first picture may grow by about a third before the check says so.

## Tours

Since milestone 10 one address plays the same tour on every device ([how](#how-to-measure)): the street, the opening, every view of each of the five cars, and the hall again. Each car had five views in the lines up to `a75db61`, and has a sixth since then, the close one of its wheels, so later tours take about ten seconds longer. Their last stop is the hall before the Lancia, because the hall opens at the car that the visitor comes from. In the lines up to `a75db61` it is the doorway, with all five cars in the picture. The lines of `25f8c10` show the site as it was before milestone 10, with only the tour added.

| Date | Commit | Device | Level, picture | Median | Slowest 5% from | Worst | Late | Frames a second | While a car loads: worst, late |
|---|---|---|---|---|---|---|---|---|---|
| 2026-12-24 | `25f8c10`, live site | iPhone 14, Brave, upright, battery 33% | High, 780 × 1334 | 17 ms | 21 ms | 133 ms | 140 of 3,551 | 53.2 | 57 ms, 30 |
| 2026-12-24 | `25f8c10`, live site | iPhone 14, Brave, upright | Low, 390 × 667 | 17 ms | 19 ms | 141 ms | 95 of 3,672 | 55.1 | 37 ms, 6 |
| 2026-12-24 | `25f8c10` | Desktop | High, 1920 × 1080 | 5.6 ms | 5.6 ms | 16.6 ms | 5 of 11,411 | 179.9 | 11.2 ms, 1 |
| 2026-12-24 | `25f8c10` | Desktop | Low, 1264 × 711 | 5.6 ms | 5.6 ms | 11.2 ms | 5 of 11,373 | 179.9 | 5.7 ms, 0 |
| 2026-12-24 | `b2e6ed4` | Desktop | High, 1920 × 1080 | 5.6 ms | 5.6 ms | 16.6 ms | 5 of 11,407 | 179.9 | 5.8 ms, 0 |
| 2026-12-24 | `b2e6ed4` | Desktop | Medium, 1632 × 918 | 5.6 ms | 5.6 ms | 16.6 ms | 3 of 11,419 | 179.9 | 5.7 ms, 0 |
| 2026-12-24 | `b2e6ed4` | Desktop | Low, 1264 × 711 | 5.6 ms | 5.6 ms | 16.6 ms | 2 of 11,391 | 180.0 | 5.8 ms, 0 |
| 2026-12-24 | `fe7f599`, live site, over Wi-Fi | iPhone 14, Brave, upright, battery above 50% | Medium, 585 × 1000 | 17 ms | 19 ms | 132 ms | 85 of 3,840 | 55.4 | 38 ms, 5 |
| 2026-12-24 | `fe7f599`, live site, over LTE | iPhone 14, Brave, upright, ten minutes later | Medium, 585 × 1000 | 17 ms | 17 ms | 109 ms | 66 of 4,921 | 58.2 | 95 ms, 11 |
| 2026-12-26 | `a75db61`, live site | Desktop | High, 1920 × 1080 | 5.6 ms | 5.7 ms | 33.3 ms | 9 of 11,711 | 179.8 | 5.7 ms, 0 |
| 2026-12-26 | `a75db61`, live site | Desktop | Low, 1264 × 711 | 5.6 ms | 5.7 ms | 22.1 ms | 6 of 11,486 | 179.9 | 5.8 ms, 0 |
| 2026-12-26 | `286a1b7` | Desktop | High, 1920 × 1080 | 5.6 ms | 5.7 ms | 27.7 ms | 31 of 13,801 | 179.4 | 11.0 ms, 1 |
| 2026-12-26 | `286a1b7` | Desktop | Medium, 1632 × 918 | 5.6 ms | 5.7 ms | 27.7 ms | 33 of 13,799 | 179.4 | 5.7 ms, 0 |
| 2026-12-26 | `286a1b7` | Desktop | Low, 1264 × 711 | 5.6 ms | 5.7 ms | 27.7 ms | 28 of 13,727 | 179.4 | 5.7 ms, 0 |

Desktop: AMD Radeon RX 9060 XT, Edge 159 over the whole screen, 1920 × 1080 at 179 Hz, with nothing else on the graphics card. The heaviest place by draw calls is the street, with 143 on High and Medium and 128 on Low. By triangles it is the hall, with 497,032 on High and Medium and 320,949 on Low. In the tours of `286a1b7` it is the street too, with 374,146 and 268,145: they do not come back to the doorway, where all five cars are in the picture.

**The desktop** met its goal in milestone 10: no frame took longer than 16.7 ms, neither in these tours nor in the three of `83f523e`, a few commits earlier. The longest one of a tour comes with the first *Configure* of a visit, as [milestone 7 found](#the-first-way-to-the-options), when the camera stands still.

**The site of today misses that goal at a few moments, and nothing moves in the picture at any of them.** The live site was played twice on High, `286a1b7` three times, the rest once. The table has the middle one of the three tours; in the other two the worst frame took 22.2 and 33.3 ms. These moments are:

- **The street, 0.3 to 0.6 s after it appears:** 22 to 28 ms, for the shadows of the cars. The engine keeps this work for a camera that stands. Up to `a75db61` it lay behind the loading screen, and the street came later for it.
- **The first press on a car:** 22 to 33 ms, before the camera sets off, and 11 to 17 ms on the live site. The page of a car holds more than its card did, and the browser builds it for the first time: about 19 ms of that is the page's own program, and 13 ms the layout. The way on to the next car takes 11 ms.
- **The first press on *Open the hall* and on *Options*:** 17 to 22 ms and 17 to 28 ms, for the same reason. On the live site *Options* took 22 to 33 ms ([more](#the-first-way-to-the-options)).

No tour meets the longest frame that is left. When the light of the hall does not come at first and comes after *Try again*, its first picture takes 139 to 167 ms, also while the visitor walks (three visits on High, at `4720499`). A file has to fail for that, so nothing gets it ready.

The first tours of the new look, at `e656f6d`, had a worst frame of 38.8 to 44.5 ms, as the street appeared. A trace of the browser named two programs that the graphics card needed then for the first time. One is for a whole picture that fades, as the still picture does when it goes: it is made while the hall loads since `7eb0d19`, because the still picture lets a hundredth through from the start. The other is for the letters on a flat canvas: since `286a1b7` the processor draws the names on the light walls.

The last column of [the budget](#the-budget) is far away. What the frames do while the camera travels is in [Moves](#moves).

These tours ran in a normal window of Edge with a new and empty profile. In the kind of window that Playwright usually opens, with `newContext()`, one frame of each tour took 28 to 33 ms, before milestone 10 as after it: on the flight to the Lancia, 0.4 s after setting off. No visitor sees that, but it took a while to find, so here is why. The counter on the card of a car rolls its power into place on three strips of digits. The last strip is 1,440 pixels high, and Edge cuts such a strip into two pieces. Only the 215 PS of the Lancia turn it so far that the cut passes through the window of the wheel, and a cut that moves between two pixels needs a shader that Edge had not used yet. The frame came in 6 of 6 flights in Playwright's kind of window, and there no more once the Lancia had 210 PS. It came in none of 10 flights in a normal window, seven of them with a new and empty profile, and in none of 3 in a private one (InPrivate).

**The iPhone** meets its goal of 45 frames a second, before milestone 10 on High and Low, and since then on Medium, where it starts now. At rest it shows the 60 of its screen. What brings the average down to 53 to 58 are single long frames, 1 to 4 in 100. Before milestone 10 they were as long on Low as on High, so it is not the picture's pixels. They come at two moments, both while the camera stands:

- **At a tap that changes the page or the view**, before the camera sets off: up to 132 ms. The next paragraph says why.
- **After a flight to another car or back to the hall**: 90 to 95 ms, 1.7 to 2.0 s after setting off. The flight takes 1.0 to 1.2 s, and the light walls come to rest 0.8 s after it. Then the engine makes all six [pictures of light](#light-pictures) again, one in every second frame. What is left of them when the next move begins waits until that has landed, and one such frame came 1.0 s after *Configure*, whose move takes 0.8 s. So one picture of light seems to cost this phone about 0.09 s. The times fit, but the phone cannot name the cause itself. Nothing moves in the picture then, so it does not show, unless the visitor turns the car just then.

Edge with the processor slowed down four times also holds the picture at a tap: 0.1 s at the first way to a car, and 0.15 s at the first *Configure*. The browser builds the new page in that time: a third to half of it goes into the layout, and most of the rest into the page's own program. Until `b9857c7` the camera made up for that time in one step and went 29% of its way to the car at once. Now each of the first two frames of a move brings it on by 17 ms at most, whatever the frame took, so it sets off with 5%. Later in a move a single late frame brings it on by 0.1 s at most.

**No laptop** has been measured, in this milestone as in those before. So whether one holds 60 frames a second on High or Medium is not known. The rule that goes down a level when the frames are slow ([ADR 20](adr/0020-three-quality-levels-chosen-by-the-frames.md)) was tried in a browser without a graphics card, and in a test that plays a laptop which needs 30 ms on High.

**One limit does not fit a computer on Medium:** section 3.6 allowed 400,000 triangles there. A device that is touched draws 320,949 at most on Medium, because it gets the lighter models of the cars. A computer keeps the finest ones on Medium and draws 497,032, as on High. So the limit of High holds for it now. The step from High to Medium saves pixels, which are what a slow graphics card lacks first, and Low saves the triangles too.

## Loading

How long somebody waits on a first visit, with nothing of the page in the browser yet: `node e2e/measure-loading.mjs [site] [address ...]` opens each address three times on three lines, in Edge on the graphics card, and prints the middle visit with the fastest and the slowest. *First picture* is the first thing on the screen, *files here* the moment when everything has come that the first 3D picture needs. Times in seconds, with the built page and its real Worker on this computer:

| Date | Commit | Address | Line | First picture | First words | Files here | 3D picture |
|---|---|---|---|---|---|---|---|
| 2026-12-25 | `b6dcf9b`, before | `/` | Computer, 40 Mbit/s | 0.25 | 0.25 | 1.05 | 1.35 |
| 2026-12-25 | `b6dcf9b`, before | `/` | Phone, 9 Mbit/s | 0.60 | 0.59 | 3.19 | 3.71 |
| 2026-12-25 | `b6dcf9b`, before | `/` | Phone, 1.6 Mbit/s | 1.97 | 2.02 | 13.42 | 14.55 |
| 2026-12-25 | `b6dcf9b`, before | `/cars/audi-r8-2015/configure` | Computer, 40 Mbit/s | 0.25 | 0.31 | 1.10 | 1.38 |
| 2026-12-25 | `b6dcf9b`, before | `/cars/audi-r8-2015/configure` | Phone, 9 Mbit/s | 0.54 | 0.72 | 3.32 | 3.85 |
| 2026-12-25 | `b6dcf9b`, before | `/cars/audi-r8-2015/configure` | Phone, 1.6 Mbit/s | 1.81 | 2.20 | 13.40 | 14.47 |
| 2026-12-25 | after | `/` | Computer, 40 Mbit/s | 0.21 | 0.31 | 0.99 | 1.03 |
| 2026-12-25 | after | `/` | Phone, 9 Mbit/s | 0.31 | 0.64 | 2.33 | 2.44 |
| 2026-12-25 | after | `/` | Phone, 1.6 Mbit/s | 0.54 | 2.24 | 7.93 | 8.13 |
| 2026-12-25 | after | `/cars/audi-r8-2015/configure` | Computer, 40 Mbit/s | 0.22 | 0.27 | 0.86 | 0.96 |
| 2026-12-25 | after | `/cars/audi-r8-2015/configure` | Phone, 9 Mbit/s | 0.55 | 0.73 | 2.48 | 2.66 |
| 2026-12-25 | after | `/cars/audi-r8-2015/configure` | Phone, 1.6 Mbit/s | 1.86 | 2.21 | 9.04 | 9.61 |

*After* is the commit that brings this table. Three changes make the difference:

- **The first picture waits only for what it shows** ([ADR 19](adr/0019-detailed-models-for-the-nearest-cars-prepared-in-pieces.md)): on the street the hall alone, so 1.2 MB come before it in place of 2.2 MB with all five cars, and on the page of a car that car. The hall itself shows all five from its doorway, so `/hall` takes as long as before: 14.2 s on the slowest line.
- **The shaders that need no file are made while the files come,** and not one after another at the end. From the last file to the 3D picture of the street it took 0.30 to 1.13 s, and now 0.04 to 0.20 s.
- **The street has a still picture of itself** in `index.html`, 43 kB, and 28 kB for an upright phone. It is there after 0.5 s on the slowest line. The first words come 0.2 s later there, because they share the line with it.

**Since 26 December 2026 the hall and every car have a still picture too** ([ADR 24](adr/0024-a-still-picture-until-the-3d-picture-is-complete.md)). The same visits, on the last commit before it, `872e266`, and on the one that brings this table. *Complete* is the moment when the still picture has gone, because the detailed car stands before its lit wall:

| Address | Line | First picture | 3D picture | Complete |
|---|---|---|---|---|
| `/hall` | Computer, 40 Mbit/s | 0.31, now 0.16 | 1.42, now 1.22 | 2.54 |
| `/hall` | Phone, 9 Mbit/s | 0.74, now 0.32 | 3.70, now 3.65 | 4.97 |
| `/hall` | Phone, 1.6 Mbit/s | 2.28, now 0.49 | 14.23, now 14.12 | 18.89 |
| `/cars/audi-r8-2015/configure` | Computer, 40 Mbit/s | 0.26, now 0.16 | 0.96, now 0.90 | 2.23 |
| `/cars/audi-r8-2015/configure` | Phone, 9 Mbit/s | 0.66, now 0.28 | 2.55, now 2.49 | 4.01 |
| `/cars/audi-r8-2015/configure` | Phone, 1.6 Mbit/s | 2.13, now 0.47 | 9.20, now 9.46 | 17.02 |

So there is something to see after 0.5 s at every place and on every line. The first picture before was the black page with its bar. The 3D picture comes as quickly as it did: only on the slowest line a car waits 0.26 s longer, as long as its still picture is on the way there. On that line the still picture stays 5 to 8 s after the first 3D picture could show, until the detailed car is here. Whoever turns the car or walks on in this time gets the 3D picture at once. The street is as it was, in three rounds in turns.

**The whole new look** came after that: the bar, the panel, the closer views and the light around a car. Three addresses on the same lines at `e656f6d`, on the same day:

| Address | Line | First picture | First words | Files here | 3D picture | Complete |
|---|---|---|---|---|---|---|
| `/` | Computer, 40 Mbit/s | 0.18 | 0.29 | 0.77 | 0.80 | 1.03 |
| `/` | Phone, 9 Mbit/s | 0.31 | 0.74 | 2.12 | 2.18 | 2.41 |
| `/` | Phone, 1.6 Mbit/s | 0.50 | 2.37 | 7.78 | 7.90 | 8.15 |
| `/hall` | Computer, 40 Mbit/s | 0.17 | 0.28 | 0.97 | 1.23 | 2.55 |
| `/hall` | Phone, 9 Mbit/s | 0.32 | 0.73 | 3.11 | 3.60 | 4.93 |
| `/hall` | Phone, 1.6 Mbit/s | 0.49 | 2.36 | 13.22 | 14.14 | 18.91 |
| `/cars/porsche-911-turbo-1975` | Computer, 40 Mbit/s | 0.18 | 0.34 | 0.85 | 0.97 | 2.30 |
| `/cars/porsche-911-turbo-1975` | Phone, 9 Mbit/s | 0.31 | 0.90 | 2.50 | 2.68 | 4.24 |
| `/cars/porsche-911-turbo-1975` | Phone, 1.6 Mbit/s | 0.50 | 2.75 | 9.36 | 9.71 | 17.87 |

At `7eb0d19` all of these times came out the same again, within 0.05 s.

In two of 16 visits to `/hall` on the slowest line, one after the other and while other programs kept this computer busy, everything came 4 s later. In the 13 visits after them it did not happen again. That is as long as the page waits for its unpacking thread before it does the work itself, so the thread probably got no turn on the busy processor.

## First words and Lighthouse

The first words of the street are its headline, *Walk in, pick a car, make it yours.* They need only the page's own code and its typeface. The 3D engine, the hall and the cars come after them. On the phone over 4G they should show within 2.5 s. An iPhone 14 needed 0.5 s over LTE, in a new private tab that had no file of the page yet, and as long over Wi-Fi. The slower lines are played by Edge, with the code as small as Cloudflare makes it:

| Date | Commit | Device | Line | First words after |
|---|---|---|---|---|
| 2026-12-24 | `83f523e` | Edge on the desktop, as an iPhone 14, with the processor four times slower | 1.6 Mbit/s and 150 ms, the slow 4G of Lighthouse | 1.8 to 1.9 s |
| 2026-12-24 | `83f523e` | The same, with the processor twice slower | 9 Mbit/s and 85 ms | 0.5 s |
| 2026-12-24 | `fe7f599`, live site | iPhone 14, Brave | LTE | 0.5 s |
| 2026-12-24 | `fe7f599`, live site | iPhone 14, Brave | Wi-Fi | 0.5 s |

Lighthouse 13.6 from the developer tools of Edge 159, on the built page with its real Worker on this computer, or on the live site where the row says so:

| Date | Commit | Pages | Accessibility | Best practices | SEO |
|---|---|---|---|---|---|
| 2026-12-24 | `83f523e` | The street, the hall, a car, its configurator, the Credits page and an unknown address, each as a phone and as a desktop | 100 | 100 | 100 |
| 2026-12-24 | `fe7f599`, live site | The same twelve | 100 | 100 | 100 |
| 2026-12-24 | `f5cf07d`, live site | The same twelve, and the About page in both ways | 100 | 100 | 100 |
| 2026-12-26 | `4720499` | The street, the hall, a car, its options, *How it works*, *Change a row* and Credits, each in both ways | 100 | 100 | 100 |
| 2026-12-26 | `4720499` | An unknown address, in both ways | 100 | 96 | 92 |

The unknown address loses its points for the status 404, which it answers with since 25 December 2026 ([hosting](hosting.md#what-the-worker-does)). Search engines need it, so that they leave such an address out.

Lighthouse sees only what a program can see. What a screen reader says, a person has to try.

## Words over the picture

Words need a contrast of 4.5:1 with what lies behind them, and large ones 3:1 ([WCAG 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum)). Lighthouse and axe work that out from the styles, so they cannot say anything about words over the 3D picture, and leave them out without a mark. The browser tests look at the pixels instead (`e2e/contrast.ts`): they take the letters away, make the 3D picture white and then black, and compare every pixel behind the letters with their colour. So a word also stands out from a wall that is only a new row in the database. `contrast.spec.ts` does it on seven pages in twelve windows, from 195 × 332 to 2560 × 1300, and every test that asks axe does it too, for the words that axe could not decide.

That found one line. The last line of the page lay on the floor of the hall, without a ground of its own, and there a white car or the light around it can be brighter than its letters. Since then the picture gets dark towards its lower edge. The lowest contrast of that line on the real picture, over all five cars in white before a white wall, in their six views, in four windows from 1024 × 700 to 2560 × 1080, on High and on Low:

| Date | Commit | Lowest contrast | Pictures below 4.5:1 |
|---|---|---|---|
| 2026-12-26 | `02897c9` | 1.99:1, the BMW's wheels in the widest window | 78 of 240 |
| 2026-12-26 | The next one, with the shade | 7.96:1, at the same place | None |

## Frames

| Date | Commit | Device | Screen | Level | Place | Frame, middle and slowest | Graphics | Draw calls | Triangles |
|---|---|---|---|---|---|---|---|---|---|
| 2026-12-18 | `f7955b1` | Desktop, AMD Radeon RX 9060 XT | 1920 × 1080, 60 Hz | High | Doorway | 16.7 / 16.8 ms | 3.1 ms | 86 | 190,359 |
| 2026-12-18 | `f7955b1` | Desktop, AMD Radeon RX 9060 XT | 1920 × 1080, 60 Hz | High | Front | 16.7 / 16.8 ms | 3.1 ms | 84 | 190,355 |
| 2026-12-18 | `f7955b1` | Desktop, AMD Radeon RX 9060 XT, Brave 159 | 1920 × 1080, 180 Hz | High | Doorway | 5.6 / 5.7 ms | 2.2 ms | 86 | 190,359 |
| 2026-12-18 | `f7955b1` | Desktop, AMD Radeon RX 9060 XT, Brave 159 | 1920 × 1080, 180 Hz | High | Front | 5.6 / 5.7 ms | 2.7 ms | 84 | 190,355 |
| 2026-12-18 | `f7955b1` | Desktop, AMD Radeon RX 9060 XT, Brave 159 | 1920 × 1080, 180 Hz | Low | Doorway | 5.6 / 5.7 ms | 2.2 ms | 52 | 87,791 |
| 2026-12-18 | `f7955b1` | Desktop, AMD Radeon RX 9060 XT, Brave 159 | 1920 × 1080, 180 Hz | Low | Front | 5.6 / 5.7 ms | 2.3 ms | 51 | 87,789 |
| 2026-12-18 | `f7955b1` | iPhone 14, Brave, Low Power Mode on | Upright, 60 Hz | High | Doorway | 33.0 / 35.0 ms | | 75 | 164,221 |
| 2026-12-18 | `f7955b1` | iPhone 14, Brave, Low Power Mode on | Upright, 60 Hz | High | Front | 33.0 / 36.0 ms | | 81 | 188,715 |
| 2026-12-18 | `f7955b1` | iPhone 14, Brave, Low Power Mode on | Upright, 60 Hz | Low | Doorway | 33.0 / 34.0 ms | | 41 | 73,280 |
| 2026-12-18 | `f7955b1` | iPhone 14, Brave, Low Power Mode on | Upright, 60 Hz | Low | Front | 33.0 / 35.0 ms | | 49 | 86,914 |
| 2026-12-18 | `f7955b1` | iPhone 14, Brave, Low Power Mode off | Upright, 60 Hz | High | Doorway | 33.0 / 38.0 ms | | 75 | 164,221 |
| 2026-12-18 | `f7955b1` | iPhone 14, Brave, Low Power Mode off | Upright, 60 Hz | High | Front | 33.0 / 36.0 ms | | 81 | 188,715 |
| 2026-12-18 | `f7955b1` | iPhone 14, Brave, Low Power Mode off | Upright, 60 Hz | Low | Doorway | 33.0 / 43.0 ms | | 41 | 73,280 |
| 2026-12-18 | `f7955b1` | iPhone 14, Brave, Low Power Mode off | Upright, 60 Hz | Low | Front | 33.0 / 34.0 ms | | 49 | 86,914 |
| 2026-12-20 | `3f145ed` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Doorway | 5.6 / 5.7 ms | 1.0 ms | 81 | 172,458 |
| 2026-12-20 | `3f145ed` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Front | 5.6 / 5.7 ms | 1.0 ms | 74 | 172,000 |
| 2026-12-20 | `3f145ed` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Doorway | 5.6 / 5.7 ms | 0.3 ms | 66 | 100,561 |
| 2026-12-20 | `3f145ed` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Front | 5.6 / 5.7 ms | 0.9 ms | 59 | 100,103 |
| 2026-12-20 | `4c2edcc` | iPhone 14, Brave, Low Power Mode on | Upright, 60 Hz | High | Doorway | 33.0 / 34.0 ms | | 70 | 146,320 |
| 2026-12-20 | `4c2edcc` | iPhone 14, Brave, Low Power Mode on | Upright, 60 Hz | High | Front | 33.0 / 35.0 ms | | 73 | 170,362 |
| 2026-12-20 | `4c2edcc` | iPhone 14, Brave, Low Power Mode on | Upright, 60 Hz | High | Outside | 33.0 / 35.0 ms | | 86 | 172,648 |
| 2026-12-20 | `4c2edcc` | iPhone 14, Brave, Low Power Mode on | Upright, 60 Hz | Low | Doorway | 33.0 / 35.0 ms | | 55 | 86,050 |
| 2026-12-20 | `4c2edcc` | iPhone 14, Brave, Low Power Mode on | Upright, 60 Hz | Low | Front | 33.0 / 35.0 ms | | 58 | 99,229 |
| 2026-12-20 | `4c2edcc` | iPhone 14, Brave, Low Power Mode on | Upright, 60 Hz | Low | Outside | 33.0 / 34.0 ms | | 71 | 100,751 |
| 2026-12-20 | `43e8eef` on `hall/v2` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 143 Hz | High | Doorway | 7.0 / 7.6 ms | 1.2 ms | 82 | 172,460 |
| 2026-12-20 | `43e8eef` on `hall/v2` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 143 Hz | High | Front | 7.0 / 7.6 ms | 1.2 ms | 75 | 172,002 |
| 2026-12-20 | `43e8eef` on `hall/v2` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 143 Hz | Low | Doorway | 7.0 / 7.5 ms | 0.5 ms | 67 | 100,563 |
| 2026-12-20 | `43e8eef` on `hall/v2` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 143 Hz | Low | Front | 7.0 / 7.6 ms | 0.5 ms | 60 | 100,105 |
| 2026-12-20 | `43e8eef` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 143 Hz | High | Doorway | 7.0 / 7.6 ms | 1.0 ms | 82 | 172,460 |
| 2026-12-20 | `43e8eef` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 143 Hz | High | Front | 7.0 / 7.5 ms | 1.2 ms | 75 | 172,002 |
| 2026-12-20 | `43e8eef` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 143 Hz | Low | Doorway | 7.0 / 7.5 ms | 0.5 ms | 67 | 100,563 |
| 2026-12-20 | `43e8eef` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 143 Hz | Low | Front | 7.0 / 7.6 ms | 0.5 ms | 60 | 100,105 |
| 2026-12-20 | `a1c08ba` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 143 Hz | High | Doorway | 7.0 / 7.5 ms | 1.2 ms | 82 | 172,460 |
| 2026-12-20 | `a1c08ba` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 143 Hz | High | Front | 7.0 / 7.6 ms | 1.1 ms | 75 | 172,002 |
| 2026-12-20 | `a1c08ba` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 143 Hz | Low | Doorway | 7.0 / 7.5 ms | 0.5 ms | 67 | 100,563 |
| 2026-12-20 | `a1c08ba` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 143 Hz | Low | Front | 7.0 / 7.5 ms | 0.5 ms | 60 | 100,105 |
| 2026-12-20 | `01bf9f0` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 143 Hz | High | Doorway | 7.0 / 7.6 ms | 1.2 ms | 82 | 172,460 |
| 2026-12-20 | `01bf9f0` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 143 Hz | High | Front | 7.0 / 7.1 ms | 1.3 ms | 75 | 172,002 |
| 2026-12-20 | `01bf9f0` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 143 Hz | Low | Doorway | 7.0 / 7.5 ms | 0.5 ms | 67 | 100,563 |
| 2026-12-20 | `01bf9f0` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 143 Hz | Low | Front | 7.0 / 7.5 ms | 0.5 ms | 60 | 100,105 |
| 2026-12-20 | `6b372fb` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 143 Hz | High | Doorway | 7.0 / 7.8 ms | 1.2 ms | 83 | 172,660 |
| 2026-12-20 | `6b372fb` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 143 Hz | High | Front | 7.0 / 7.9 ms | 1.2 ms | 76 | 172,202 |
| 2026-12-20 | `6b372fb` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 143 Hz | Low | Doorway | 7.0 / 7.8 ms | 0.5 ms | 68 | 100,763 |
| 2026-12-20 | `6b372fb` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 143 Hz | Low | Front | 7.0 / 7.8 ms | 0.5 ms | 61 | 100,305 |
| 2026-12-20 | `ee67c02` with the stand-in | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Doorway | 5.6 / 11.2 ms | 1.0 ms | 83 | 172,660 |
| 2026-12-20 | `ee67c02` with the stand-in | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Front | 5.6 / 11.2 ms | 1.1 ms | 76 | 172,202 |
| 2026-12-20 | `ee67c02` with the stand-in | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Doorway | 5.5 / 6.4 ms | 0.4 ms | 68 | 100,763 |
| 2026-12-20 | `ee67c02` with the stand-in | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Front | 5.6 / 11.2 ms | 0.4 ms | 61 | 100,305 |
| 2026-12-20 | `f5f4e7e` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Doorway | 5.6 / 11.3 ms | 1.0 ms | 62 | 168,129 |
| 2026-12-20 | `f5f4e7e` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Front | 5.6 / 11.3 ms | 1.0 ms | 55 | 167,671 |
| 2026-12-20 | `f5f4e7e` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Doorway | 5.6 / 5.8 ms | 0.4 ms | 47 | 97,467 |
| 2026-12-20 | `f5f4e7e` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Front | 5.6 / 11.0 ms | 0.4 ms | 40 | 97,009 |
| 2026-12-20 | `e546c90` | iPhone 14, Brave, Low Power Mode off | Upright, 60 Hz | High | Doorway | 17.0 / 19.0 ms | | 59 | 152,469 |
| 2026-12-20 | `e546c90` | iPhone 14, Brave, Low Power Mode off | Upright, 60 Hz | High | Front | 17.0 / 21.0 ms | | 55 | 167,671 |
| 2026-12-20 | `e546c90` | iPhone 14, Brave, Low Power Mode off | Upright, 60 Hz | High | Outside | 17.0 / 19.0 ms | | 67 | 168,319 |
| 2026-12-20 | `e546c90` | iPhone 14, Brave, Low Power Mode off | Upright, 60 Hz | Low | Doorway | 17.0 / 29.0 ms | | 44 | 88,717 |
| 2026-12-20 | `e546c90` | iPhone 14, Brave, Low Power Mode off | Upright, 60 Hz | Low | Front | 17.0 / 20.0 ms | | 40 | 97,009 |
| 2026-12-20 | `e546c90` | iPhone 14, Brave, Low Power Mode off | Upright, 60 Hz | Low | Outside | 17.0 / 20.0 ms | | 52 | 97,657 |
| 2026-12-21 | `1051e05` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Doorway | 5.6 / 11.1 ms | 1.1 ms | 85 | 322,460 |
| 2026-12-21 | `1051e05` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Front | 5.6 / 38.8 ms | 1.0 ms | 78 | 322,002 |
| 2026-12-21 | `1051e05` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Top | 5.6 / 5.8 ms | 0.9 ms | 57 | 167,823 |
| 2026-12-21 | `1051e05` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Doorway | 5.6 / 5.8 ms | 0.8 ms | 70 | 180,712 |
| 2026-12-21 | `1051e05` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Front | 5.6 / 11.1 ms | 0.4 ms | 63 | 180,254 |
| 2026-12-21 | `1051e05` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Top | 5.6 / 9.5 ms | 0.6 ms | 42 | 97,161 |
| 2026-12-21 | `de666a0` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Doorway | 5.6 / 5.8 ms | 1.1 ms | 85 | 322,460 |
| 2026-12-21 | `de666a0` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Front | 5.6 / 11.3 ms | 1.0 ms | 78 | 322,002 |
| 2026-12-21 | `de666a0` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Top | 5.6 / 5.8 ms | 0.9 ms | 57 | 167,823 |
| 2026-12-21 | `de666a0` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Doorway | 5.6 / 5.8 ms | 0.4 ms | 70 | 180,712 |
| 2026-12-21 | `de666a0` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Front | 5.6 / 5.8 ms | 0.4 ms | 63 | 180,254 |
| 2026-12-21 | `de666a0` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Top | 5.6 / 5.8 ms | 0.3 ms | 42 | 97,161 |
| 2026-12-21 | `5df5b85` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Doorway | 5.6 / 11.1 ms | 1.0 ms | 85 | 322,460 |
| 2026-12-21 | `5df5b85` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Front | 5.6 / 5.7 ms | 2.8 ms | 78 | 322,002 |
| 2026-12-21 | `5df5b85` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Top | 5.6 / 5.7 ms | 0.9 ms | 57 | 167,823 |
| 2026-12-21 | `5df5b85` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Doorway | 5.6 / 5.7 ms | 0.4 ms | 70 | 180,712 |
| 2026-12-21 | `5df5b85` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Front | 5.6 / 5.8 ms | 0.3 ms | 63 | 180,254 |
| 2026-12-21 | `5df5b85` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Top | 5.6 / 5.8 ms | 0.3 ms | 42 | 97,161 |
| 2026-12-21 | `ac2638e` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Doorway | 5.6 / 5.8 ms | 1.0 ms | 85 | 322,460 |
| 2026-12-21 | `ac2638e` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Front | 5.6 / 5.8 ms | 1.0 ms | 78 | 322,002 |
| 2026-12-21 | `ac2638e` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Top | 5.6 / 5.7 ms | 0.8 ms | 57 | 167,823 |
| 2026-12-21 | `ac2638e` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Doorway | 5.6 / 5.7 ms | 0.4 ms | 70 | 180,712 |
| 2026-12-21 | `ac2638e` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Front | 5.6 / 5.7 ms | 0.3 ms | 63 | 180,254 |
| 2026-12-21 | `ac2638e` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Top | 5.6 / 5.7 ms | 0.3 ms | 42 | 97,161 |
| 2026-12-21 | `e18b7eb` | iPhone 14, Brave, Low Power Mode off, battery 100% | Upright, 60 Hz | High | Doorway | 33.0 / 35.0 ms | | 84 | 284,737 |
| 2026-12-21 | `e18b7eb` | iPhone 14, Brave, Low Power Mode off, battery 100% | Upright, 60 Hz | High | Front of the Porsche | 33.0 / 36.0 ms | | 56 | 167,673 |
| 2026-12-21 | `e18b7eb` | iPhone 14, Brave, Low Power Mode off, battery 100% | Upright, 60 Hz | High | Outside | 33.0 / 35.0 ms | | 89 | 284,927 |
| 2026-12-21 | `e18b7eb` | iPhone 14, Brave, Low Power Mode off, battery 100% | Upright, 60 Hz | Low | Doorway | 33.0 / 35.0 ms | | 69 | 178,986 |
| 2026-12-21 | `e18b7eb` | iPhone 14, Brave, Low Power Mode off, battery 100% | Upright, 60 Hz | Low | Front of the BMW | 33.0 / 40.0 ms | | 38 | 95,233 |
| 2026-12-21 | `e18b7eb` | iPhone 14, Brave, Low Power Mode off, battery 100% | Upright, 60 Hz | Low | Outside | 33.0 / 35.0 ms | | 74 | 179,176 |
| 2026-12-21 | `e18b7eb` | iPhone 14, Brave, Low Power Mode off, battery 99% | Upright, 60 Hz | High | Doorway | 17.0 / 19.0 ms | | 84 | 284,737 |
| 2026-12-21 | `e18b7eb` | iPhone 14, Brave, Low Power Mode off, battery 99% | Upright, 60 Hz | High | Front of the BMW | 17.0 / 19.0 ms | | 53 | 129,898 |
| 2026-12-21 | `e18b7eb` | iPhone 14, Brave, Low Power Mode off, battery 99% | Upright, 60 Hz | High | Outside | 17.0 / 20.0 ms | | 89 | 284,927 |
| 2026-12-21 | `e18b7eb` | iPhone 14, Brave, Low Power Mode off, battery 99% | Upright, 60 Hz | Low | Doorway | 17.0 / 20.0 ms | | 69 | 178,986 |
| 2026-12-21 | `e18b7eb` | iPhone 14, Brave, Low Power Mode off, battery 99% | Upright, 60 Hz | Low | Front of the BMW | 17.0 / 18.0 ms | | 38 | 95,233 |
| 2026-12-21 | `e18b7eb` | iPhone 14, Brave, Low Power Mode off, battery 99% | Upright, 60 Hz | Low | Outside | 17.0 / 18.0 ms | | 74 | 179,176 |
| 2026-12-22 | `e7222f0` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Doorway | 5.6 / 5.7 ms | 1.0 ms | 84 | 284,737 |
| 2026-12-22 | `e7222f0` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Front | 5.6 / 5.7 ms | 1.0 to 1.6 ms | 77 | 284,279 |
| 2026-12-22 | `e7222f0` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Top | 5.6 / 5.7 ms | 0.9 to 2.4 ms | 57 | 167,823 |
| 2026-12-22 | `e7222f0` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Doorway | 5.6 / 5.7 ms | 0.3 to 0.4 ms | 69 | 178,986 |
| 2026-12-22 | `e7222f0` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Front | 5.6 / 5.7 ms | 0.3 ms | 62 | 178,528 |
| 2026-12-22 | `e7222f0` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Top | 5.6 / 5.7 ms | 0.3 ms | 42 | 97,161 |
| 2026-12-22 | `dce6c1e` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Doorway | 5.6 / 5.7 ms | 1.0 to 1.5 ms | 84 | 284,737 |
| 2026-12-22 | `dce6c1e` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Front | 5.6 / 5.7 ms | 0.9 to 1.0 ms | 69 | 262,605 |
| 2026-12-22 | `dce6c1e` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Top | 5.6 / 5.7 ms | 0.9 to 2.8 ms | 57 | 167,823 |
| 2026-12-22 | `dce6c1e` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Doorway | 5.6 / 5.7 ms | 0.4 ms | 69 | 178,986 |
| 2026-12-22 | `dce6c1e` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Front | 5.6 / 5.7 to 5.8 ms | 0.3 to 2.1 ms | 54 | 161,880 |
| 2026-12-22 | `dce6c1e` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Top | 5.6 / 5.7 ms | 0.3 to 2.6 ms | 42 | 97,161 |
| 2026-12-22 | `03fbbc9` | iPhone 14, Brave, Low Power Mode off, battery 24% | Upright, 60 Hz | High | Doorway | 17.0 / 21.0 ms | | 84 | 284,737 |
| 2026-12-22 | `03fbbc9` | iPhone 14, Brave, Low Power Mode off, battery 23% | Upright, 60 Hz | High | Front of the BMW | 17.0 / 60.0 ms | | 53 | 129,898 |
| 2026-12-22 | `03fbbc9` | iPhone 14, Brave, Low Power Mode off, battery 22% | Upright, 60 Hz | High | Top of the BMW | 17.0 / 24.0 ms | | 53 | 129,898 |
| 2026-12-22 | `03fbbc9` | iPhone 14, Brave, Low Power Mode off, battery 22% | Upright, 60 Hz | High | Front of the BMW | 17.0 / 21.0 ms | | 53 | 129,898 |
| 2026-12-22 | `03fbbc9` | iPhone 14, Brave, Low Power Mode off, battery 22% | Upright, 60 Hz | Low | Front of the BMW | 17.0 / 22.0 ms | | 38 | 95,233 |
| 2026-12-22 | `03fbbc9` | iPhone 14, Brave, Low Power Mode off, battery 22% | Upright, 60 Hz | Low | Top of the BMW | 17.0 / 17.0 ms | | 38 | 95,233 |
| 2026-12-22 | `03fbbc9` | iPhone 14, Brave, Low Power Mode off, battery 22% | Upright, 60 Hz | Low | Doorway | 17.0 / 17.0 ms | | 69 | 178,986 |
| 2026-12-23 | `722e908` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Outside | 5.6 / 16.8 ms | 1.1 ms | 143 | 375,546 |
| 2026-12-23 | `722e908` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Doorway | 5.6 / 11.2 ms | 1.1 ms | 133 | 375,218 |
| 2026-12-23 | `722e908` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Front | 5.6 / 5.8 ms | 1.4 ms | 116 | 334,118 |
| 2026-12-23 | `722e908` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Front of the BMW | 5.6 / 5.7 ms | 1.1 ms | 113 | 345,728 |
| 2026-12-23 | `722e908` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Rear of the Mazda | 5.6 / 5.7 ms | 1.4 ms | 103 | 303,592 |
| 2026-12-23 | `722e908` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Front of the Audi | 5.6 / 11.1 ms | 1.1 ms | 81 | 283,313 |
| 2026-12-23 | `722e908` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Rear of the Lancia | 5.6 / 5.7 ms | 1.1 ms | 138 | 363,536 |
| 2026-12-23 | `722e908` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Outside | 5.6 / 5.8 ms | 0.4 ms | 128 | 269,795 |
| 2026-12-23 | `722e908` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Doorway | 5.6 / 11.1 ms | 0.4 ms | 118 | 269,467 |
| 2026-12-23 | `722e908` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Front | 5.6 / 5.7 ms | 0.9 ms | 101 | 238,932 |
| 2026-12-23 | `722e908` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Rear of the Lancia | 5.6 / 5.7 ms | 0.8 ms | 123 | 264,747 |
| 2026-12-26 | `e656f6d` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Outside | 5.6 / 11.2 ms | 1.3 ms | 143 | 374,146 |
| 2026-12-26 | `e656f6d` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | Doorway | 5.6 / 16.6 ms | 1.0 ms | 133 | 373,818 |
| 2026-12-26 | `e656f6d` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | First view of the Porsche | 5.6 / 5.9 ms | 0.9 ms | 57 | 166,291 |
| 2026-12-26 | `e656f6d` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | First view of the BMW | 5.6 / 5.8 ms | 1.0 ms | 72 | 160,095 |
| 2026-12-26 | `e656f6d` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | High | First view of the Audi | 5.6 / 5.8 ms | 1.2 ms | 57 | 165,085 |
| 2026-12-26 | `e656f6d` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Outside | 5.6 / 11.3 ms | 0.3 ms | 128 | 268,145 |
| 2026-12-26 | `e656f6d` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | Doorway | 5.6 / 6.5 ms | 0.4 ms | 118 | 267,817 |
| 2026-12-26 | `e656f6d` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | First view of the Porsche | 5.6 / 6.0 ms | 0.3 ms | 42 | 95,379 |
| 2026-12-26 | `e656f6d` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | First view of the BMW | 5.6 / 5.8 ms | 0.3 ms | 57 | 125,430 |
| 2026-12-26 | `e656f6d` | Desktop, AMD Radeon RX 9060 XT, Edge | 1920 × 1080, 179 Hz | Low | First view of the Audi | 5.6 / 11.0 ms | 0.4 ms | 42 | 96,958 |

The 180 Hz lines were read through the browser extension, once a second for five seconds at each place. Their frame times stayed the same in all five seconds, and their graphics time is the middle of the five readings.

Milestone 3 skipped the laptop, because none was at hand.

**Milestone 4.** The lines of `3f145ed` show the factory hall of milestone 4, in Edge started by Playwright with the graphics card, full screen, read from the panel once a second for five seconds at each place. The graphics time is the middle of the five readings. The window ran at 179 Hz in both places where it was put, so there are no lines for 60 Hz: a frame of 5.6 ms leaves more than 11 ms to spare in a frame of 60 Hz. Next to milestone 3 in Brave, the graphics card works less than half as long on both levels, because the floor no longer draws the scene a second time ([ADR 12](adr/0012-factory-hall-in-baked-light-on-a-matte-floor.md)). High draws fewer draw calls and triangles than in milestone 3. Low draws a few more, because the new hall has more parts and triangles than the old one.

The iPhone lines of `4c2edcc` were read on the live site, from the panel on the phone's own screen, with Low Power Mode on: the battery showed yellow, at 13%. The iPhone again drew 30 frames a second at every place and on both levels, now also outside. In Low Power Mode Safari's engine shows no more than 30 frames a second anyway, so these lines cannot show whether the new hall is faster on the phone. Milestone 3 found 30 with Low Power Mode off as well. The slowest frame is 34 or 35 ms everywhere, where milestone 3 had up to 43 ms. The first hall v2, before its rebuild in round 3 of the brief, measured 0.9 ms on High and 0.9 to 1.6 ms on Low in the same way, for 69 to 76 and 54 to 61 draw calls.

The iPhone drew 30 frames a second at every place and on both levels, with Low Power Mode on and off, its battery at 5 to 10% and not charging. In the same browser a page without 3D, [TestUFO](https://www.testufo.com), ran at 60 frames a second, so the hall's own work holds the frames back: it takes more than 16.7 ms a frame even on Low, which draws less than half the triangles and a quarter of the pixels of High. Something that does not shrink with the level takes the time. Milestone 10 finds it. Brave on an iPhone runs on Safari's engine, which gives times in whole milliseconds and cannot measure the graphics time.

**Milestone 5.** The lines of `43e8eef` measure the light of the light walls on the floor, the brick and the boards (`hall/v3`) against the same code on `hall/v2`, which has no layer for that light and draws as `2950857` did. Both were read in Edge started by Playwright with the graphics card, full screen, once a second for five seconds at each place, with the stand-in's red wall lit. The walls' light costs nothing that can be measured: its three more texture reads for each pixel of those parts stay within the 0.1 to 0.2 ms by which the five readings of one place differ, and it adds no draw call and no triangle. Next to milestone 4, each place draws one more draw call and two more triangles, which are the light wall itself. The browser drew 143 frames a second, also on the list of cars, which draws no 3D, while Windows reports the screen at 180 Hz. Milestone 4 had 179. A frame of 7.0 ms leaves more than 9 ms to spare in a frame of 60 Hz. The lines of `a1c08ba` add the shadows that the car casts under its bay's two spotlights and its pendant, measured in the same way. They cost nothing per frame that can be measured either, and add no draw call and no triangle. The graphics card works them out once, when a model arrives in its bay: 14 to 23 ms on this computer, 4 to 10 ms of it on the graphics card, for the stand-in's 30,220 to 150,789 triangles. That was timed once with lines added to the code for it, which were taken out again. The lines of `01bf9f0` let the steel, shades and glass mirror the hall from `Probe_Hall` and the street from `Probe_Outside`, each fitted to its box, and let glass mirror as glass does. Each such pixel reads one picture of light, as before. The frame still takes 7.0 ms. The graphics card's time stays at 1.2 ms in the doorway on High and at 0.5 ms on Low, and goes from 1.1 to 1.3 ms before the car on High, about as much as two runs differ. No draw call or triangle is added. The street's picture of light is made once, when the hall arrives. The lines of `6b372fb` add the accent light, the glowing outline on the floor around the car: one draw call and 200 triangles more at every place. The frame still takes 7.0 ms, and the graphics card's time stays at 1.2 ms on High and 0.5 ms on Low. Once in each five seconds the slowest frame of a second took 7.8 or 7.9 ms, where the run before had up to 7.6 ms. No frame missed its turn, which would have taken 14 ms.

The lines of `f5f4e7e` show the Porsche's own model in its bay, and those of `ee67c02` with the stand-in the same code with the stand-in, for which the local catalogue named the stand-in's folder. Both were measured in the same way, one after the other. The Porsche costs the graphics card what the stand-in did, 1.0 ms on High and 0.4 ms on Low, with 21 draw calls fewer at every place, 4,500 triangles fewer on High and 3,300 fewer on Low. `f5f4e7e` weighs the normals when hero and lite lose triangles, which takes the streaks off the paint. Before that, at `ee67c02`, the Porsche measured the same: 5.6 ms, and 1.0 ms of graphics on High and 0.4 ms on Low, with 151 triangles fewer on High and 685 more on Low. This time the window ran at 179 Hz, as in milestone 4. In one to five of the five seconds at a place, one frame missed its turn and took 11.0 to 11.3 ms, with the stand-in as with the Porsche, so the car does not cause it. Milestone 4 had none at 179 Hz, with 5.7 ms at most. Whether the code of milestone 5 causes these frames or something else on the computer that day, the lines cannot tell: the runs at 143 Hz earlier in this milestone missed no turn, but a turn there lasts 7.0 ms instead of 5.6. No frame came near the 16.7 ms of the desktop's goal. Milestone 10 can look for what takes the extra time.

The iPhone lines of `e546c90` were read on the live site after the merge, from the panel on the phone's own screen, upright, with Low Power Mode off: the battery showed 93% for the doorway and outside on High, and 86% for the rest. For the first time the iPhone drew 60 frames a second, at every place and on both levels: 17.0 ms is the 16.7 ms of its 60 Hz screen in Safari's whole milliseconds. The slowest frame took 19 to 21 ms, except one of 29 ms in the doorway on Low. In milestone 3 it drew 30 with Low Power Mode off as well. Two things have changed since then: the floor no longer draws the hall a second time ([ADR 12](adr/0012-factory-hall-in-baked-light-on-a-matte-floor.md)), and the battery was nearly full instead of at 5 to 10%. These lines cannot tell which of the two held the frames at 30; a reading with the battery below 20% would. The draw calls and triangles are what Chromium counts for a page of about the phone's size, 390 × 660 pixels, so Safari's engine draws the same scene.

**Milestone 6.** The lines of `1051e05` and `de666a0` show the hall with two cars, as `e2e/measure-moves.mjs` puts them there until the BMW has its own model: the BMW stands in the second bay with the Porsche's model, in Lagoon blue. They were read as in milestone 5, each level in a fresh browser and the two commits one after the other, with the Porsche's top view added, which shows the most floor. Until `de666a0` only the car whose model came last cast the shadows of its bay's lamps. Since then each car casts its own, and for each pixel of the floor the shader looks into the picture of every bay that has one. That costs nothing per frame that can be measured: on High the graphics card works 1.1, 1.0 and 0.9 ms at the three places, before the change as after it. On Low it works 0.3 to 0.4 ms, and 0.4 to 0.8 ms with the code before, whose readings jumped to 1.5 ms within the five seconds of one place. No draw call and no triangle is added. Each bay with a car keeps its own picture of the shadows on the graphics card, 193 × 443 pixels with their depth, about 0.7 MB: with two cars 71 pictures on High instead of 70, and 55 on Low instead of 54. Five cars, in milestone 9, need about 3.4 MB for them. The slowest frames, of up to 38.8 ms, came before the change as after it: while these lines were read, another program kept the graphics card's 3D engine half busy and used about a third of the processor.

The lines of `5df5b85` and `ac2638e` measure the name on the light wall, which since `ac2638e` shrinks and moves until it lies whole in what a view of a car shows of the wall. At the Porsche's front view, the *Front* place of these lines, it stands at about half its size. Both were read as the lines of `de666a0`, one after the other, with no other program running. The wall's shader reads its name at a place and a size that it gets as two numbers, so no texture, draw call or triangle is added, and the graphics card works as before: 1.0, 1.0 and 0.8 ms on High, 0.3 to 0.4 ms on Low. The 2.8 ms of `5df5b85` at the front view is the middle of readings that jumped between 1.0 and 4.1 ms, while the code after the change read 1.0 to 1.1 ms there.

On 21 December 2026 the names began to fit the stops in the hall as well, the doorway too. That adds no work for the graphics card, which gets the same two numbers, and little for the processor: placing the name of one wall took 5.2 to 6.0 µs on this computer, over 10,000 placings in the test runner, and the hall places the name on every wall only when the stop nearest the camera changes, once on the way from one stop to the next. With two walls that is about 12 µs a stop.

The iPhone lines of `e18b7eb` were read on the live site after the first merge of milestone 6, from the panel on the phone's own screen, upright, with Low Power Mode off, in two sets 20 minutes apart. In the first, at 19:27 to 19:29, the battery showed 100% after charging from 18% that afternoon, and the iPhone drew 30 frames a second at every place and on both levels. Ten minutes later [TestUFO](https://www.testufo.com) ran at 60 frames a second in the same browser. In the second set, at 19:49 and 19:50, after the phone had rested off the charger, with the battery at 99%, the same code drew 60 at every place and on both levels, and its slowest frame took 18 to 20 ms. So the phone held the first set at 30, not the code: most likely it was still warm from charging, and a warm phone slows its chip. The hall needs most of a frame of 16.7 ms on this phone, and a screen of 60 Hz shows a new picture after 16.7 or 33.3 ms, with nothing in between, so a little less speed costs half the frames. Measure the phone when it has been off the charger for a while. Whether milestone 3's 30 frames with Low Power Mode off had the same cause, these lines cannot tell.

Edge on this computer, at the size of an upright iPhone 14, draws the same draw calls and triangles at all six places, and shows how little a frame asks of the engine: 0.4 to 0.6 ms of work on the main thread and 0.1 to 1.2 ms on the graphics card. Apart from the panel's timer of the graphics card, which the phone lacks, no frame sends a picture or a buffer to the graphics card or asks it for anything. With "reduce motion" on, which may still have been on from the check before the first set, the engine draws the same frames in the same time. Next to milestone 5, the doorway and the street draw 22 to 25 more draw calls and 82,000 to 132,000 more triangles, which are the BMW and its bay, and the iPhone still draws 60. The front view on Low is the BMW's in both sets, and on High in the second set as well. The Porsche's front view draws fewer draw calls and triangles than the doorway, which drew 60.

**Milestone 7.** The lines of `e7222f0` and `dce6c1e` compare `main` at the end of milestone 6 with the configurator of milestone 7: the panel of options, the handlers of their effects, the lamps that glow in their own colour and the three looks of the light wall. Both were production builds served on this computer, read three times each and in turn, each level in a fresh Edge, with no other program using the graphics card: its 3D engine was 0.2 to 0.3% busy before. *Front* and *Top* are views in the configurator, where the panel now takes the right of the picture and the car is framed beside it. So the front view shows less of the hall: 8 draw calls and 17,000 to 22,000 triangles fewer. Every frame took 5.6 to 5.8 ms at 179 Hz, so no picture was shown twice. The graphics card's times are the range of the three readings, because they jumped from one browser start to the next for both commits. A closer look at the doorway on High, ten readings a second apart in two fresh browsers for each commit, gave 1.0 ms all twenty times for `dce6c1e` and 1.2 to 1.9 ms for `e7222f0`: the other way round from the runs before. So the configurator costs no work on the graphics card that these readings can show. While nothing changes it costs none at all, because the engine draws a frame only when something moves or glides.

The iPhone lines of `03fbbc9` were read on the live site after the first merge of milestone 7, from the panel on the phone's own screen, upright at 100% page zoom, with Low Power Mode off and the phone not charging, from 08:26 to 08:36 while the battery fell from 24 to 22%. *Front* and *Top* are the BMW's views in the configurator, where the options lie below the picture on an upright phone. The iPhone drew 60 frames a second at every place and on both levels. Each place drew exactly the draw calls and triangles of milestone 6: the doorway 84 and 284,737 on High and 69 and 178,986 on Low, the BMW's front view 53 and 129,898 on High and 38 and 95,233 on Low, and its top view the same as its front. So on an upright phone the configurator adds nothing to the picture. The slowest frame took 17 to 24 ms, except once: right after the configurator opened at the BMW's front on High, one frame took 60 ms, and four minutes later the same place gave 21 ms. With `?perf` the engine draws frame after frame, and the battery fell by about 1% a minute. Milestone 3 found 30 frames a second with the battery at 5 to 10%; at 22 to 24% the phone held 60.

These times are from before the page got its new look, which went live with `a34b48c`. On that version the page of the BMW and its configurator were compared on the iPhone, by eye, with Edge's pictures of them at the same size, and looked the same. No times were read then.

**Milestone 9.** The lines of `722e908` show the hall with all five cars, on a production build, read once at each place after it had come to rest. 32 places were read on each level: the street, the doorway, the five stops of the hall and the five views of every car. The table has the street, the doorway and a heavy view of each car. The heaviest of all is the street, which looks through the glass gate along the whole hall: 143 draw calls and 375,546 triangles on High, of the 260 and 500,000 that section 3.6 allows. Up to three cars are detailed now, the one at the visitor's stop and its two neighbours, and still the graphics card works 0.9 to 1.9 ms per frame on High and 0.3 to 2.1 ms on Low. Every place ran at the screen's full 179 Hz.

The iPhone 14 was read on the live site after the first merge of milestone 9 (`bb504d4`), in the evening of 23 December 2026, from the panel on the phone's own screen, upright: on High in the doorway, at the Porsche's front view and on the street, and on Low on the street. A frame took 17 ms at all four, so it still draws the 60 frames a second of its screen, with five cars instead of two. That also shows that Low Power Mode was off, because with it Safari's engine shows no more than 30. The slowest frames and the battery were not written down, so the table has no lines for them. What the phone draws at these places was read in Edge on this computer, at the phone's size: 133 draw calls and 375,202 triangles in the doorway, where milestone 7 had 84 and 284,737, then 116 and 334,102 at the Porsche, 143 and 375,530 on the street, the heaviest place of all on High, and 128 and 269,779 on the street on Low.

**The new look.** The lines of `e656f6d` were read on 26 December 2026 on a production build, once a second for five seconds at each place, five seconds after it had come to rest. The live site at `a75db61` was read in the same hour, in the same way. It draws as often at every place, but once more at the Audi, with up to 52 triangles more, and keeps the graphics card for 0.9 to 1.3 ms on High and 0.3 to 0.4 ms on Low. So the new light costs nothing: there is no lamp more, and the same ones only shine more or less. Two places were read three times more, turn by turn on both sites. The street on Low took 0.3, 0.5 and 2.9 ms at `e656f6d`, although the picture was the same each time. The card has so little to do there that it probably slows its clock down, so a single reading says little.

**The pixels behind the panel** are drawn although nobody sees them: 29% of the picture in a window of 1366 × 768, with the bar 34%, and 55% on an upright phone. A black sheet right before the lens, in the place of the panel, spares the graphics card the work on them. Tried on 26 December 2026 on High at 1920 × 1080, eighteen readings with it and eighteen without, turn by turn: with 29% of the picture covered the Porsche took 0.9 ms either way, and with 55% it took 0.8 ms in place of 0.9, and the Audi 0.8 in place of 1.0. The car stands in the middle of the rest, and most of the work with it. That is too little for something that has to follow the panel at every step, so the engine draws the whole picture as before.

## Moves

Since milestone 6 the camera flies from place to place. A move between two views should take about 0.8 s and one between two cars 1 to 1.2 s. Each should start fast and land softly, and the desktop should show no picture twice while it runs ([the look](page.md#the-look)). `node e2e/measure-moves.mjs <site> [high|low]` measures this in Edge on the graphics card, full screen, each level in a fresh browser, as on a first visit. It clicks through the moves that a visitor makes and notes every frame of the screen. A picture shown twice is a frame of the screen for which the engine had no new picture, or none in time. *Way* is the share of the way that the camera has gone after the first fifth of the move's time, and the share that is left for its last fifth. A move that starts fast and lands softly as the plan wants it, with the cube that `flight.ts` uses, goes 49% in its first fifth and 0.8% in its last. Until the BMW was published, at `bf53e8c`, the script put it in the second bay with the Porsche's model.

| Date | Commit | Screen | Level | Move | Time | Longest frame | Shown twice | Way: first fifth, last fifth |
|---|---|---|---|---|---|---|---|---|
| 2026-12-21 | `4beda58` | 1920 × 1080, 179 Hz | High | Doorway to the Porsche | 1006 ms | 72.3 ms | 12 | 50%, 0.7% |
| 2026-12-21 | `5eb9a3d` | 1920 × 1080, 179 Hz | High | Doorway to the Porsche | 1000 ms | 11.1 ms | 1 | 51%, 0.7% |
| 2026-12-21 | `5eb9a3d` | 1920 × 1080, 179 Hz | High | Porsche to the BMW, and back | 1000 ms each | 5.7 ms | 0 | 49%, 0.8% |
| 2026-12-21 | `5eb9a3d` | 1920 × 1080, 179 Hz | High | Three-quarter to front | 800 ms | 5.7 ms | 0 | 50%, 0.8% |
| 2026-12-21 | `5eb9a3d` | 1920 × 1080, 179 Hz | High | Front to side | 800 ms | 5.7 ms | 0 | 48%, 0.8% |
| 2026-12-21 | `5eb9a3d` | 1920 × 1080, 179 Hz | High | Side to rear | 800 ms | 5.7 ms | 0 | 49%, 0.8% |
| 2026-12-21 | `5eb9a3d` | 1920 × 1080, 179 Hz | High | Rear to top | 800 ms | 5.7 ms | 0 | 56%, 0.6% |
| 2026-12-21 | `5eb9a3d` | 1920 × 1080, 179 Hz | High | Top to three-quarter | 800 ms | 5.7 ms | 0 | 43%, 1.0% |
| 2026-12-21 | `5eb9a3d` | 1920 × 1080, 179 Hz | High | Porsche to the BMW, configuring | 1000 ms | 5.7 ms | 0 | 49%, 0.8% |
| 2026-12-21 | `5eb9a3d` | 1920 × 1080, 179 Hz | High | BMW to the doorway | 1067 ms | 5.7 ms | 0 | 49%, 0.8% |
| 2026-12-21 | `5eb9a3d` | 1920 × 1080, 179 Hz | High | A step along the hall | 1594 ms | 5.7 ms | 0 | 69%, 0.1% |
| 2026-12-21 | `5eb9a3d` | 1920 × 1080, 179 Hz | Low | Doorway to the Porsche | 1006 ms | 5.7 ms | 0 | 50%, 0.7% |
| 2026-12-21 | `5eb9a3d` | 1920 × 1080, 179 Hz | Low | Every other move | as on High | 5.7 ms | 0 | as on High |
| 2026-12-21 | `b3cbd0f` | 1920 × 1080, 182 Hz | High | Doorway to the Porsche, detailed models 300 ms late | 1006 ms | 133.3 ms | 29 | 50%, 0.8% |
| 2026-12-21 | `b3cbd0f` | 1920 × 1080, 179 Hz | Low | Doorway to the Porsche, detailed models 300 ms late | 1005 ms | 133.3 ms | 24 | 50%, 0.7% |
| 2026-12-21 | `9e1b855` | 1920 × 1080, 179 Hz | High | Doorway to the Porsche, detailed models 300 ms late | 1006 ms | 22.2 ms, 27.8 ms in a second run | 9 | 50%, 0.7% |
| 2026-12-21 | `9e1b855` | 1920 × 1080, 179 Hz | Low | Doorway to the Porsche, detailed models 300 ms late | 1005 ms | 11.1 ms | 2 | 50%, 0.8% |
| 2026-12-21 | `9e1b855` | 1920 × 1080, 179 Hz | High and Low | Every move above, the models already there | as above | 5.7 ms | 0 | as above |
| 2026-12-21 | `41c013d` | 1920 × 1080, 179 Hz | High | Doorway to the Porsche, detailed models 300 ms late | 1000 ms, 1011 ms in a second run | 22.3 ms in both runs | 6, 9 in the second run | 51%, 0.7% |
| 2026-12-21 | `41c013d` | 1920 × 1080, 179 Hz | Low | Doorway to the Porsche, detailed models 300 ms late | 1006 ms | 11.2 ms, 16.8 ms in a second run | 2, 3 in the second run | 50%, 0.7% |
| 2026-12-21 | `41c013d` | 1920 × 1080, 179 Hz | High and Low | Every move above, the models already there | as above | 5.7 ms, 5.8 ms once | 0 | as above |
| 2026-12-21 | `2905366` | 1920 × 1080, 179 Hz | High | Doorway to the Porsche | 995 ms | 11.0 ms | 1 | 51%, 0.7% |
| 2026-12-21 | `2905366` | 1920 × 1080, 179 Hz | High | Every other move | as at `5eb9a3d` | 5.7 ms | 0 | as at `5eb9a3d` |
| 2026-12-21 | `2905366` | 1920 × 1080, 179 Hz | Low | Doorway to the Porsche | 1011 ms | 11.2 ms | 1 | 49%, 0.8% |
| 2026-12-21 | `2905366` | 1920 × 1080, 179 Hz | Low | Every other move | as on High | 5.7 ms | 0 | as on High |
| 2026-12-21 | `2905366` | 1920 × 1080, 179 Hz | High | Doorway to the Porsche, detailed models 300 ms late | 1006 to 1011 ms | 22.1 to 22.2 ms | 7, 8, 8 and 8 in four runs | 50%, 0.8% |
| 2026-12-21 | `2905366` | 1920 × 1080, 179 Hz | Low | Doorway to the Porsche, detailed models 300 ms late | 1011 ms, 1005 ms in a second run | 16.7 ms, 11.1 ms in the second run | 3, 1 in the second run | 49%, 0.8% |
| 2026-12-23 | `722e908` | 1920 × 1080, 179 Hz | High | Doorway to the Porsche, detailed models 300 ms late | 989 to 1011 ms | 5.8 ms in 10 of 13 runs, 11.1 ms in 3 | 0 in 10 of 13 runs, 1, 1 and 2 in the others | 50%, 0.7% |
| 2026-12-23 | `722e908` | 1920 × 1080, 179 Hz | High | Hall to the Audi, the Lancia and the Mazda, detailed models 300 ms late, to the BMW, whose model was there already, and back, three runs | 1067 to 1200 ms | 6.2 ms | 0 | 49%, 0.8% |
| 2026-12-23 | `722e908` | 1920 × 1080, 179 Hz | Low | The same flights to all five cars, and back, one run | 1006 to 1200 ms | 5.7 ms, 11.0 ms once on a way back | 0, 1 on that way back | 49%, 0.8% |
| 2026-12-23 | `722e908` | 1920 × 1080, 179 Hz | High and Low | Every move above, the models already there | as above | 5.8 ms, 11.1 ms once at the first click on Low | 0, 1 at that click | as above |
| 2026-12-23 | `27ca971` | 1920 × 1080, 179 Hz | High | Doorway to the Porsche, detailed models 300 ms late | 1006 ms | 5.7 ms in 1 of 3 runs, 11.1 ms in 2 | 0, 1 and 1, each time in the first frame | 50%, 0.7% |
| 2026-12-23 | `27ca971` | 1920 × 1080, 179 Hz | High | Hall to the Audi, Audi to the BMW, hall to the Lancia, Lancia to the Mazda, detailed models 300 ms late, and back, three runs | 1011 to 1200 ms | 6.1 ms | 0 | 49%, 0.8% |
| 2026-12-23 | `27ca971` | 1920 × 1080, 179 Hz | Low | The same flights to all five cars, and back, one run | 1006 to 1200 ms | 6.0 ms | 0 | 49%, 0.8% |
| 2026-12-23 | `27ca971` | 1920 × 1080, 179 Hz | High and Low | Every move above, the models already there | as above | 5.8 ms | 0 | as above |
| 2026-12-23 | `e632f5b` | 1920 × 1080, 179 Hz | High | The flights to all five cars, detailed models 300 ms late, and back, one run | 1006 to 1200 ms | 5.7 ms | 0 | 50%, 0.7% |
| 2026-12-26 | `e656f6d` | 1920 × 1080, 179 Hz | High | Hall to the Porsche, the first flight of a fresh browser | 995 ms | 11.1 ms | 1, at its start | 51%, 0.7% |
| 2026-12-26 | `e656f6d` | 1920 × 1080, 179 Hz | High | Car to car and back, through the six views, and to the hall | 1000 ms, 800 ms from view to view | 6.0 ms, 11.1 ms once | 0, 1 once, at its start | 46 to 54%, 0.7 to 0.9% |
| 2026-12-26 | `e656f6d` | 1920 × 1080, 179 Hz | Low | The same | the same | 6.4 ms, 11.0 to 11.1 ms three times | 0, 1 three times, at the start | the same |
| 2026-12-26 | `e656f6d` | 1920 × 1080, 179 Hz | High and Low | A step around the car with its buttons, and a step along the hall | 600 ms and 1672 ms | 5.8 ms | 0 | 73%, 0.6% and 71%, 0.0% |
| 2026-12-26 | `e656f6d` | 1920 × 1080, 179 Hz | High | The flights to all five cars, detailed models 300 ms late, and back | 995 to 1133 ms | 5.8 ms, 11.1 ms in the first | 0, 1 in the first, at its start | 50%, 0.7% |
| 2026-12-26 | `e656f6d` | 1920 × 1080, 179 Hz | Low | The same flights, four runs | 994 to 1139 ms | 5.7 ms, but 38.8 to 50.1 ms in the first flight of each run, right after its start | 0, 6 to 9 in the first | 50%, 0.7% |
| 2026-12-26 | `7eb0d19` | 1920 × 1080, 179 Hz | Low | The same flights, three runs | 994 to 1139 ms | 5.8 ms, 11.1 ms once | 0, 1 once, on the way | 50%, 0.7% |
| 2026-12-26 | `7eb0d19` | 1920 × 1080, 179 Hz | High | The same flights, one run | 1000 to 1139 ms | 5.8 ms, 11.0 ms three times | 0, 1 three times, at the start | 50%, 0.8% |

**Milestone 6.** The first measurement, at `4beda58`, found one frame of 72 ms early in the first flight to a car on High, which showed 12 pictures twice. The main thread idled through it. A trace showed the graphics process waiting for Dawn, which compiled a shader for the raster of the page: the info card appears as the camera leaves, and the first large rounded border that a browser draws needs a shader of its own. Without the card's rounded border the frame came in time, with an opaque card or a radius of 2 px it did not. So the card and the panel of the configurator have square corners since `5eb9a3d`. Low showed no such frame only because it ran second in the same browser, which had already compiled the shader: in a fresh browser, with the rounded card put back, Low held a frame for 89 ms. Since then each level gets a browser of its own.

What is left is one late frame of 11.1 ms at the start of the first flight after the browser has started, on High, in 3 of 4 runs. There Angular builds the car page in one frame: 12.6 ms, 7.1 ms of them a layout of the whole page. The engine's first frame after a rest moves the camera by nothing, so the still picture stays one refresh longer, and the next step is twice as long. The frame is within the budget of 16.7 ms of section 3.6, and on a screen of 60 Hz it would show no picture twice. All later flights, the views, and every move on Low showed every picture once.

**A detailed model that comes during a move.** On a first visit the detailed model of a car can arrive while the camera flies to it, and it is shown then, because nobody notices. `node e2e/measure-moves.mjs <site> [high|low] --late` measures that move alone, with the detailed models held back until 300 ms after the click. At `b3cbd0f` the frame in which they appeared took 133 ms on both levels and showed 29 pictures twice on High and 24 on Low. A profile of that frame on the dev build: 80 ms for the model's first picture, in which the browser compiled its shaders (56 ms for the program's log alone) and sent its pictures to the graphics card (14 ms), and 18 ms for its soft shadow, which the main thread works out. The shadows of the bay's lamps and the bay's light picture came on top. Since `9e1b855` the painter compiles a model's shaders in the background (`compileAsync`, for a buffer, as the composer draws) and sends its pictures to the graphics card before the model is shown, and the shadows and the light picture wait for the frame after the camera stands. There they took 45 ms at `9e1b855`, for the one car that had a detailed model of its own. That picture is not as still as this paragraph first said: the light walls go on fading and the counter on the card goes on rolling, and the frame holds them (see *After landing* below). What is left during the move is one frame of 22 to 28 ms when the models appear on High, and two pictures shown twice on Low. In the same runs, with the models already there, no move showed a picture twice, and the late frame at the start of the first flight did not come.

At `41c013d`, where each bay has a picture of light of its own (below), the moves measure as at `9e1b855`: with the models already there no move showed a picture twice, and the late models stayed within the earlier range.

At `de666a0`, where each car casts the shadows of its own bay's lamps, the moves could not be measured cleanly, because the other program mentioned under Frames was running. Five runs on High showed 29, 0, 1, 0 and 35 pictures twice, up to 27 in one move, and two runs of `1051e05` in between showed 1 and 111, up to 28 in one move. One run on Low showed none. The moves kept their times and their way in every run, and the graphics card's time per frame did not change with the shadows. The moves are measured again on a quiet computer before milestone 6 closes, with the BMW's own model.

At `2905366`, with the BMW's own model and no other program running, the graphics card's 3D engine at 0.3% before the runs, every move kept its time and its way on both levels and showed every picture once, except at the start of the first flight after the browser had started: one late refresh of 11.0 ms on High and 11.2 ms on Low, the frame in which Angular builds the car page, described above. Low showed it too this time, in its one run. With the detailed models 300 ms late, High showed 7 or 8 pictures twice in four runs, with its longest frame of 22.1 to 22.2 ms when the models appeared, and Low 3 and 1 in two runs, as at `9e1b855` and `41c013d`. So the shadows of each bay's lamps cost the moves nothing, and the pictures shown twice at `de666a0` came from the other program.

**Milestone 9: work in small pieces.** Since `ed130df` a detailed model no longer comes in one go ([ADR 19](adr/0019-detailed-models-for-the-nearest-cars-prepared-in-pieces.md)). A thread of its own unpacks its shapes, and what the graphics card gets, shapes, pictures and shaders, goes there one small piece per frame. The shadows of a car come from its light model, once, while the loading screen still covers the hall, so a detailed model brings no work of that kind any more. With `--late` the script now flies to all five cars. At `2905366` the first flight to the Porsche showed 7 or 8 pictures twice, each time. At `722e908` it showed none in 10 of 13 fresh browsers, and one or two in the other three, while no flight to one of the other four cars showed any. In those runs the BMW's detailed model stood in its bay before the flight to it began, because the doorway is next to it, so that flight said nothing about a late model. Since `a9d4364` the script flies to the BMW from the Audi: its model stood in its bay about 0.5 s after the click, and no picture was shown twice. One run earlier that day, at `ed130df`, held a frame for 61.1 ms right after the click, before any model came. It did not come back in the 13 runs.

A single late frame is within what this computer does by itself: see the last paragraph of [the opening](#the-opening).

### The opening

`node e2e/measure-moves.mjs <site> [high|low] --opening` stands on the street, opens the hall as on a first visit, goes back out and opens it again. It counts every frame of the screen from the click until the last light wall is on, 8 s and 1,450 frames at 179 Hz. Until 25 December 2026 it took 7 s, and the lines up to `e632f5b` count that one.

| Date | Commit | Screen | Level | Fresh browsers | Longest frame of the first opening | Shown twice in the first opening | The second opening |
|---|---|---|---|---|---|---|---|
| 2026-12-23 | `722e908` | 1920 × 1080, 179 Hz | High | 8 | 5.7, 5.7, 5.8, 11.0, 11.1, 11.1, 11.2 and 38.8 ms | 0, 0, 0, 1, 1, 2, 4 and 12 | 11.2 ms at most, 1 shown twice in 2 of 8 |
| 2026-12-23 | `722e908` | 1920 × 1080, 179 Hz | Low | 2 | 6.1 and 6.2 ms | 0 and 0 | 5.8 ms, 0 |
| 2026-12-23 | `27ca971` | 1920 × 1080, 179 Hz | High | 8 | 5.7 to 5.8 ms in 7, 11.2 ms in 1 | 0 in 7, 1 in 1 | 6.0 ms at most, 0 |
| 2026-12-23 | `27ca971` | 1920 × 1080, 179 Hz | Low | 2 | 5.7 and 5.8 ms | 0 and 0 | 5.7 ms, 0 |
| 2026-12-23 | `e632f5b` | 1920 × 1080, 179 Hz | High | 2 | 5.7 and 11.2 ms | 0 and 1 | 5.7 ms, 0 |
| 2026-12-26 | `e656f6d` | 1920 × 1080, 179 Hz | High | 4 | 16.6, 16.7, 27.7 and 27.8 ms, at the click | 3, 3, 4 and 4 | 11.2 ms at most, 1 shown twice in 2 of 4 |
| 2026-12-26 | `e656f6d` | 1920 × 1080, 179 Hz | Low | 1 | 22.5 ms, at the click | 3 | 11.2 ms, 1 |

No frame took 50 ms, the limit of milestone 9, and no frame of the way back to the street came late. At `722e908` two of the late frames came at the click, before anything moves, and three in the last 20 ms, when every wall is on and the pictures of light are made a last time. The rest came at another moment each time. Those at the end had a cause: six [pictures of light](#light-pictures) in six frames asked for more than the graphics card can do in that time. Since `27ca971` the frame after each of them makes none, and the late frames at the end are gone. In 2 of the 12 first openings since then one frame came late, each time at the click itself. So while the gate opened and the camera flew, no picture was shown twice in any of the 24 openings. Between two pictures of light at the end nothing in the picture changes, so the engine draws nothing in those frames. To know what this computer does by itself, the hall was drawn frame after frame for ten times 7 s with nothing going on, on the same day and in the same way: seven times no picture was shown twice, and three times 9, 11 and 29 were, with frames of up to 28, 44 and 94 ms.

### After landing

The camera stands after landing, but for another 1.1 s the light of the place fades, so a frame that comes late there holds it. Until 25 December 2026 a counter on the card of a car rolled as well. Since `c24034c`, `measure-moves.mjs` counts the 1.2 s after each landing as well, with the engine of `2905366`, and `--late` also counts the frame after landing in which the detailed models' work is done.

| Date | Commit | Screen | Level | Move | Longest frame after landing | Shown twice after landing |
|---|---|---|---|---|---|---|
| 2026-12-21 | `c24034c` | 1920 × 1080, 179 Hz | High | Doorway to the Porsche | 11.0 ms | 1 |
| 2026-12-21 | `c24034c` | 1920 × 1080, 179 Hz | High | Car to car, at the car page and configuring | 11.0 ms | 2, 2 and 3 |
| 2026-12-21 | `c24034c` | 1920 × 1080, 179 Hz | High | The five views, and the BMW to the doorway | 5.7 to 5.8 ms | 0 |
| 2026-12-21 | `c24034c` | 1920 × 1080, 179 Hz | Low | Every move | 5.7 to 5.8 ms | 0 |
| 2026-12-21 | `c24034c` | 1920 × 1080, 179 Hz | High | Doorway to the Porsche, detailed models 300 ms late | 61.1 ms | 11 |
| 2026-12-21 | `c24034c` | 1920 × 1080, 179 Hz | Low | Doorway to the Porsche, detailed models 300 ms late | 44.5 ms | 7 |
| 2026-12-23 | `722e908` | 1920 × 1080, 179 Hz | High | Doorway to the Porsche, detailed models 300 ms late, 13 runs | 5.8 ms in 10 runs, 11.0 to 11.2 ms in 3 | 0 in 10 runs, 1 in 3 |
| 2026-12-23 | `722e908` | 1920 × 1080, 179 Hz | High | Every other flight to a car and back, detailed models 300 ms late | 6.6 ms | 0 |
| 2026-12-23 | `722e908` | 1920 × 1080, 179 Hz | Low | The same flights | 5.7 ms, 11.2 ms once | 0, 1 once |
| 2026-12-23 | `722e908` | 1920 × 1080, 179 Hz | High and Low | Every move, the models already there | 5.8 ms | 0 |
| 2026-12-23 | `27ca971` | 1920 × 1080, 179 Hz | High | The flights to all five cars and back, detailed models 300 ms late, three runs | 5.9 ms | 0 |
| 2026-12-23 | `27ca971` | 1920 × 1080, 179 Hz | Low | The same flights | 5.8 ms | 0 |
| 2026-12-23 | `27ca971` | 1920 × 1080, 179 Hz | High and Low | Every move, the models already there | 5.7 ms, 11.2 ms once on High | 0, 1 once |
| 2026-12-23 | `e632f5b` | 1920 × 1080, 179 Hz | High | The flights to all five cars and back, detailed models 300 ms late, one run | 5.7 ms | 0 |
| 2026-12-26 | `e656f6d` | 1920 × 1080, 179 Hz | High and Low | Every move, the models already there, and the flights to all five cars and back with detailed models 300 ms late | 6.3 ms | 0 |

With the models already there, High showed a picture twice up to three times in the second after a landing at a car: while the walls fade it makes the bays' pictures of light again every 250 ms, and three of them in one frame take 11.0 ms. That is within the 16.7 ms of section 3.6, and a screen of 60 Hz would show nothing twice. Low makes them once, when the walls have come to rest, and showed nothing twice. In these runs the moves themselves showed no picture twice on either level, and the late refresh at the start of the first flight did not come.

When the detailed models come during the flight, both cars got theirs, so the frame after landing worked out the soft shadow and the lamp shadows of both bays: 61.1 ms on High and 44.5 ms on Low, during which the walls and the counter stood still. The move itself showed 7 pictures twice on High, in frames of up to 22.2 ms, and 1 on Low. Read again with every call to the graphics card timed, which slows the page a little, the frame after landing took 66 to 75 ms, and the frame in which the models appeared 22 ms: most of it went to sending the models' pictures to the graphics card, 12 to 16 ms in one frame, and to the first use of their shaders, 4 to 10 ms. Two frames of 11 ms before that came late while the model files arrived, with nothing drawn.

Since `ed130df` nothing is left to work out after a landing but the pictures of light, because the light walls change there, and each frame makes one of them at most. So the 61.1 and 44.5 ms are gone: the longest frame after a landing took 11.2 ms at `722e908`, within the 16.7 ms that milestone 9 asks for, and 5.9 ms in these flights at `27ca971`, where a frame without such work follows each picture of light.

### The first way to the options

*Options*, which was a button called *Configure* until 25 December 2026, leaves the camera where it is, so `measure-moves.mjs` skipped that click until milestone 7. While the panel changes, the car should stay as smooth as during a move: the visitor may be turning it, and its light wall may still be opening. Since `a9fe672` the script counts the late frames of the 1.2 s after such a click too. Each level runs in a fresh browser, as on a first visit.

| Date | Commit | Screen | Level | Longest frame after the first click | Shown twice |
|---|---|---|---|---|---|
| 2026-12-22 | `fca1671` | 1920 × 1080, 179 Hz | High | 72.3 ms | 15 |
| 2026-12-22 | `fca1671` | 1920 × 1080, 179 Hz | Low | 77.8 ms | 15 |
| 2026-12-22 | `5a778bf` | 1920 × 1080, 179 Hz | High | 16.6 ms | 2 |
| 2026-12-22 | `5a778bf` | 1920 × 1080, 179 Hz | Low | 22.2 ms | 3 |
| 2026-12-22 | `665ea76`, live site | 1920 × 1080, 179 Hz | High | 16.7 ms | 2 |
| 2026-12-22 | `665ea76`, live site | 1920 × 1080, 179 Hz | Low | 16.7 ms | 2 |
| 2026-12-23 | `722e908` | 1920 × 1080, 179 Hz | High | 16.6 to 22.3 ms in 6 fresh browsers, 33.3 ms in a seventh | 2 or 3, 5 in the seventh |
| 2026-12-23 | `722e908` | 1920 × 1080, 179 Hz | Low | 16.6 to 22.3 ms in 4 fresh browsers | 2 or 3 |
| 2026-12-26 | `acd2a5f` | 1920 × 1080, 179 Hz | High | 150.1 ms | 32 |
| 2026-12-26 | `acd2a5f` | 1920 × 1080, 179 Hz | Low | 128 to 167 ms in every fresh browser | not counted |
| 2026-12-26 | `e656f6d` | 1920 × 1080, 179 Hz | High | 22 to 28 ms in 4 fresh browsers | 6 in one of them |
| 2026-12-26 | `e656f6d` | 1920 × 1080, 179 Hz | Low | 22 to 28 ms in 6 fresh browsers | 4 in one of them |

The cause was the one of milestone 6: the first time that a browser draws a new kind of box, the graphics card needs a shader for it, and the picture waits. Two kinds appear first in the panel, and the new look avoids both:

- **A rounded box with a ground and a border that lets it through**, as the colours to choose from had. With such borders put back, the click held a frame for 72 to 78 ms in 3 runs. So every rounded box with a ground has an opaque border, and a test of the look checks that on every page.
- **A rounded box with a shadow**, as the mark of what is chosen had. Without another one before it, the click held a frame for 83 ms in 3 runs. So the bar of the loading screen was such a box, hardly to be seen, until the options had none any more.

A third kind came with the paints on their tiles, at `acd2a5f`: **a gradient in a box with round corners and a border.** A trace of the browser named the two programs that the graphics process made after the click, one for a straight gradient in 133 ms and one for a round one in 153 ms. So a box of 8 px behind the canvas has both (`core/showroom-canvas.ts`). It comes 0.3 s after the picture begins to load, and no page loads slower for it ([numbers](#loading)). A test of the look compares the gradients on the tiles with those of that box.

What is left is one frame of 17 to 28 ms (19 fresh browsers), in which Angular builds the panel for the first time: 18 to 27 ms of work, 6 of them for the layout. So this one frame can miss the 16.7 ms of section 3.6, at a moment when the camera stands still. The second time it takes 6 to 11 ms. In a normal window a fresh Edge adds a pause of its own, 85 to 105 ms at the first new title of its tab, because it has yet to prepare the shader that fades the end of a title too long for the tab. It does so on an empty page too, so it is not counted here: `measure-moves.mjs` fills the screen, where no tab shows.

The same commits gave the page the typeface of the light walls, a shade in the panel and signs under the mouse. Every move stayed as it was: on both levels none of its pictures is shown twice, and the longest frame is 5.8 ms, or 6.6 ms for a step along the hall.

**The walls light up later than they could, on purpose.** The browser now has the typeface before it has the hall, so a wall's first picture is also the hall's first, and that one holds the browser for about 0.95 s, while the graphics card gets the shaders ready. The walls faded up during that wait and stood at 94% when the visitor first saw them. The picture after the first landing suffered too: only 24 pictures had been drawn before it, not 184, and making the light again took the graphics thread 14.8 ms and not 8.6. Since `08c58d1` the time of a new wall counts only once its first picture has been on the screen. The walls take their 1.1 s before the visitor's eyes again, and the light takes 8.5 to 9.2 ms. Between them, `49ff2dd` counted every step of a fade as 250 ms at most. That made each fade longer on a computer that needs a second for a picture, and GitHub's browser tests, which draw without a graphics card, ran out of time.

### Save

*Save* added words, a link and buttons to the panel, and on a small screen a card over the picture, until *Share* took its place on 25 December 2026. So the question of the first way to the options came up again: does the graphics card need a new shader while the car turns? This was measured in Edge without a window, which draws on the graphics card too when it is started with `--use-angle=d3d11`, on High, each row in a fresh browser: the 2.5 s after the first *Save*, and the 1.2 s after *Close* and after a second *Save*.

| Date | Commit | Picture | What was clicked | Longest frame |
|---|---|---|---|---|
| 2026-12-22 | `403c398` | 1920 × 1080, 179 Hz | *Save*, *Close*, *Save* | 5.7 ms, 5.7 ms, 5.9 ms |
| 2026-12-22 | `403c398` | 390 × 664, 179 Hz | *Save*, *Close*, *Save* | 5.7 ms each |
| 2026-12-22 | `403c398` | 1920 × 1080, 179 Hz | Nothing, but a rounded box with a see-through border appears | 133.3 ms |
| 2026-12-22 | `403c398` | 390 × 664, 179 Hz | Nothing, but a rounded box with a see-through border appears | 72.3 ms |

*Save* held no frame, and the first press on *Share* holds one for 11 ms at most (4 fresh browsers on Low, at `acd2a5f` and `e656f6d`). The last two rows are the check that this way of measuring finds a frame that is held.

It is no way to measure the first way to the options: without a window that click held a frame for 89 to 128 ms in every fresh browser, with the page of milestone 7 (4 browsers) and with this one (6 browsers) alike, and for 11 ms the second time. `measure-moves.mjs` with its full screen gives that number. On the live site after the first merge of milestone 8, at `665ea76`, it was 16.7 ms on both levels ([the table above](#the-first-way-to-the-options)), so the *Save* button and its words cost the first *Configure* nothing. The moves stayed as they were too: none shows a picture twice, and the longest frame is 5.8 ms.

### The first hint

[A hint](page.md#the-hints) comes while the visitor looks at the picture, so it must not hold it. Measured on 26 and 27 December 2026 at 1920 × 1080 and 179 Hz in a full-screen Edge, each run in a fresh browser: the longest frame of the 3 s in which the first hint comes, of the 4 s after one step along the hall, in which the second one comes, and of the 5 s after a click on the car.

| Page | Level | First hint | Second hint | Click on the car |
|---|---|---|---|---|
| Before, with a card and a box of text (`4a8e3f7`) | High | 6 and 11 ms | 6 ms | 22 to 28 ms in 10 runs |
| Before | Low | 6 ms | 6 ms | 28 to 33 ms in 6 runs |
| A drawing with a blurred shadow | High and Low | 94 and 95 ms | 33 and 44 ms | 33 and 34 ms |
| The same drawing with a drawn edge | High | 6 to 17 ms in 6 runs | 6 ms | 28 to 33 ms in 10 runs |
| The same | Low | 11 ms | 6 ms | 28 to 33 ms in 6 runs |
| The same, and it settles at once and only moves | High and Low, without a window | 6 ms in 14 runs | 6 ms | 28 to 39 ms in 6 runs |

**The blurred shadow** was the filter `drop-shadow`. A trace named the programs that the graphics card made for it when the hint came: one for each width of its blur, and one that blends the colour. The `text-shadow` of the words needs none. So the drawing now has five wider, fainter lines under its white one (`PENS` in `ui/hint.ts`), and looks the same.

**The first thing that moves** needs a program as well, for a picture that lies between two pixels, and one more when it fades at the same time. A trace named both. The drawing began to move a second after the arrival, and that held a frame for 11 ms in 3 and for 17 ms in 4 of 7 fresh browsers, where the page before took 6 ms (Edge without a window, `--use-angle=d3d11`). Now its parts only move, and they settle by half a pixel as soon as the drawing is there, at a hundredth of its strength (`settle` in `ui/hint.scss`). So the program is made at the arrival, which holds a frame for 110 to 145 ms with either page. A sample behind the canvas did not help, because what nobody sees is not drawn, and one before the loading screen helped in 5 of 8 browsers only.

**The click** holds a frame because Angular builds the page of the car in it, as it did before. On High it is mostly one refresh of this screen longer now: in a trace the engine drew the first picture of the flight in the same frame, and before in the next one. The visitor waits no longer for it. The camera starts to move 33 to 36 ms after the click with the page before, and 34 to 35 ms with this one (3 runs each). The label at the mouse is measured only when its words change. At first it was measured again at every click, and made the browser lay out the page of the car while Angular was still building it.

The program grew by 2 kB, compressed.

## Flashes

A page must not flash more than three times in a second ([WCAG 2.3.1](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold)), because that can hurt people who are sensitive to it. The rule thinks of blinking light, but it does not ask for the cause: lit brick that sweeps past the camera counts as well.

`node e2e/measure-flashes.mjs [opening|walk|flights] [site]` draws a move picture by picture, 60 for each second, in Edge on the graphics card and on High, and counts. A flash is a pair of opposing changes by a tenth of the brightest light or more, and it counts when it fills a quarter of a field of 341 × 256 px. How to count a picture that moves the rule does not say, so there are two numbers, and the tools of auditors lie between them. The first is how often the mean light of a whole field flashes in any second: three times are allowed. The second is the strictest reading, the largest part of a field whose points each flash more than three times: a quarter is allowed.

| Date | Move | 1366 × 768 | 1920 × 1080 | 390 × 664, a phone |
|---|---|---|---|---|
| 2026-12-25 | The opening at `b6dcf9b` | 1 and 98.7% | 1 and 100% | 1 and 28.6% |
| 2026-12-25 | The opening since then | 0 and 9.8% | 0 and 21.1% | 0 and 1.4% |
| 2026-12-25 | An arrow key held in the hall at `b6dcf9b` | 4 and 98.5% | 4 and 100% | 2 and 63.1% |
| 2026-12-25 | An arrow key held in the hall since then | 2 and 80.8% | 3 and 83.7% | 1 and 36.5% |
| 2026-12-25 | From each car to each other one, the worst of 20 flights | 3 and 83.8% | 4 and 98.6% | 2 and 30.9% |

- **The opening** keeps both limits now. The camera had closed down only over the last 6 m before the doors, so the brick and the windows of the front swept past at their brightest. Now it closes down from its first metre on, has done so 10 m before the doors, and takes 5 s for its way in place of 4. In a window of 2560 × 1300 the strictest reading would still find about 35%. The picture gains by it as well: a red car stays red on the way in, and the hall does not look washed out.
- **A held arrow key** ran past all five cars in a second, because a keyboard repeats it 30 times a second. Now it leads from car to car.
- **The flights stay above the limit.** In the window of 1920 × 1080 three of the 20 flash four times, one time more than allowed: from the BMW to the Lancia, back, and from the Porsche to the Lancia. They pass other cars in their light, and a flight starts at full speed. Three times is what they come to when every flight takes half as long again, 1.5 to 2 s, and that is too slow for somebody who looks at one car after the other. So the way out is not to fly: whoever switches *Glide from place to place* off in *Settings*, or asks their system for less motion, gets a short fade in place of each move, the opening included.

## Light pictures

Steel, shades, glass and the paint of a car mirror a picture of the hall in its light: a cube of six pictures 256 pixels wide, in half floats, with smaller copies down to 16 pixels for rough surfaces, about 4.2 MB on the graphics card. Until `41c013d` every car mirrored one such picture, made above the bay of the car that came last, so with two cars one of them mirrored the spotlights and the light wall of the other. Since then each bay keeps a picture of its own from its first car on, made once the camera stands, and every model in the bay mirrors it. With two cars the graphics card holds one picture more: 70 in all on High instead of 69, and 54 on Low instead of 53.

When a light wall changes its colour, every picture of light is made again, because each shows every wall: on High every 250 ms while the wall glides and once at its end, on Low only at its end. `node e2e/measure-relight.mjs <site> [high|low] [runs]` measures that in Edge on the graphics card, full screen, each level in a fresh browser. With the BMW in the second bay in Lagoon blue, the camera at the second place of the hall gives the Porsche Paper white and then Signal red again. For each glide the script notes every frame of the screen in the 2.5 s after the click, 450 frames at 179 Hz, and counts how often the graphics card draws into a side of a cube: 78 times for each picture of light.

| Date | Commit | Screen | Level | Pictures of light made in one glide | Longest frame | Shown twice |
|---|---|---|---|---|---|---|
| 2026-12-21 | `54d1123` | 1920 × 1080, 179 Hz | High | 6 | 5.8 ms | 0, in 2 runs of 2 glides |
| 2026-12-21 | `54d1123` | 1920 × 1080, 179 Hz | Low | 2 | 5.8 ms | 0, in 2 runs of 2 glides |
| 2026-12-21 | `41c013d` | 1920 × 1080, 179 Hz | High | 9 | 5.8 ms | 0, in 2 runs of 2 glides |
| 2026-12-21 | `41c013d` | 1920 × 1080, 179 Hz | Low | 3 | 5.8 ms in 5 runs, 11.1 ms in 1 | 0 in 5 runs of 2 glides, 1 in each glide of the sixth |
| 2026-12-23 | `722e908`, five cars | 1920 × 1080, 179 Hz | High | 10 | 11.2 ms | 1 or 2 in each of 6 glides |
| 2026-12-23 | `722e908`, five cars | 1920 × 1080, 179 Hz | Low | 6 | 5.9 to 11.2 ms | 0, 1, 1 and 3 in 4 glides |
| 2026-12-23 | `27ca971`, five cars | 1920 × 1080, 179 Hz | High | 10 | 11.2 ms in the first glide after the page has opened, 5.8 ms in the second | 1 and 0, in each of 3 runs |
| 2026-12-23 | `27ca971`, five cars | 1920 × 1080, 179 Hz | Low | 6 | 5.8 ms in 3 glides, 11.0 ms in 1 | 0, 0, 1 and 0 in 4 glides |
| 2026-12-26 | `e656f6d`, five cars | 1920 × 1080, 179 Hz | High | 10 | 5.8 ms | 0 in 2 glides |
| 2026-12-26 | `e656f6d`, five cars | 1920 × 1080, 179 Hz | Low | 6 | 6.4 ms | 0 in 2 glides |

At `41c013d`, with two cars, a change made its three pictures in one frame. On High, three times in a glide, no such frame missed its turn. On Low, once at the end of the glide, it missed its turn in one run of six, by one refresh of the screen: within the budget of 16.7 ms of section 3.6.

With five cars there are six pictures: one for each bay, and one of the hall for its steel and glass. Since `ed130df` a frame makes one of them at most. While the wall changes, which counts on High every 250 ms, those are only the two that the visitor sees, that of the bay in front of them and that of the hall. Once the wall has come to rest, it is all six. So a glide makes 10 on High and 6 on Low.

At `722e908` that was a step back from `41c013d`: every glide on High showed one or two pictures twice, where two cars had shown none. Each picture of light now draws five cars instead of two. The late frame always came two frames after the last of several pictures of light in a row: with six of them 637 to 665 ms after the click, the frame at 676 ms took 11.2 ms. So each of them needs a little more than the 5.6 ms of a frame, and what was left to do piled up. Since `27ca971` the frame after a picture of light makes none, which spreads six of them over 67 ms at 179 Hz and over 200 ms at 60 Hz. One late frame is left on High, right after the first two of them that a page makes once the hall shows. No later glide showed a picture twice.

## Choices

Milestone 7 wants the car to start changing within 100 ms of a click in the configurator, and allows a second for a rim that the browser has not seen yet. `node e2e/measure-choices.mjs <site> [high|low]` measures that in Edge on the graphics card, full screen, each level in a fresh browser. At the Porsche's three-quarter view it makes eighteen choices as a visitor makes them, each after the engine has come to rest: two paints, two finishes, the mesh rims and the car's own twice, the brake calipers, both lamps off and on, the accent light and the light wall. For each click it notes the first frame in which the engine drew a new picture, for a paint the first in which the paint had another colour, and for rims the first in which they stood on the wheels. A frame of the page reads what the engine's last frame left, so a time may be one refresh of the screen too long, never too short.

| Date | Commit | Screen | Level | First new picture, every choice | Paint in another colour | Rims the first time, on the wheels |
|---|---|---|---|---|---|---|
| 2026-12-22 | `dce6c1e` | 1920 × 1080, 179 Hz | High | 6 to 11 ms | 18 and 24 ms | 12 ms |
| 2026-12-22 | `dce6c1e` | 1920 × 1080, 179 Hz | Low | 6 to 12 ms | 18 and 28 ms | 16 ms |
| 2026-12-22 | `03fbbc9`, live site | 1920 × 1080, 179 Hz | High | 6 to 11 ms | 22 and 26 ms | 423 ms |
| 2026-12-22 | `03fbbc9`, live site | 1920 × 1080, 179 Hz | Low | 6 to 11 ms | 18 and 24 ms | 201 ms |
| 2026-12-22 | `5a778bf` | 1920 × 1080, 179 Hz | High | 6 to 12 ms | 19 and 25 ms | 16 ms |
| 2026-12-22 | `5a778bf` | 1920 × 1080, 179 Hz | Low | 6 to 11 ms | 17 and 26 ms | 14 ms |
| 2026-12-23 | `722e908`, five cars | 1920 × 1080, 179 Hz | High | 6 to 11 ms | 19 and 27 ms | 37 ms |
| 2026-12-23 | `722e908`, five cars | 1920 × 1080, 179 Hz | Low | 7 to 11 ms | 18 and 28 ms | 37 ms |
| 2026-12-26 | `e656f6d`, five cars | 1920 × 1080, 179 Hz | High | 6 to 12 ms | 18 and 25 ms | 48 ms |
| 2026-12-26 | `e656f6d`, five cars | 1920 × 1080, 179 Hz | Low | 6 to 12 ms | 18 and 24 ms | 50 ms |

Every choice reached the screen within the first two refreshes after the click, rims seen before as well. A colour glides to its new value in 0.6 s, slowly at first, so the paint reaches the next of the screen's 256 steps of a colour three to five refreshes after the click. The first rims of `dce6c1e` and `5a778bf` came from a server on this computer, as one file of 0.13 MB, so their time says little about a visitor's line. On the live site after the first merge of milestone 7, each level's fresh browser fetched that file from Cloudflare over this computer's line: the rims stood on the wheels 423 ms after the click on High and 201 ms after it on Low, well within a second, which is what it may take. All other times stayed as they were. The new look, at `5a778bf`, did not change them either. With five cars, at `722e908`, a choice still shows as quickly. Only the first rims take 20 ms longer, because they too go to the graphics card in small pieces.

## Memory

"Visiting all cars twice uses no more memory the second time" is a line of milestone 9. The engine counts the shapes and the pictures that it has on the graphics card, and `window.__showroom.memory` tells them. Read on 2026-12-23 at `722e908` in Edge, on the graphics card, at rest at each place, on a tour from the doorway to all five cars and back:

| Level | Doorway | Porsche | BMW | Mazda | Audi | Lancia | Back in the doorway |
|---|---|---|---|---|---|---|---|
| High, 1280 × 720 | 141 shapes, 96 pictures | 141, 96 | 160, 101 | 163, 98 | 166, 95 | 146, 90 | 141, 96 |
| Low, 640 × 360 | 142 shapes, 80 pictures | 142, 80 | 162, 85 | 165, 82 | 167, 79 | 147, 74 | 142, 80 |

And on 26 December 2026 at `e656f6d`, where the hall opens at the car that the visitor comes from:

| Level | Doorway | Porsche | BMW | Mazda | Audi | Lancia | The hall, before the Lancia |
|---|---|---|---|---|---|---|---|
| High, 1280 × 720 | 141 shapes, 97 pictures | 141, 97 | 160, 102 | 163, 99 | 165, 96 | 146, 91 | 146, 91 |
| Low, 640 × 360 | 142 shapes, 81 pictures | 142, 81 | 162, 86 | 164, 83 | 167, 80 | 147, 75 | 147, 75 |

The second tour gave the same numbers at every place, at `e656f6d` with one shape less at the Porsche, and so did a third on Low at `722e908`. A detailed model leaves the memory when its car is two bays away or more, but only once the hall is quiet, so that no car changes before the eyes of a visitor who flies away from it. A visitor who hurries through the hall and stays 0.4 s at each car keeps all five until they rest: 204 shapes and 94 pictures on Low. `e2e/tour.spec.ts` checks one such tour on every push.

## Waking up

Saving and short links need the database, which sleeps when nobody uses it, and by then the API's container has gone to sleep too. `node e2e/measure-waking.mjs save|<share code> [site]` measures how long a visitor waits then, and says at its top how to see that both sleep. Each row began with a paused database and without a running container, in a fresh browser, and *Save* was pressed as soon as the configurator showed it. That button is now *Make a short link* in the panel *Share*, and asks the API the same. The first three times are from Azure: from the container's log, and from the moment when the database was resumed.

| Date | Page | What | The API runs after | Its first question to the database after | The database is awake after | Done after |
|---|---|---|---|---|---|---|
| 2026-12-23 | `665ea76` | *Save* | 40 s | 45 s | 90 s | 102 s |
| 2026-12-23 | `2fdd72c` | Short link | 41 s | 49 s | 95 s | 105 s |
| 2026-12-23 | `2fdd72c` | *Save* | 15 s | 28 s | 72 s | 83 s |
| 2026-12-23 | `2fdd72c` | Short link | 15 s | 27 s | 89 s | 99 s |
| 2026-12-23 | `229cdcc`, live site | *Save* | 15 s | 19 s | 59 s | 73 s |
| 2026-12-23 | `229cdcc`, live site | Short link | 43 s | 47 s | 117 s | 124 s |

The page of `2fdd72c` ran on this computer and asked the API online. No try showed an error, and each opened or stored the right build.

- **Azure's part is the largest and changes most.** Fetching the image takes 5 to 9 s. The container is then created after 6 to 8 s in four of eight starts, and after 31 to 36 s in the other four. Nothing in this repository explains the difference.
- **The API needs 4 to 13 s for its first question**, because it compiles its code while it runs, on a quarter of a processor. Compiled ahead of time (`PublishReadyToRun`), its first answer took 1.8 s instead of 4.2 s on a quarter of this computer's processor, for an image of 126 MB instead of 118 MB. That is not used, because it saves a few seconds of about a hundred.
- **The database needs 40 to 46 s** from the first question on in four of the six rows, and 63 and 70 s in the other two. Azure holds each question for 13 to 16 s and then refuses it, often also when the database has woken up meanwhile. So the page asks again a second later, and has its answer 7 to 14 s after the database is awake.
- **All of them at their slowest** would make about 140 s. The page asks for three minutes before it gives up.
- **Most visitors wait less for a short link of their own:** the options of a car already wake both, so the time that somebody needs to choose a paint counts.
- **Nobody has to wait with nothing to do** since 25 December 2026: *Copy link* needs no database, and whoever makes or opens a short link can look around until it is here.
