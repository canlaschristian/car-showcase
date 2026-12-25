# 20. Three quality levels, chosen by the frames

Date: 2026-12-24, changed on 2026-12-25. Status: accepted.

## Context

The same hall has to run on a desktop with a graphics card, on a laptop and on a phone, and [section 3.6](../../PLAN.md#36-performance-budget) has a goal for each. Most of the work for a picture grows with its pixels, and a phone's screen has more of them than a desktop's of 1920 × 1080. The glow around the lamps goes over the whole picture several times.

Two things make it hard to choose the right level before the first picture:

- **A browser does not say how fast the device is.** At most it names the graphics card, and Safari calls each of them "Apple GPU".
- **The speed changes.** A warm phone gets slower. And an iPhone that saves its battery draws 30 frames a second, however little there is to draw: in milestones 3 and 4 it took the same 33 ms on High and on Low ([numbers](../performance.md#frames)).

## Decision

- **Three levels** ([the table in section 2.4](../../PLAN.md#24-the-3d-engine)). A computer with a mouse starts on High and a device that is touched on Medium. No device starts on Low. The levels differ in the number of pixels, in the glow and in the model of the cars nearby.
- **From then on the frames decide.** The engine watches two seconds at a time. When the middle frame took longer than 22 ms, fewer than 45 come in a second, and the engine goes one level down, at most once every 5 s. Only frames that follow each other directly count, and none while a model comes, because those say nothing about the level.
- **It goes to the right level at once.** A frame takes about as long as it has pixels, and the engine knows how many each level draws in this window. So it skips a level whose frames should still be late: 50 ms on High in a large window are about 36 on Medium and 22 on Low, and it goes from High to Low in one step. It tries a level whose frames should take at most 26 ms, a little more than in time, because a lower level also has less glow.
- **When a step does not help, the next one is tried too.** It has helped when the middle frame takes at most 90% of the time on the level that the engine came from, or 22 ms. One step can save too little to be seen: a screen of 60 Hz shows a frame after 16.7 or 33.3 ms and nothing in between.
- **The street is where it finds out.** Nothing moves there while the visitor reads, so no frame would say anything before the opening is on its way. So the engine draws the street again and again, once all else is done, until it knows: for two seconds on a device that is quick enough. After that the street rests, and costs nothing.
- **The browser remembers the level that the engine found**, with the day, and the next visit starts there. After 30 days it starts one level higher: perhaps the computer was only busy that day. *Automatic* in *Settings* forgets it. When no lower level had helped, there is nothing to remember.
- **When Low does not help either, all of it is taken back.** Then something else sets the pace, such as a phone that saves its battery. The engine goes back to the level that it came from, which looks better at the same speed, and stays there for the visit.
- **It never goes up by itself** during a visit.
- **The visitor has the last word.** *Settings* has *Automatic* and the two ends, *Best* and *Save battery*. *Medium* stands there only for whoever has chosen it in the address or at an earlier visit: a level between the two is no choice that anybody can judge. The browser keeps the choice for the next visit, and no slow frame changes it.
- **A graphics card that has dropped the picture** gets it back one level lower, because the usual reason is its memory. When it does not come back at all, still pictures take its place, and the next load of the page starts on Low, whatever the visitor or the engine had chosen before. After the second time the page starts no engine until the visitor asks for it, and then on Low once more. Only the tab remembers that, so the next visit begins as usual.
- **The pictures in the models stay WebP.** KTX2 would keep them compressed on the graphics card too, at a quarter of the memory: about 40 MB less of the 94 MB that all pictures take at most on a phone on Medium. That is worked out from their sizes, because no KTX2 version was built. But an iPhone 14 never ran out of memory, also not with the 178 MB of High, and while a car loads it hardly stutters ([numbers](../performance.md#tours)): in a whole tour over Wi-Fi 5 such frames came late, the longest after 38 ms. For that saving every visitor would load about 0.25 MB more, the program that unpacks KTX2, and larger models. The baked light would lose its soft gradients, so it would have to stay WebP anyway.

## Alternatives

- **A list of graphics cards** with a level for each. Safari hides the name, and such a list is out of date every year.
- **A test behind the loading screen.** Every visitor would wait for it, and it would measure a phone that is still cool. The street needs no such wait: the test runs while the visitor reads, and the frames go on deciding afterwards.
- **A picture whose size changes a little all the time.** It would fit every moment best. But each change needs new layers in the graphics card's memory, the car would turn softer and sharper before the visitor's eyes, and no test could say which picture is the right one.
- **Going up again when there is time to spare.** A screen of 60 Hz shows a frame every 16.7 ms on each level, so the frames on Low do not say how long one on High would take. Finding out by trying would change the picture every few seconds.

## Consequences

- **There are three pictures to look after** instead of one. Every browser test names its level in the address (`quality=`), and one checks the step down with frames that are really late.
- **A device that is too slow** changes its level once, on the street, and at the next visit not at all. Who opens the hall within the first two seconds, or enters by a link to a car, still sees the change on the way. A computer that saves its battery shows two changes, to Low and back to High, about 4 s after the street is complete.
- **The first picture of the street is drawn about 120 times more** than it was, once for each device that is quick enough, and never again after that.
- **When to think again about the levels:** when laptops step down as a rule. Then a computer without a graphics card of its own should start on Medium, if the browser can tell them apart by then.
- **When to think again about KTX2:** when phones drop the picture in normal use, or when more cars or larger pictures are to stand in the hall at once.
