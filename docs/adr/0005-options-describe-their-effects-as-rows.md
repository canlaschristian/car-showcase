# 5. Options describe their effects as rows

Date: 2026-12-18. Status: accepted.

## Context

A visitor chooses paint, finish, rims, brake calipers, lamps and lights. Every choice changes something in the 3D scene: a colour, a number such as roughness, the brightness of a lamp, another rim, or the light wall behind the car. Something has to say which choice changes what.

## Decision

The database says it. Every option has one or more rows in `OptionEffects`, and a row names a target and the change: `paint-signal-red` → material `Body_Paint` → colour `#B5121B`. The 3D engine knows six kinds of change, one handler each, and no option by name.

All options in a group change the same settings, and no two groups change the same setting of the same target. So a new choice always overwrites the last one, and nothing ever needs undoing. Tests check both rules on the seed files.

## Alternatives

- **[`KHR_materials_variants`](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos/KHR_materials_variants)**, the standard way to keep several materials in a model file. Only one variant is active at a time, so 4 paints and 3 finishes already need 12. It cannot change rims, lamps or the wall. And a new paint would mean exporting every car again.
- **A case in the code for every option.** Quick for the first ten, but then each new paint needs a programmer and a deploy of the page.

## Consequences

- A new paint is an entry in a seed file, and a line with its price at each car that offers it. No code changes.
- A wrong name in a row gives no compile error. So from milestone 5 on, CI compares the names with the model files, and at run time a missing name is reported while the rest still works.
- Something that does not fit the six kinds, such as a moving roof, needs a new handler and a new word in the database's check.
- Think again when options depend on each other, for example a rim that exists only with one paint.
