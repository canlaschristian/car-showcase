"""Checks hall.py inside Blender, with the design of assets/blender/hall.json: running it twice gives the same
hall, not two halls, and no part has a face without area.

    blender --background --python-exit-code 1 --python assets/blender/test_hall.py

It runs only on a computer with Blender, so not on GitHub. The finished hall is checked by
assets/pipeline/hall-file.spec.mjs, once build-hall.mjs has made it.
"""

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


def shape_of(thing):
    """A fingerprint of a part's shape: its number of faces and the sums of its corners, of its normals and of
    the shares of light around its faces. Panes that lean another way, or another kind of steel, change it."""
    if thing.type != "MESH":
        return ()
    mesh = thing.data
    corners = tuple(round(sum(v.co[k] for v in mesh.vertices), 3) for k in range(3))
    normals = tuple(round(sum(p.normal[k] for p in mesh.polygons), 3) for k in range(3))
    shares = mesh.attributes.get("_OCCLUSION")
    shade = round(sum(value.value for value in shares.data), 3) if shares else 0.0
    return (len(mesh.polygons), corners, normals, shade)


def everything():
    """What a second run must not change: every object with its kind, place, shape and properties."""
    return sorted(
        (
            thing.name,
            thing.type,
            tuple(round(value, 4) for value in thing.location),
            tuple(round(value, 4) for value in thing.rotation_euler),
            shape_of(thing),
            tuple(sorted(thing.keys())),
        )
        for thing in bpy.data.objects
    )


def inside_a_pier(point, design):
    """Whether a point lies inside one of the brick piers behind the columns."""
    piers = design["walls"]["piers"]
    half, out = piers["width_m"] / 2, piers["out_m"]
    x, y, z = point
    return hall.HALF - out < abs(x) < hall.HALF and any(abs(y - at) < half for at in hall.COLUMNS) and 0 < z < design["boards_m"]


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


path = os.path.join(here, "hall.json")
check(os.path.exists(path), "assets/blender/hall.json is missing.")

# hall.py saves the pictures of a hall next to its Blender file. Here they go to a folder that is deleted at the end.
folder = tempfile.mkdtemp(prefix="hall-test-")
try:
    design = hall.read_design(path)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    hall.build(design, folder)
    first = everything()
    counts = [len(data) for data in (bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.images)]

    hall.build(design, folder)
    check(everything() == first, "The second run changed the hall.")
    again = [len(data) for data in (bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.images)]
    for kind, before, after in zip(("meshes", "materials", "lamps", "pictures"), counts, again):
        check(after == before, f"The second run left {after - before} {kind} more behind.")
    twice = [thing.name for thing in bpy.data.objects if re.search(r"\.\d{3}$", thing.name)]
    check(not twice, f'{", ".join(twice)} got a number like ".001", so something exists twice.')
    check(not flat_faces(), f"Faces without area in {', '.join(flat_faces())}.")
    print(f"{len(first)} objects, built twice alike")

    # Every picture is square: bake.py's packing of the picture of light follows the shape of each part's picture.
    narrow = [f"{image.name} {tuple(image.size)}" for image in bpy.data.images if image.size[0] != image.size[1]]
    check(not narrow, f"Pictures that are not square: {', '.join(narrow)}.")

    # The colours of the lamps: white at the white point of 3500 K, warmer below it (Kang et al., 2002).
    for kelvin, wanted in ((3500, (1.0, 1.0, 1.0)), (3000, (1.0, 0.838, 0.596)), (2700, (1.0, 0.731, 0.386))):
        made = hall.kelvin_colour(kelvin)
        check(all(abs(a - b) < 0.005 for a, b in zip(made, wanted)), f"{kelvin} K gave {made}, not {wanted}.")

    # The steel: how much light around reaches each face lies between the web's and the open faces', and no
    # corner of a frame, a purlin or a rod reaches into a pier.
    for name in ("Hall_Frames_01", "Hall_Steelwork"):
        shares = [value.value for value in bpy.data.objects[name].data.attributes["_OCCLUSION"].data]
        check(min(shares) >= design["steel"]["occlusion"]["web"] - 1e-6 and max(shares) <= 1.0, f"{name}: shares {min(shares)}…{max(shares)}.")
    bpy.context.view_layer.update()  # so that each object knows where it stands
    steel = [bpy.data.objects[f"Hall_Frames_{number:02d}"] for number in range(1, 8)] + [bpy.data.objects["Hall_Steelwork"]]
    stuck = [
        (thing.name, tuple(round(value, 3) for value in thing.matrix_world @ vertex.co))
        for thing in steel
        for vertex in thing.data.vertices
        if inside_a_pier(thing.matrix_world @ vertex.co, design)
    ]
    check(not stuck, f"Steel inside a pier: {stuck[:5]}")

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

    # A design file with a kind of lamp that hall.py does not know must not give a hall without those lamps.
    unknown = {**design, "lamps": {**design["lamps"], "chandeliers": {"watts": 500}}}
    try:
        hall.build(unknown, folder)
    except ValueError as problem:
        check("chandeliers" in str(problem), f"The message does not name the kind: {problem}")
    else:
        raise AssertionError("hall.py built a hall with lamps of a kind that it does not know.")
finally:
    shutil.rmtree(folder, ignore_errors=True)

print("hall.py: all checks passed")
