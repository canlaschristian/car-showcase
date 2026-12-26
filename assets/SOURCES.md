# Sources of models, fonts and pictures

Everything in this repository that somebody else made is listed here, with its author and its licence. The MIT licence in [LICENSE](../LICENSE) covers only the code of this project, not these files.

A car model is listed from the day of its download, after [these checks](../docs/models.md#check-a-model-before-you-download-it). The downloads stay outside git, in `assets/source/`. A model's files enter the repository when the car has been prepared for the hall, and "Changes" then says what was done to it.

The hall in `web/public/models/hall/` is the one model that this project makes itself. Its shapes and its baked light are this project's own, so the MIT licence covers them like the code. From milestone 4 on its surfaces also show photos of brick, concrete and asphalt, which are listed under [Surface pictures of the hall](#surface-pictures-of-the-hall). `assets/blender/hall.py` builds the hall in Blender from its design file, `assets/blender/hall.json`, `assets/blender/bake.py` bakes its light, `assets/blender/export.py` exports it, and `build-car.mjs` compresses it. `assets/pipeline/build-hall.mjs` does all four. The Blender file and the export stay outside git, in `assets/source/hall/`, because the scripts can make them again at any time.

## Porsche 911 Turbo 3.0 (1975)

- **Page, author:** ["FREE 1975 Porsche 911 (930) Turbo"](https://sketchfab.com/3d-models/8568d9d14a994b9cae59499f0dbed21e), [Lionsharp Studios](https://sketchfab.com/lionsharp)
- **Licence:** [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- **Author's note:** the design of the car belongs to Porsche AG
- **Downloaded:** 18 December 2026, screenshots in `assets/source/porsche-911-turbo-1975/` (`page.png`, `page-2.png`)
- **Files:** two archives in the same folder
  - `free-1975-porsche-911-930-turbo.zip`, the author's Blender file with 33 pictures. Two pairs of pictures in it share a name (`930_rim_AO.png` and `930_tire_AO.png`), so unpack it with a tool that keeps both. SHA-256 `9e0b148cf5cabe60661a0bfd64d3f9af939ccbb74d5bb4f9eeba85a930d45d7f`
  - `free_1975_porsche_911_930_turbo.zip`, Sketchfab's glTF version with its `license.txt`. SHA-256 `cc42cc70a8a3a43f089e91989b899615259490f89035dda99a2ef01b4b040729`
- **Made by the author:** the download holds the author's own Blender file, and the page describes how the model was built
- **NoAI mark:** none on 18 December 2026, nor on 20 December 2026, the day it was prepared
- **Changes:** `assets/blender/prepare_car.py` in Blender 5.2, with the recipe `assets/blender/cars/porsche-911-turbo-1975.json`, on a copy of the glTF version, in eight stages:
  1. Tidy: deletes the clear coat shell (Three.js makes its own), the shadow under the car, a second glass over the lamps, the air freshener on the mirror, the crest on the front lid, the raised turbo lettering on the engine lid and the stickers (a dealer's, the BRD oval, the seals of the plates). Thins the grilles of the engine lid from 32,822 to 16,410 triangles, and joins the pieces of each part: 177,214 triangles instead of 241,260
  2. Size: scales the car by 0.8789 to the real wheelbase of 2.272 m. It is then 4.292 m long; Porsche says 4.291 m
  3. Wheels and brakes: straightens the front wheels, which were turned by 18.5°, hangs each rim and tyre from a point of its own that can turn, `Wheel_FL` to `Wheel_RR`, and adds a brake disc of 280 mm and a caliper behind each wheel
  4. Materials: gives the 13 materials [the names](../docs/models.md#in-the-file-of-a-car) that the engine looks for. Paint, glass, chrome, the black trim and the number plates become plain colours without pictures, so the plates are blank. The car then uses 8 of the model's 33 pictures
  5. Lamps: makes the head and tail lights parts of their own that glow, and gives every name letters, digits and underscores only
  6. Cover lettering: paints over PORSCHE on the reflector between the tail lights, BOSCH on the headlights and the tyre maker's lettering on the side walls, in the colour pictures and in the bumps. The covered pictures are new files beside the Blender file
  7. and 8. Check and Export: check the names the engine looks for, and write `export.glb`

  `build-car.mjs` then makes `web/public/models/porsche-911-turbo-1975/v2/` with fewer triangles and smaller pictures: `hero.glb` 2.00 MB and 149,999 triangles, `lite.glb` 1.04 MB and 79,999, `far.glb` 0.32 MB and 29,990. For hero and lite it weighs the normals too when it removes triangles, so that the turn of the light stays in the folds of the paint and does not spread over the lids as dark streaks
- **Its rim for other cars:** `assets/blender/export_rim.py` takes the front left rim, `Rim_FL`, from the prepared Blender file into `assets/source/rims/turbo/` (`work.blend`, `export.glb`), and leaves the car's file as it was. It is 460 mm across and 208 mm wide, with 8,196 triangles and the 3 pictures of the rim. `build-car.mjs` makes `web/public/models/rims/turbo/v1/rim.glb` from it, 0.12 MB with all 8,196 triangles, which the BMW can wear as `rims-turbo`. Taking the Porsche down takes this rim down too
- **Watch out:** at the real wheelbase the body is 1.895 m wide and 1.262 m high, about 12 cm wider and 5 cm lower than the real car, which is 1.775 m wide and 1.311 to 1.320 m high ([Wikipedia](https://en.wikipedia.org/wiki/Porsche_930), [auto-data.net](https://www.auto-data.net/en/porsche-911-coupe-type-930-3.0-turbo-260hp-6649)). It keeps the author's proportions, because a narrower body would make the round headlights oval. The black guard in front of each rear wheel lies 1.3 mm above the paint, less than `lite.glb` may move a surface, so in `v1` the paint showed through it in spots. Since `v2` the steps leave both as they are there

## BMW M3 E30 (1986)

- **Page, author:** ["[FREE] BMW M3 E30"](https://sketchfab.com/3d-models/ac3c7013434e403e8faff87948caf422), [Martin Trafas](https://sketchfab.com/TinoD2). In the download's `license.txt` the same author name stands with the profile address `sketchfab.com/Bexxie`, which no longer exists
- **Licence:** [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- **Author's note:** none
- **Downloaded:** 18 December 2026, screenshots in `assets/source/bmw-m3-1986/` (`page.png`, `page-2.png`)
- **Files:** two archives in the same folder
  - `free-bmw-m3-e30.zip`, the author's Blender file with 26 pictures. SHA-256 `cdc4e0475f775487d2965f00d5d3b90bbd57a778c0be87a6660d7b92ae852e79`
  - `free_bmw_m3_e30.zip`, Sketchfab's glTF version with its `license.txt`. SHA-256 `a427cd6d761619793ba5d2109098454f499f8a0c05404afdfbbfa2510f38e885`
- **Made by the author:** the download holds the author's own Blender file, and the page links to that file as well
- **NoAI mark:** none on 18 December 2026, nor on 21 December 2026, the day it was prepared: neither among the tags nor in the page's source text, read while signed out, nor in Sketchfab's API
- **Changes:** `assets/blender/prepare_car.py` in Blender 5.2, with the recipe `assets/blender/cars/bmw-m3-1986.json`, on a copy of the glTF version, in eight stages:
  1. Tidy: deletes the roundels on the bonnet and the boot lid, the M3 badges on the grille and the boot lid, and the brake maker's name on the four calipers, and closes the holes under the roundels with the paint. Joins the pieces of each part: 114,455 triangles instead of 117,261
  2. Size: scales the car by 0.9899 to the real wheelbase of 2.565 m. It is then 4.318 m long; BMW says 4.345 m
  3. Wheels and brakes: straightens the front wheels, which were turned by 28.7°, hangs each rim and tyre from a point of its own that can turn, `Wheel_FL` to `Wheel_RR`, and gives the car's own brake discs and calipers the plain colours of the app's
  4. Materials: gives the 11 materials that remain [the names](../docs/models.md#in-the-file-of-a-car) that the engine looks for. Paint, glass, chrome and the black and dark trims become plain colours without pictures. The car then uses 7 of the model's 18 pictures
  5. Lamps: makes the head and tail lights, which are faces of the body, parts of their own that glow
  6. Cover lettering: paints over the roundel on the wheels' centre caps, in the colour, gloss and bump pictures of the rims. The covered pictures are new files beside the Blender file
  7. and 8. Check and Export: check the names the engine looks for, and write `export.glb`

  `build-car.mjs` then makes `web/public/models/bmw-m3-1986/v1/` with smaller pictures, and with fewer triangles for lite and far: `hero.glb` 1.49 MB and 114,455 triangles, `lite.glb` 1.01 MB and 79,999, `far.glb` 0.34 MB and 30,000
- **Its rim for other cars:** `assets/blender/export_rim.py` takes the front left rim, `Rim_FL`, from the prepared Blender file into `assets/source/rims/mesh/` (`work.blend`, `export.glb`), and leaves the car's file as it was. It is 434 mm across and 247 mm wide, with 3,840 triangles and the 3 covered pictures of the rim. `build-car.mjs` makes `web/public/models/rims/mesh/v1/rim.glb` from it, 0.13 MB with all 3,840 triangles, which the Porsche can wear as `rims-mesh`. Taking the BMW down takes this rim down too
- **Watch out:** at the real wheelbase the body is 1.727 m wide and 1.338 m high, about 5 cm wider and 3 cm lower than the real car, which is 1.680 m wide and 1.370 m high ([auto-data.net](https://www.auto-data.net/en/bmw-m3-coupe-e30-2.3-200hp-30376)). Its tyres are 247 mm wide at the front and 252 mm at the rear, where the real car has 205/55 VR15 on all four. It keeps the author's proportions, as the Porsche does

## Mazda RX-7 FD (1992)

- **Page, author:** ["Mazda RX-7"](https://sketchfab.com/3d-models/45cb02e634ed477a9a04bb19813443f2), [wallon](https://sketchfab.com/realwallon)
- **Licence:** [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- **Author's note:** none
- **Downloaded:** 18 December 2026, screenshots in `assets/source/mazda-rx7-1992/` (`page.png`, `page-2.png`)
- **Files:** two archives in the same folder
  - `mazda-rx-7.zip`, the author's FBX file with 10 pictures. SHA-256 `41995226aaa82ce555b377e7b7b48f2afabf852d218005903f17530658407575`
  - `mazda_rx-7.zip`, Sketchfab's glTF version with its `license.txt`. SHA-256 `cb947091a70fb82f3a1ad3958a77208a5a5ab03263ba66e52d5a5470711591ce`
- **Made by the author:** the page says that the author modelled the car in Blender for practice and textured parts of it in Substance Painter
- **NoAI mark:** none on 18 December 2026, nor on 23 December 2026, the day it was prepared: neither among the tags nor in the page's source text, read while signed out, nor in Sketchfab's API
- **Changes:** `assets/blender/prepare_car.py` in Blender 5.2, with the recipe `assets/blender/cars/mazda-rx7-1992.json`, on a copy of the glTF version, in eight stages:
  1. Tidy: gives the brake discs, rims and calipers, which share one material and one picture with the tyres, materials of their own, and the panel under the rear bumper the black of the trim. Joins the pieces of each part: 361,450 triangles, as before
  2. Size: scales the car by 0.3906 to the real wheelbase of 2.425 m. It is then 4.300 m long; auto motor und sport says 4.295 m
  3. Wheels and brakes: the author's wheels are 704 mm high and 262 mm wide, and lean inwards by 4.3°. The recipe brings them to the size of the factory's tyres, 631 × 225 mm, and to its track, sets them upright, straightens the front ones, which were turned by 33.6°, and lowers the body by 41 mm with them. Each rim and tyre hangs from a point of its own that can turn, `Wheel_FL` to `Wheel_RR`, and the model's own discs and calipers get the plain colours of the app's
  4. Materials: gives the 14 materials [the names](../docs/models.md#in-the-file-of-a-car) that the engine looks for. Paint, glass, chrome, black trim, cabin and rims become plain colours without pictures. The car then uses 5 of the model's 7 pictures. Adds two blank number plates, for which the model has only the holders, and a lining in the cabin, which had neither a ceiling nor pillars inside, so that the paint showed there
  5. Lamps: makes the head and tail lights parts of their own that glow. The clear glass over the headlights gets the name `LampGlass_…`, which only `far.glb` leaves out
  6. Cover lettering: paints over the tyre maker's name on both side walls, in the colour picture and in the bumps. The covered pictures are new files beside the Blender file
  7. and 8. Check and Export: check the names the engine looks for, and write `export.glb`

  `build-car.mjs` then makes `web/public/models/mazda-rx7-1992/v1/` with fewer triangles and smaller pictures: `hero.glb` 1.38 MB and 149,998 triangles, `lite.glb` 0.80 MB and 79,997, `far.glb` 0.27 MB and 29,996
- **Watch out:** the front lip, the rear wing and the black mesh rims are the author's and not the factory's. They stay, because the model has nothing behind them that could take their place. The factory's figures are those of [auto motor und sport](https://www.auto-motor-und-sport.de/test/mazda-rx-7-1992/technische-daten/), because auto-data.net gives a wheelbase of 2.465 m, which fits neither them nor the model. The brake calipers sit behind the axles on the left side and before them on the right, as in the author's file: nobody sees both sides at once

## Audi R8 V10 (2015)

- **Page, author:** ["Audi R8"](https://sketchfab.com/3d-models/e17e438f076f4427a58d93aa779edaed), [wallon](https://sketchfab.com/realwallon)
- **Licence:** [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- **Author's note:** the page says that credit is not required. This project gives it anyway
- **Downloaded:** 18 December 2026, screenshots in `assets/source/audi-r8-2015/` (`page.png`, `page-2.png`)
- **Files:** two archives in the same folder
  - `audi-r8.zip`, the author's FBX file with 16 pictures. SHA-256 `1dc1a7b5402eb096e6dc82e27fe22ec3139c207f68ff67dd8ed43f1b02202eec`
  - `audi_r8.zip`, Sketchfab's glTF version with its `license.txt`. SHA-256 `5f3917a137ce31ea97bd1a50944dfa4b9d754215802a7167ce6307e199ac21b6`
- **Made by the author:** the page describes the model as the author's own project, and the file names a part "custom hood"
- **NoAI mark:** none on 18 December 2026, nor on 23 December 2026, the day it was prepared: neither among the tags nor in the page's source text, read while signed out, nor in Sketchfab's API
- **Changes:** `assets/blender/prepare_car.py` in Blender 5.2, with the recipe `assets/blender/cars/audi-r8-2015.json`, on a copy of the glTF version, in eight stages:
  1. Tidy: deletes the parts of a body kit, which are not from the factory: the wide arches at the front and the rear, the side skirts, the front lip with its fins and the two vents in the bonnet. Closes the holes of the vents with the paint, cuts off a corner of the side grilles that only the kit had covered, and tucks in the edge of the car's floor. Thins the five honeycomb grilles from 210,760 to 50,086 triangles and the calipers behind the spokes from 14,816 to 5,183. Joins the pieces of each part: 251,729 triangles instead of 446,488
  2. Size: scales the car by 0.0730 to the real wheelbase of 2.650 m. It is then 4.424 m long; auto-data.net says 4.426 m
  3. Wheels and brakes: the author's wheels are 704 and 728 mm high and 341 and 353 mm wide, and lean inwards by 3.5°, to fill the wide arches. The recipe brings them to the size of the factory's tyres, 654 × 245 mm at the front and 689 × 295 mm at the rear, and to its track, sets them upright, straightens the front ones, which were turned by 33.2°, and lowers the body by 28 mm with them. Each rim and tyre hangs from a point of its own that can turn, and the model's own discs and calipers get the plain colours of the app's
  4. Materials: gives the 17 materials [the names](../docs/models.md#in-the-file-of-a-car) that the engine looks for. All but the carbon fibre and the tyres become plain colours without pictures, so the number plate is blank. The car then uses 5 of the model's 12 pictures
  5. Lamps: makes the head and tail lights parts of their own that glow. The clear glass over them gets the name `LampGlass_…`, which only `far.glb` leaves out
  6. Cover lettering: flattens the tyre maker's name and the size on both side walls in the bumps. The covered picture is a new file beside the Blender file
  7. and 8. Check and Export: check the names the engine looks for, and write `export.glb`

  `build-car.mjs` then makes `web/public/models/audi-r8-2015/v1/` with fewer triangles and smaller pictures: `hero.glb` 1.41 MB and 149,985 triangles, `lite.glb` 0.84 MB and 82,357, `far.glb` 0.28 MB and 29,992
- **Watch out:** the six-spoke rims are the author's and not the factory's

## Lancia Delta HF Integrale Evo 2 (1993)

- **Page, author:** ["FREE Lancia Delta HF Integrale evo 2"](https://sketchfab.com/3d-models/85614131e0dc4613a948472aaa935fc7), [TARANTULA](https://sketchfab.com/begemot.988888)
- **Licence:** [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- **Author's note:** the model holds hidden hints at the author's next car
- **Downloaded:** 18 December 2026, screenshots in `assets/source/lancia-delta-integrale-1993/` (`page.png`, `page-2.png`)
- **Files:** two archives in the same folder
  - `free-lancia-delta-hf-integrale-evo-2.zip`, the author's FBX file with its pictures, packed in a second archive inside. SHA-256 `2bdb89c1f166c40796f4d5b209753a04eb94fe2601f02bc0dccf5f444920568d`
  - `free_lancia_delta_hf_integrale_evo_2.zip`, Sketchfab's glTF version with its `license.txt`. Its data file is called `ene.bin`, and `scene.gltf` asks for exactly that name, so do not rename it. SHA-256 `9aafb45081dc88d8a443a633a9fc8e92c092ea7815a44b685f8a7da17a10dcae`
- **Made by the author:** the page says that the car was modelled in Blender 3.1.2 and textured in Substance Painter and Photoshop
- **NoAI mark:** none on 18 December 2026, nor on 23 December 2026, the day it was prepared: neither among the tags nor in the page's source text, read while signed out, nor in Sketchfab's API
- **Changes:** `assets/blender/prepare_car.py` in Blender 5.2, with the recipe `assets/blender/cars/lancia-delta-integrale-1993.json`, on a copy of the glTF version, in eight stages:
  1. Tidy: deletes the rally parts, which are not from the factory: the four extra lamps with their holder and cable, the four mud flaps, the aerial and the roll cage. Deletes the stickers, one of which is the author's hint at another car, a charm on the mirror, the maker's and the model's badges, the rim maker's covers on the front wheels, the clear panes over the ribbed glass of the lamps, and the wires in the rear window, which are finer than a pixel. Joins the pieces of each part: 114,889 triangles instead of 149,561
  2. Size: scales the car by 1.0007 to the real wheelbase of 2.479 m. It is then 3.887 m long; auto-data.net says 3.898 m
  3. Wheels and brakes: hangs each rim and tyre from a point of its own that can turn, `Wheel_FL` to `Wheel_RR`, and adds a brake disc of 281 mm and a caliper behind each wheel, because the model has none
  4. Materials: gives the 14 materials [the names](../docs/models.md#in-the-file-of-a-car) that the engine looks for. Paint, glass, chrome, black trim, cabin, rims and the number plate become plain colours without pictures, so the plate is blank and the racing team's lettering is gone. The car then uses 4 of the model's 38 pictures
  5. Lamps: makes the head and tail lights parts of their own that glow. The ribbed glass over the headlights gets the name `LampGlass_…`, which only `far.glb` leaves out
  6. Cover lettering: paints over the tyre maker's names and stripes on the side walls, in the colour picture and in the bumps. The covered pictures are new files beside the Blender file
  7. and 8. Check and Export: check the names the engine looks for, and write `export.glb`

  `build-car.mjs` then makes `web/public/models/lancia-delta-integrale-1993/v1/` with fewer triangles and smaller pictures: `hero.glb` 1.36 MB and 115,977 triangles, `lite.glb` 0.87 MB and 79,995, `far.glb` 0.27 MB and 29,998
- **Watch out:** the wing on the roof stands raised, and the black rims with many spokes and the 241 mm wide tyres are the author's. The model has no front number plate and no holder for one

## Stand-in car: Car Concept

It stood in the Porsche's bay until milestone 5 brought the Porsche's own model. Its files stayed online for one more release, as rule 5 asks of a model that was online, and milestone 6 removed them and their credit. The download stays in `assets/source/stand-in/`.

- **Page, author:** ["Car Concept"](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept) in the glTF sample models of the Khronos Group. Its `metadata.json` names Eric Chadwick as the artist of model and textures, and Darmstadt Graphics Group GmbH as the owner, 2024
- **Licence:** [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). It leaves out the Khronos and 3D Commerce logos on the car, which are trademarks of the Khronos Group
- **Author's note:** none
- **Downloaded:** 18 December 2026, into `assets/source/stand-in/`, from commit `7d4ba189827916452eeadc82d4b712dbc6280a6f` of the repository, the last one that changed the model's folder (26 September 2026). That commit also keeps `LICENSE.md` and `metadata.json` as they were on the day
- **Files:** `CarConcept.glb` from the folder `glTF-Binary`, 11,778,688 bytes. SHA-256 `c272098089d78c5cd9fd9f24ff50ee8acf8d932c55f2d55fc10adb6c8998966b`
- **Made by the author:** a sample model that the Khronos Group publishes to show what glTF can do
- **NoAI mark:** does not apply, because the model is not on Sketchfab
- **Changes:** `rename-stand-in.mjs` gives the parts the names of this project and removes the three pictures with logos (the glow picture of `Rim1`, and the colour and the bump picture of the tyre sides), the number plate and the wipers. `build-car.mjs` then made `web/public/models/stand-in/v1/` with fewer triangles and smaller pictures

## Typeface: Mona Sans

The names on the light walls, in its widest cut, from milestone 5 on, and every text of the page since milestone 7. For the walls, `web/src/styles.css` offers the widest cut as a family of its own, `Mona Sans Wide`, because Safari cannot ask a canvas for wide type ([milestone 5 of the plan](../PLAN.md#milestone-5-the-first-real-car-in-its-bay)).

- **Page, authors:** [Mona Sans](https://github.com/github/mona-sans), "Copyright 2022 The Mona Sans Project Authors". The web files come from [Fontsource](https://fontsource.org/fonts/mona-sans), which makes them from the files in [Google Fonts](https://github.com/google/fonts)
- **Licence:** [SIL Open Font License 1.1](https://openfontlicense.org), with the Reserved Font Name "Mona". The package keeps the licence in its `LICENSE`. It asks for no credit on the site, so the font is not on the Credits page
- **Downloaded:** 20 December 2026, with npm: the package `@fontsource-variable/mona-sans` 5.3.1, pinned in `web/package-lock.json` with its checksum
- **Files:** the variable font with its widths and weights, one file for each group of letters. A browser loads only the files whose letters a page uses, so a page in Latin letters loads only the first:
  - `mona-sans-latin-wdth-normal.woff2`, 98,124 bytes, SHA-256 `5ea3740633e5ac7af56c13d7e8ec32bcae12e7723e53d34284469a8947ccb2f3`
  - `mona-sans-latin-ext-wdth-normal.woff2`, 32,800 bytes, SHA-256 `5658cdeea602a52f3e70a1a940fd7a7f05154651361e683f941afee32377425b`
  - `mona-sans-vietnamese-wdth-normal.woff2`, 13,812 bytes, SHA-256 `071ace1eaecee67939c3d7071aff711787309c13f85af76fbc1a212789b3f2bb`
- **Watch out:** a changed version of the files may not carry the name "Mona". These are unchanged: `Mona Sans Wide` and `Mona Sans Variable` are only the names under which the styles offer them
- **Changes:** none. The build copies the files as they are

## Surface pictures of the hall

Photos of real surfaces from [Poly Haven](https://polyhaven.com/license), for the factory halls of milestone 4 ([the brief](../docs/hall-brief.md)). Poly Haven publishes them under [CC0](https://creativecommons.org/publicdomain/zero/1.0/): anyone may use them for anything, without credit. This list names the authors anyway.

- **Downloaded:** 19 December 2026, from each page's files, into `assets/source/textures/<name>/`. Each set is the colour picture (`diff`) and one picture of ambient occlusion, roughness and metal (`arm`), as JPG at 2048 pixels, the asphalt at 1024. Every file matched the MD5 checksum that Poly Haven gives for it
- **Changes:** none yet. `build-car.mjs` puts them into the hall file as WebP of at most 1024 pixels

### Brick Wall 001: red brick

- **Page, authors:** [Brick Wall 001](https://polyhaven.com/a/brick_wall_001), photographed by Dimitrios Savva and processed by Rob Tuytel
- **Real width:** 3 m
- **Files:** `brick_wall_001_diffuse_2k.jpg`, SHA-256 `aefa7f3743282de2c7df4e4282c868de204239ac3c94e818b1ef74f2a2d74f1a`, and `brick_wall_001_arm_2k.jpg`, SHA-256 `0d6c6a14399c34350e4152680d95ed636a9bbd36db8e5ae05f68272d3f9520e2`

### Whitewashed Brick: white brick

- **Page, author:** [Whitewashed Brick](https://polyhaven.com/a/whitewashed_brick), by Charlotte Baglioni
- **Real width:** 2 m
- **Files:** `whitewashed_brick_diff_2k.jpg`, SHA-256 `9df7f0c55f147a4866f38507d468bf2a499990e29daccaf6c16d09b8f963e728`, and `whitewashed_brick_arm_2k.jpg`, SHA-256 `e9c8c27443774f83459ede1b806a2395d30dd4a8987072b562c0036318d7d599`

### Brick Wall 10: dark brick

- **Page, author:** [Brick Wall 10](https://polyhaven.com/a/brick_wall_10), by Dimitrios Savva
- **Real width:** 1.9 m
- **Files:** `brick_wall_10_diff_2k.jpg`, SHA-256 `7a01acd1f4ecd0de5e7755bc411e7f43278327513a0712002c2ead3aa24c8444`, and `brick_wall_10_arm_2k.jpg`, SHA-256 `4c25ab8541cedd28f07672970e5e8eecd25c506f5e4a9d53d1b0a636e35a2946`

### Concrete Floor Worn 001: the floors

- **Page, authors:** [Concrete Floor Worn 001](https://polyhaven.com/a/concrete_floor_worn_001), photographed by Dimitrios Savva and processed by Rico Cilliers
- **Real width:** 3 m
- **Files:** `concrete_floor_worn_001_diff_2k.jpg`, SHA-256 `e29b45cdcd6d02fae3c087c456196ffa750779a9b62e7071aa3831dc322a0cc4`, and `concrete_floor_worn_001_arm_2k.jpg`, SHA-256 `f239a75b8b816ceb85058933b6115e0fcd92e4709e9210e2b4f834f47d9fa7c6`

### Clean Asphalt: the ground outside

- **Page, author:** [Clean Asphalt](https://polyhaven.com/a/clean_asphalt), by Dimitrios Savva
- **Real width:** 2.1 m
- **Files:** `clean_asphalt_diff_1k.jpg`, SHA-256 `ddf9224e9cfa3eb2998d9097e4cd34bd3630c85e0e6798e5a0a000415a684083`, and `clean_asphalt_arm_1k.jpg`, SHA-256 `dedb9a28ebadd2848856af8672eeabed1286b5729c3387c0734efa66819dbed3`