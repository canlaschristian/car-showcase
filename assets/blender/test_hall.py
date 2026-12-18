"""Checks hall.py inside Blender, for every design in assets/blender/halls/: running it twice gives the same
hall, not two halls.

    blender --background --python-exit-code 1 --python assets/blender/test_hall.py

It runs only on a computer with Blender, so not on GitHub. The finished halls are checked by
assets/pipeline/hall-designs.spec.mjs, once build-designs.mjs has made them.
"""

import glob
import importlib.util
import os
import re

import bpy

here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("hall", os.path.join(here, "hall.py"))
hall = importlib.util.module_from_spec(spec)
spec.loader.exec_module(hall)


def everything():
    """What a second run must not change: every object with its kind, place and number of faces."""
    return sorted(
        (
            thing.name,
            thing.type,
            tuple(round(value, 4) for value in thing.location),
            tuple(round(value, 4) for value in thing.rotation_euler),
            len(thing.data.polygons) if thing.type == "MESH" else 0,
            tuple(sorted(thing.keys())),
        )
        for thing in bpy.data.objects
    )


def check(condition, message):
    if not condition:
        raise AssertionError(message)


designs = sorted(glob.glob(os.path.join(here, "halls", "*.json")))
check(designs, "assets/blender/halls/ holds no design.")

for path in designs:
    name = os.path.splitext(os.path.basename(path))[0]
    # The website loads /models/hall/designs/<name>/hall.glb only for such a name.
    check(re.fullmatch(r"[a-z0-9-]+", name), f'"{name}" may only have small letters, digits and dashes.')
    design = hall.read_design(path)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    hall.build(design)
    first = everything()
    meshes, materials = len(bpy.data.meshes), len(bpy.data.materials)

    hall.build(design)
    check(everything() == first, f"{name}: the second run changed the hall.")
    check(len(bpy.data.meshes) == meshes, f"{name}: the second run left meshes of the first one behind.")
    check(len(bpy.data.materials) == materials, f"{name}: the second run made the materials a second time.")
    check(
        not any("." in thing.name for thing in bpy.data.objects),
        f'{name}: a name got a number like ".001", so something exists twice.',
    )
    print(f"{name}: {len(first)} objects, built twice alike")

# A part of the same name outside the hall would get the name, and the hall's part a numbered one.
bpy.data.objects.remove(bpy.data.collections["Hall"].objects["Hall_Shell"], do_unlink=True)
other = bpy.data.objects.new("Hall_Shell", None)
bpy.context.scene.collection.objects.link(other)
try:
    hall.build(design)
except RuntimeError as problem:
    check("Hall_Shell" in str(problem), f"The message does not name the object: {problem}")
else:
    raise AssertionError("hall.py built a hall although the name Hall_Shell was taken.")
bpy.data.objects.remove(other)

# A design file with a kind of lamp that hall.py does not know must not give a hall without lamps.
design["lamps"]["kind"] = "chandeliers"
try:
    hall.build(design)
except ValueError as problem:
    check("chandeliers" in str(problem), f"The message does not name the kind: {problem}")
else:
    raise AssertionError("hall.py built a hall with a kind of lamp that it does not know.")

print("hall.py: all checks passed")
