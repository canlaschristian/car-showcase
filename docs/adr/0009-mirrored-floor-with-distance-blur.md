# 9. Mirrored floor with distance blur

Date: 2026-12-18. Status: replaced by [ADR 12](0012-factory-hall-in-baked-light-on-a-matte-floor.md): since milestone 4 the floor mirrors nothing.

## Context

In the video the floor is dark polished concrete. It mirrors the light strips and the cars: sharp close to the camera, softer farther away. Much of the look of the hall comes from it. Three.js has a sharp mirror, `Reflector`, but no floor that blurs its mirror image with distance. A mirror is expensive, because the scene is drawn a second time.

## Decision

The floor is a `Reflector` with a shader of its own (Appendix B of the plan). Before the floor is drawn, the scene is drawn from below into a picture of its own, which keeps smaller copies of itself (mipmaps). The shader takes the blur from those copies: the farther a point of the floor is from the camera, the smaller the copy. It reads each of the two nearest copies on its own grid of pixels and mixes the results, because every simpler way left a pattern: ladders, a weave or swirls. The same shader draws the slab joints, 4 m apart.

The mirror sees a lighter scene than the visitor. On High it shows the hall and the far copy of each car, at half the width and height of the picture. On Low it shows only the lamps, at a quarter of them. `createStageKit(level)` holds these settings.

## Alternatives

- **Screen-space reflections** mirror only what is on the screen. The strips overhead mostly are not, so the floor would lose its main reflection.
- **An environment map on the floor** mirrors from one point. On a large flat floor the reflections would not stand under the things they mirror.
- **A reflection painted into a texture** cannot follow a car that changes colour, or walls that open.
- **A blur pass over the mirror image** blurs everywhere alike, and costs passes of its own.
- **No mirror, only a glossy floor**, did not look like the video.

## Consequences

- In the test of the plan the mirror nearly doubled the work: 140 draw calls and 225,000 triangles without it, 264 and 449,000 with it. Leaving the detailed car out of the mirror image brought that down to 149 and 226,000.
- Each car therefore stands in its bay twice: the detailed copy for the visitor, and the far copy for the mirror.
- The mirror image is drawn and its copies are made for every frame, which phones feel first. Think again if a phone cannot hold 30 frames a second even on Low.
