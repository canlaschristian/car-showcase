"""Checks hall.py inside Blender: running it twice gives the same hall, not two halls.

    blender --background --python-exit-code 1 --python assets/blender/test_hall.py

It runs only on a computer with Blender, so not on GitHub. The measures of the finished hall are checked
there, by assets/pipeline/hall-file.spec.mjs.
"""

import importlib.util
import os

import bpy

path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "hall.py")
spec = importlib.util.spec_from_file_location("hall", path)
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


bpy.ops.wm.read_factory_settings(use_empty=True)

hall.build()
first = everything()
meshes, materials = len(bpy.data.meshes), len(bpy.data.materials)
check(len(first) == 44, f"The hall has {len(first)} objects, and section 3.3 names 44.")

hall.build()
check(everything() == first, "The second run changed the hall.")
check(len(bpy.data.meshes) == meshes, "The second run left meshes of the first one behind.")
check(len(bpy.data.materials) == materials, "The second run made the materials a second time.")
check(
    not any("." in thing.name for thing in bpy.data.objects),
    'A name got a number like ".001", so something exists twice.',
)

# A part of the same name outside the hall would get the name, and the hall's part a numbered one.
bpy.data.objects.remove(bpy.data.collections["Hall"].objects["Hall_Shell"], do_unlink=True)
other = bpy.data.objects.new("Hall_Shell", None)
bpy.context.scene.collection.objects.link(other)
try:
    hall.build()
except RuntimeError as problem:
    check("Hall_Shell" in str(problem), f"The message does not name the object: {problem}")
else:
    raise AssertionError("hall.py built a hall although the name Hall_Shell was taken.")

print("hall.py: all checks passed")
