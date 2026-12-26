# 10. 3D tested through state, not screenshots

Date: 2026-12-18. Status: accepted.

## Context

The browser tests run on GitHub's machines, which have no graphics card. There Chromium draws with SwiftShader, a graphics card made of software: a frame of the hall takes about 0.2 s, and the picture differs a little from that of a real card. The build that the tests use must be the build that goes online ([testing](../testing.md#on-github)).

## Decision

Every build shows the engine's state as `window.__showroom`: where the visitor is and whether the camera has arrived, the hall position, the quality level, the frames drawn so far, the shapes and pictures on the graphics card, the model files in the picture, and the problems. It can only be read: each read gets a copy. The browser tests wait until this state matches, and then check it. The engine's own tests run without a browser, with a painter that counts what it would draw. Whether the picture looks right is judged by eye on a real machine, next to frames of the video.

## Alternatives

- **Compare screenshots with stored pictures.** SwiftShader draws a little differently from real cards, so a test would need a tolerance. A small tolerance fails by chance, a large one lets real faults through, and every wanted change means new stored pictures.
- **A test build with extra hooks.** Then the tests would check a different build from the one that goes online.
- **Read single pixels from the canvas.** Slow, and it breaks when the camera moves by a pixel.

## Consequences

- The tests are quick and do not fail by chance, and they say what is wrong: a missing file, a camera in the wrong place, memory that was not given back.
- They do not see what the picture looks like. A wrong colour or a missing glow passes them. So the "Accepted when" lines of the plan ask for screenshots next to the video and for numbers from the `?perf` panel. Since version 1.0 there is a better reference than the video, the version that is online: `node e2e/compare-pictures.mjs` takes the same ten pictures from both on a real graphics card, on High and on Low, and shows a person where they differ. No picture is stored, and no test asks it, for the reasons above.
- The state is public on the live site. Rule 9 applies to it: no secrets and no personal data.
