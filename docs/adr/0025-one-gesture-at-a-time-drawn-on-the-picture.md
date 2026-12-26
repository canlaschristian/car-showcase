# 25. One gesture at a time, drawn on the picture

Date: 2026-12-26. Status: accepted.

## Context

On the floor of the hall lay a card: *Five cars are waiting* with a button in the doorway, and at each car its name, its power and its price with a link. Above it, and at a car, a box with a sentence said how to move. So the page explained the picture in boxes, as any page does, and covered a part of it.

What others have found out about hints:

- **One at a time, at the moment when it helps, short, and more drawing than words.** A layer that explains everything at the start is closed and forgotten, and a hint that looks like a button gets pressed (Nielsen Norman Group on [overlays](https://www.nngroup.com/articles/mobile-instructional-overlay/) and on [help at the right moment](https://www.nngroup.com/articles/onboarding-tutorials/)).
- **Viewers of 3D models do just that.** [Google's](https://modelviewer.dev/docs/index.html) shows a moving hand until the first touch, and [Sketchfab's](https://sketchfab.com/blogs/enterprise/optimize-integration-3d-models) a hand with two arrows and three words, without a box.
- **What moves by itself ends within five seconds** ([WCAG 2.2.2](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html)), and what comes under the mouse goes with Escape ([1.4.13](https://www.w3.org/WAI/WCAG22/Understanding/content-on-hover-or-focus.html)).

## Decision

- **No card. One hint at a time** lies on the picture (`ui/hint.ts`): a small drawing that moves as the hand does, and up to six words, without a box. In the hall it teaches to walk, and then to open a car. At a car it teaches to turn it, and then to come closer.
- **Doing it takes it away, not a clock.** Whoever has walked, by hand, with a key or with the dial, knows it, and in this visit the hint does not come again (`hint` in `data/scene-store.ts`).
- **It speaks to the hand that is there.** For a mouse it says *Scroll*, *Click* and *Drag*, and for a finger *Swipe*, *Tap* and *Pinch*, each with its own drawing.
- **Beside the mouse stands what a click opens,** such as *View BMW M3* (`core/pointer-label.ts`). The mouse keeps the cursor of the system.
- **The dial names the cars.** In a narrow window it names the one ahead, above its line, and that name opens the car too.
- **Nothing depends on a hint.** *How to move* in *Settings* lists every gesture, and with the keyboard or a screen reader the names on the dial are links.

## Alternatives

- **The same card with a better look.** It repeats the name on the light wall behind the car, and covers the floor at every stop.
- **All gestures at once,** on a layer over the first picture. The visitor has to read it before they have a question, and it is gone when they have one.
- **A cursor of our own,** a ring with a word in it. It comes a frame late, and takes away the cursor that somebody has made larger for themselves.

## Consequences

- **The hall shows neither power nor price.** They stand on the page of the car, one click away.
- **A new gesture needs** a place in the order (`LESSONS`), a drawing and words for a mouse and for a finger, and a line in *How to move*.
- **A hint has no ground of its own,** so a dark edge carries it over a light picture. It is drawn with wider, fainter lines, because a blurred shadow held the picture for a tenth of a second when it came for the first time ([numbers](../performance.md#the-first-hint)).
