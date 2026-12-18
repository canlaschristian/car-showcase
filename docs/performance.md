# Performance

Every measurement goes here: date, commit, device, level and numbers ([section 3.6 of the plan](../PLAN.md#36-performance-budget)). The goals:

| Device | Level | Goal | Not acceptable |
|---|---|---|---|
| Desktop with graphics card, 1080p | High | No frame longer than 16.7 ms | Below 60 frames a second |
| Mid-range laptop, 1080p | High or Medium | 60 frames a second | Below 45 |
| Mid-range phone | Medium or Low | 45 frames a second | Below 30 |

The heaviest view is the front of the first car with the whole hall behind it: at most 260 draw calls and 500,000 triangles on High, the floor's mirror image included.

## How to measure

1. Open the hall with `?perf` at the end of the address, for example <https://longhall.canlaschristian.workers.dev/hall?perf>. Add `&quality=low` to start on Low. A panel at the top right shows what the frames of the last second cost. With `?perf` the hall is drawn frame after frame, also when nothing moves, so that there is something to measure.
2. On a computer, make the window fill the screen (F11) and leave the mouse still.
3. Wait five seconds in the doorway, and write down the four values. Then choose **Front** under the car and do the same there.
4. Switch the level in the panel, and measure both places again.

What the panel shows:

- **Frame**: the middle frame time of the last second, and the slowest. A screen that shows 60 frames a second gives about 16.7 ms even when the computer could do more. The slowest frame is what the goal of the desktop is about. A frame that misses its turn takes twice the screen's time, 33.3 ms at 60 frames a second, so a slowest frame of 16.8 ms on such a screen is its own time plus a little measuring noise.
- **Graphics**: how long the graphics card worked on a frame. Many phones, and the browser of the tests, cannot measure it. The panel then says "not available", and the cell here stays empty.
- **Draw calls** and **triangles**: everything the last frame drew, in all its passes, the floor's mirror image included.

A phone shows the panel on its own screen. To see its messages as well, connect it by USB and open `chrome://inspect` in Chrome on the computer.

## Files

Made by `assets/pipeline/build-car.mjs`. The budgets are those of section 3.6.

| Date | File | Size | Triangles | Draw calls | Budget |
|---|---|---|---|---|---|
| 2026-12-18 | `stand-in/v1/hero.glb` | 2.25 MB | 150,789 | 40 | 4.1 MB, 155,000, 45 |
| 2026-12-18 | `stand-in/v1/lite.glb` | 1.45 MB | 82,142 | 40 | 2.4 MB, 85,000, 45 |
| 2026-12-18 | `stand-in/v1/far.glb` | 0.41 MB | 30,220 | 15 | 0.6 MB, 32,000, 18 |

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

The 180 Hz lines were read through the browser extension, once a second for five seconds at each place. Their frame times stayed the same in all five seconds, and their graphics time is the middle of the five readings.

Milestone 3 skipped the laptop, because none was at hand.

The iPhone drew 30 frames a second at every place and on both levels, with Low Power Mode on and off, its battery at 5 to 10% and not charging. In the same browser a page without 3D, [TestUFO](https://www.testufo.com), ran at 60 frames a second, so the hall's own work holds the frames back: it takes more than 16.7 ms a frame even on Low, which draws less than half the triangles and a quarter of the pixels of High. Something that does not shrink with the level takes the time. Milestone 10 finds it. Brave on an iPhone runs on Safari's engine, which gives times in whole milliseconds and cannot measure the graphics time.
