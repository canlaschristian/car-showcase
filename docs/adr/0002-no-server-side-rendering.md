# 2. No server-side rendering

Date: 2026-12-17. Status: accepted.

## Context

Angular can draw its pages on a server first, so that text shows before the JavaScript has loaded and search engines can read it. Here almost everything a visitor sees is a 3D canvas. A server cannot draw it, and the pages around it hold little text.

## Decision

The app is built as plain files and runs in the browser only. Every address of the app gets the same `index.html`. The title, text and picture for link previews are written into that file, because preview services do not run JavaScript. Since 25 December 2026 the Worker puts those of the address in their place ([ADR 23](0023-the-worker-writes-the-link-preview-of-each-address.md)).

## Alternatives

- **Render every page on a server.** Every visit would then use one of the 100,000 free Worker calls a day, all code would have to run in two places, and the canvas would still be empty.
- **Render only the plain pages (Credits, About) during the build.** Possible later without a change of hosting, but two pages are not worth a second way of building now.

## Consequences

- A deploy is a folder of files, and going back is switching to the previous folder.
- No words show before the JavaScript has loaded, so its size has a budget: 0.5 MB compressed. A picture needs no JavaScript: since December 2026 the street, the hall and each car show a still picture until the 3D picture is complete ([ADR 24](0024-a-still-picture-until-the-3d-picture-is-complete.md)). `index.html` holds the first two, and the Worker writes the car of the address into it.
- Think again if single cars should be found by search engines. For a preview of its own a car needs no page drawn on a server: until 25 December 2026 every address shared one, and since then the Worker writes it ([ADR 23](0023-the-worker-writes-the-link-preview-of-each-address.md)).
