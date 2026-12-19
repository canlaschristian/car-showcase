"""Checks hall.py inside Blender, for every design in assets/blender/halls/: running it twice gives the same
hall, not two halls, and no part has a face without area.

    blender --background --python-exit-code 1 --python assets/blender/test_hall.py

It runs only on a computer with Blender, so not on GitHub. The finished halls are checked by
assets/pipeline/hall-designs.spec.mjs, once build-designs.mjs has made them.
"""

import glob
import importlib.util
import os
import re
import shutil
import tempfile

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


def flat_faces():
    """The parts with faces that have no area, and how many. Such a face shows nothing, but bake.py gives it a place
    in the picture of light all the same: of any size, and on top of the light of other parts."""
    found = []
    for thing in bpy.data.objects:
        if thing.type == "MESH":
            count = sum(1 for face in thing.data.polygons if face.area < 1e-8)
            if count:
                found.append(f"{thing.name} ({count})")
    return sorted(found)


def check(condition, message):
    if not condition:
        raise AssertionError(message)


designs = sorted(glob.glob(os.path.join(here, "halls", "*.json")))
check(designs, "assets/blender/halls/ holds no design.")

# hall.py saves the pictures of a hall next to its Blender file. Here they go to a folder that is deleted at the end.
folder = tempfile.mkdtemp(prefix="hall-test-")
try:
    for path in designs:
        name = os.path.splitext(os.path.basename(path))[0]
        # The website loads /models/hall/designs/<name>/hall.glb only for such a name.
        check(re.fullmatch(r"[a-z0-9-]+", name), f'"{name}" may only have small letters, digits and dashes.')
        design = hall.read_design(path)

        bpy.ops.wm.read_factory_settings(use_empty=True)
        hall.build(design, folder)
        first = everything()
        counts = [len(data) for data in (bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.images)]

        hall.build(design, folder)
        check(everything() == first, f"{name}: the second run changed the hall.")
        again = [len(data) for data in (bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.images)]
        for kind, before, after in zip(("meshes", "materials", "lamps", "pictures"), counts, again):
            check(after == before, f"{name}: the second run left {after - before} {kind} more behind.")
        twice = [thing.name for thing in bpy.data.objects if re.search(r"\.\d{3}$", thing.name)]
        check(not twice, f'{name}: {", ".join(twice)} got a number like ".001", so something exists twice.')
        check(not flat_faces(), f"{name}: faces without area in {', '.join(flat_faces())}.")
        print(f"{name}: {len(first)} objects, built twice alike")

    # A part of the same name outside the hall would get the name, and the hall's part a numbered one.
    bpy.data.objects.remove(bpy.data.collections["Hall"].objects["Hall_Shell"], do_unlink=True)
    other = bpy.data.objects.new("Hall_Shell", None)
    bpy.context.scene.collection.objects.link(other)
    try:
        hall.build(design, folder)
    except RuntimeError as problem:
        check("Hall_Shell" in str(problem), f"The message does not name the object: {problem}")
    else:
        raise AssertionError("hall.py built a hall although the name Hall_Shell was taken.")
    bpy.data.objects.remove(other)

    # A design file with a kind of lamp or window that hall.py does not know must not give a hall without them.
    for part, kind in (("lamps", "chandeliers"), ("windows", "portholes")):
        unknown = {**design, part: {**design[part], "kind": kind}}
        try:
            hall.build(unknown, folder)
        except ValueError as problem:
            check(kind in str(problem), f"The message does not name the kind: {problem}")
        else:
            raise AssertionError(f"hall.py built a hall with {part} of a kind that it does not know.")
finally:
    shutil.rmtree(folder, ignore_errors=True)

print("hall.py: all checks passed")
