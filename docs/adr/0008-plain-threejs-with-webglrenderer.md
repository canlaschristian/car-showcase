# 8. Plain Three.js with WebGLRenderer

Date: 2026-12-18. Status: accepted.

## Context

The hall needs a floor that mirrors it, and a glow around the lamps (bloom) followed by tone mapping. In Three.js the mirror is `Reflector`, and bloom with tone mapping comes from the `postprocessing` library. Both work only with `WebGLRenderer`. The page itself is Angular, and rule 2 of `CLAUDE.md` keeps the two apart: Angular never imports Three.js, the engine never imports Angular, and they share one file, `contract.ts`.

## Decision

The engine is plain TypeScript with Three.js 0.187 and its `WebGLRenderer`. Angular sees only the `ShowroomEngine` interface of `contract.ts`, sends commands and listens to events. ESLint checks the border. All WebGL work sits behind one small interface, `Painter`: the renderer, the passes of the picture, the environment maps and the measuring. The engine is a file of its own (744 KB, 156 KB on the way), which the browser fetches only when a page shows the hall.

## Alternatives

- **angular-three**, which writes a Three.js scene as Angular templates. The scene would then live inside Angular's components and change detection, against rule 2, and the engine could be tested only together with Angular. It is also one more library that has to keep up with both Angular and Three.js.
- **WebGPU** (`WebGPURenderer`). `Reflector` and `postprocessing` do not work with it, and [users report slower frames with many objects](https://discourse.threejs.org/t/webgpurenderer-2x-slower-cpu-and-5-10x-slower-first-frame-than-webglrenderer-on-many-mesh-scenes-r183-same-on-both-backends/91904). On a browser without WebGPU it would use WebGL 2 anyway.

## Consequences

- The engine is tested without a browser: the tests hand in a painter that only counts and a clock that a test turns by hand. There are more than 200 of them.
- A browser without WebGL 2 gets `NullShowroom`, which draws nothing, and the page says so. Since 25 December 2026 it also takes the place of an engine that cannot start, or whose graphics card has given up. Still pictures of the cars stand in for the 3D picture then.
- Moving to WebGPU later means a new painter, a new floor and new shaders, because the shaders of Appendix B are written in GLSL.
- Think again when Three.js offers a mirror and bloom for WebGPU that are as good, and as fast on phones.
