# 14. Real cars: licence and brand rules

Date: 2026-12-20. Status: accepted.

## Context

The showroom shows real cars, such as the Porsche 911 Turbo of 1975, because a showroom of made-up cars shows less. Three different owners are involved ([the models](../models.md#using-real-cars)):

- the names and figures are facts, but the names are trademarks;
- the shape and the badges of a car belong to its maker;
- the 3D model belongs to the artist who built it, and only its licence allows this use.

Many free car models online are copied from games, and a licence from someone who did not make the model is worth nothing. The site sells nothing and is a portfolio project. That makes a complaint unlikely, not impossible.

## Decision

- **Names only identify the cars.** The text about each car is this project's own, every figure has a source, and the prices are invented. The interface shows no maker's logo, and the badges on a model are covered where that can be done.
- **Every page says so.** The foot of the pages to read says that the project is non-commercial and not affiliated with or endorsed by any car maker, and it leads to the Issues page of the repository for complaints. The pages over the 3D picture have one line in its place, since 25 December 2026 on every screen: "By Christian Canlas. Not affiliated with any car maker. Prices are invented." It leads to the About page and the Credits page, which have the whole text.
- **Only models that their uploader made, under an open licence.** Before a download, all five answers to [these questions](../models.md#check-a-model-before-you-download-it) must be yes: CC BY or CC0, signs that the author built it, the profile of one artist, no game named, and separate parts. A model with a "NoAI" mark may still be shown, but it is prepared without Claude.
- **Every model is recorded twice.** `assets/SOURCES.md` holds its page, its author, its licence, the date of the download with screenshots of the page, the checksums of the files and what was changed. A row in `AssetCredits` holds the same facts for the site, and the database accepts only CC BY 4.0, CC0, the OFL for fonts and MIT.
- **Credit wherever the model is shown.** The Credits page names every model with its title, its car, its author, a link to its page, its licence with a link, and what was changed. The panel of each car names its model and its author under the figures. The foot of the pages to read credits what every page shows, such as a font.
- **A quick take-down.** When a maker or an artist objects, the car leaves the site on the same day: unpublished, its files deleted and removed from the git history ([runbook](../runbook.md#take-a-car-down)).

## Alternatives

- **Made-up cars.** Nobody could object. But building a car takes far longer than preparing one, and visitors know none of them.
- **Paid models.** They cost money, and [the checks](../models.md#check-a-model-before-you-download-it) rule out their licences, such as "Standard" and "Editorial".
- **Free models without these checks**, for example ones taken from a game. Their licence would be worthless, and the project would not know it.

## Consequences

- **A car takes longer to add.** Each model needs its checks, a dated record and a credit before it enters the repository (rule 6 in `CLAUDE.md`), and its badges are covered in Blender.
- **The credits stay right.** The Credits page reads them from the catalogue file, which is made from the database, and the database refuses a licence that is not allowed.
- **Fewer models qualify.** The five that were downloaded on 18 December 2026 passed the checks. A model that fails one is replaced by another car.
- **When to think again:** when a maker or an artist objects, or if the project ever sells something.
