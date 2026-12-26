# 16. Bay positions in the hall file, camera views in the database

Date: 2026-12-21. Status: accepted.

## Context

To show a car, the engine needs two kinds of numbers. One kind says where the car stands: the point of its bay, the light wall behind it, the lamps above it, and the camera points of the walk through the hall. The other says from where the visitor sees it: the six views around the car, each an angle around it, a height, a distance, a point to look at and a lens.

The first kind belongs to the building. `hall.py` builds the hall from `assets/blender/hall.json`, and `bake.py` bakes its light for exactly those places ([ADR 12](0012-factory-hall-in-baked-light-on-a-matte-floor.md)). A bay that moved somewhere else would stand where no baked spotlight shines. The second kind is something that a visitor chooses. Whatever a visitor can choose is a row in the database, not a case in the code (rule 3 in `CLAUDE.md`), and a view's code is part of a share link (`?v=side`), so it must never change (rule 4). Cars differ in size: a long car needs a farther camera than a short one.

## Decision

- **The hall file holds every place.** Its empties `Bay_01` to `Bay_05` mark where the middle of a car stands, `Wall_Bay_01` to `Wall_Bay_05` its light wall, and `Cam_Doors`, `Cam_Hall_Start`, `Cam_Hall_End` and `Cam_Outside` the camera points. The engine finds them by name ([the names](../models.md#in-the-file-of-the-hall)).
- **The database only names a bay.** A row of `Bays` holds the name of its empty and its order, and a car names its bay. It holds no coordinates.
- **The database holds the views.** Each car has its rows in `CameraPresets`: a code, a label, the angle around the car, the height above the floor, the distance, the height of the point that the camera looks at, the lens, the order, and for a view of the wheels how far the front axle lies from the middle of the car. They come from the car's seed file and reach the page in the catalogue file.
- **The engine turns a view into a camera** around the car's bay ([the engine](../engine.md#the-camera)). The view's lens is the narrowest that the engine uses: it widens it until all 8 corners of the car's box fit the part of the picture that no panel covers. So one row serves a desktop and an upright phone. A view of the wheels cuts the car off on purpose. There the lens fits both wheels of the near side, or, where they would come out smaller than 130 px, as on a phone, the camera looks at the front wheel through the lens of the row (`camera/wheels.ts`).
- **The walk through the hall follows from the hall file too.** Hall position 0 is the doorway, and position k stands 12 m before bay k, turned 16° towards it. The engine works that out from the camera points and the side of each bay, so a new bay needs no code for the walk. Two things have to follow the hall file, though: the order of the rows in `Bays`, and the number of places that the shader of the floor has for the shadows in the bays, so far five (`stage/lamp-shadows.ts`). `check-models.mjs` compares all three, on GitHub too, and says what to do.

## Alternatives

- **Coordinates in the database.** Then the hall would have two descriptions to keep equal. A bay moved in the database would stand outside its baked light, its spotlights and its light wall, and nothing would notice.
- **Views as empties in the hall file**, five camera points beside each bay. A view would then belong to a bay, not to a car, and it could not fit each car's size. A visitor's choice would live outside the database, and a share link would depend on the hall's file.
- **Views worked out from the car's box alone**, without rows. Each car would then be framed by a formula. No car could be given a farther or a lower view, for example for its top.

## Consequences

- **A new version of the hall can move its bays** without a change of the database, as long as the names stay.
- **A new car needs only rows** while a bay is free: its seed file names its bay and holds its views. A sixth car needs a new version of the hall first, and one more place in the shader of the floor.
- **The lens of a view is a lower limit,** not the lens that a visitor always sees. On an upright phone the Porsche's top view uses 66° instead of its 55°. Only for both wheels it can become narrower than its row, down to 21°.
- **The engine checks the views** in its tests: the camera stays clear of the car, the columns, the walls and the ceiling on every path between two places and at every distance of the six views (`camera/clearance.spec.ts`). Those tests read the views of each car from its seed file, for the bay where it stands. So a view row that would put the camera into a wall fails in the tests, not online.
- **When to think again:** when bays should be arranged without a new hall file, for example by somebody who runs the showroom, or when the right view of a car depends on its bay.
