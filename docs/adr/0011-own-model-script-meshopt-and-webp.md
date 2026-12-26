# 11. Own model script, with Meshopt and WebP

Date: 2026-12-18. Status: accepted.

## Context

A downloaded car is too heavy for a web page: the Khronos car that stands in for the Porsche has 11.8 MB and 213,000 triangles. The page needs three files of each car with budgets of their own ([the budget](../performance.md#the-budget)): `hero` for the car the visitor looks at, `lite` for the Low level, and `far` for the floor's mirror image and for cars far away. The app also finds parts by their names. It turns `Wheel_FL`, hides `Part_` objects and paints `Body_Paint`, so those names must survive.

## Decision

`assets/pipeline/build-car.mjs` builds the three files with single steps of glTF Transform: it removes what the app never uses, groups the meshes by part, joins them only within a part, simplifies to the triangles of each level, shrinks the pictures and stores them as WebP, and compresses the shapes with Meshopt. It refuses to overwrite a file that exists, and prints the size, triangles and draw calls of every file. From milestone 5 on, `check-models.mjs` holds them against the budget. The hall goes through the same script, only compressed.

## Alternatives

- **`gltf-transform optimize`** runs a fixed chain with one setting for the whole file. It joins meshes across parts, which loses the names the app needs, and it makes one file, not three.
- **Draco** compresses only the shapes, and its decoder is a further 286 KB of WebAssembly plus 59 KB of code, fetched while loading. Meshopt's decoder is 29 KB and part of the engine.
- **KTX2 pictures** stay compressed on the graphics card and so need less of its memory, but the files are larger than WebP, and they need a decoder of their own. Milestone 10 decides between WebP and KTX2 for phones (ADR 20).

## Consequences

- From the Khronos car the script made `hero` with 2.25 MB, 150,789 triangles and 40 draw calls, `lite` with 1.45 MB, and `far` with 0.41 MB and 30,220 triangles. All three are within budget.
- A new rule for all models is one change in one place, and its tests run on a made-up car.
- WebP pictures are unpacked on the graphics card. A 1024-pixel picture takes about 5 MB there, whatever the file size.
- **The files travel packed** since 25 December 2026. Cloudflare compresses no GLB on the way, and gzip still takes 21% off a file that Meshopt has compressed. So the page's build puts a packed copy beside each file (`web/tools/pack-models.mjs`), and the page unpacks it with what every browser has for that, without a decoder of its own. The build does it, not `build-car.mjs`: the files in git stay as they are, as rule 5 asks, and the copies are never in git. An older page that is still open finds the files that it knows.
- Think again if phones run out of memory for pictures, or if glTF Transform changes its steps.
