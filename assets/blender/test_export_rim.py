"""Checks export_rim.py on a car that it makes up. Blender runs it, because the script needs bpy:

    blender --background --factory-startup --python-exit-code 1 --python assets/blender/test_export_rim.py

It runs only on a computer with Blender, so not on GitHub. Loaded without "--", export_rim.py exports nothing.
"""

import hashlib
import importlib.util
import os
import shutil
import tempfile

import bpy
from mathutils import Vector

here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("export_rim", os.path.join(here, "export_rim.py"))
export_rim = importlib.util.module_from_spec(spec)
spec.loader.exec_module(export_rim)


def check(condition, message):
    if not condition:
        raise AssertionError(message)


folder = tempfile.mkdtemp(prefix="longhall-rim-")
sources = os.path.join(folder, "source")
car_file = os.path.join(sources, "made-up-car", "work.blend")


def ring(name, inner_x, outer_x, radius, segments=32):
    """A short tube along X from inner_x to outer_x, around the origin, as the stage wheels leaves a rim."""
    import math

    corners, faces = [], []
    for x in (inner_x, outer_x):
        for k in range(segments):
            angle = 2 * math.pi * k / segments
            corners.append((x, radius * math.cos(angle), radius * math.sin(angle)))
    for k in range(segments):
        a, b = k, (k + 1) % segments
        faces.append((a, b, segments + b, segments + a))
    faces.append(tuple(range(segments, 2 * segments)))  # the outer face, closed
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(corners, [], faces)
    mesh.uv_layers.new()
    return mesh


def material(name, picture=None):
    made = bpy.data.materials.new(name)
    made.use_nodes = True
    if picture is not None:
        node = made.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = picture
        bsdf = made.node_tree.nodes["Principled BSDF"]
        made.node_tree.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
    return made


def made_up_car(rim_material="Rim_Metal"):
    """A prepared car as prepare_car.py leaves it, with only what the rim needs: Wheel_FL at its hub, holding the rim
    and the tyre, which lie around the hub without a position of their own, and a body beside them. The rim's outer
    face lies along +X, 110 mm out, and its inner edge 100 mm in: a rim mirrored or moved would show."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    picture = bpy.data.images.new("rim_picture", 16, 16)
    picture.filepath_raw = os.path.join(folder, "rim_picture.png")
    picture.file_format = "PNG"
    picture.save()
    wheel = bpy.data.objects.new("Wheel_FL", None)
    bpy.context.scene.collection.objects.link(wheel)
    wheel.location = (0.7, -1.3, 0.31)
    parts = [
        ("Rim_FL", ring("Rim_FL", -0.1, 0.11, 0.23), material(rim_material, picture)),
        ("Tyre_FL", ring("Tyre_FL", -0.12, 0.12, 0.31), material("Tyre_Rubber")),
    ]
    for name, mesh, worn in parts:
        mesh.materials.append(worn)
        part = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(part)
        part.parent = wheel
    body = bpy.data.objects.new("Body", ring("Body", -0.9, 0.9, 0.6))
    body.data.materials.append(material("Body_Paint"))
    bpy.context.scene.collection.objects.link(body)
    os.makedirs(os.path.dirname(car_file), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=car_file)


def fingerprint(path):
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def refused(why):
    try:
        export_rim.cut("made-up", sources)
    except export_rim.RimError as error:
        check(why in str(error), f'The refusal says "{error}", not why: {why}.')
        return
    check(False, f"export_rim.py did not refuse a car whose {why}.")


try:
    # A car whose rim wears a material that does not start with Rim_: the website could not hide it.
    made_up_car(rim_material="Chrome")
    refused("Chrome")
    check(not os.path.exists(os.path.join(sources, "rims")), "A refused rim left a folder behind.")

    # A file without the wheels of a prepared car.
    bpy.ops.wm.read_factory_settings(use_empty=True)
    refused("Rim_FL inside Wheel_FL")

    # A name that is no folder of a website's path.
    made_up_car()
    try:
        export_rim.cut("Mesh Rims!", sources)
        check(False, "export_rim.py took a name with capitals, a space and a mark.")
    except export_rim.RimError:
        pass

    # The rim of a prepared car.
    made_up_car()
    before = fingerprint(car_file)
    lines = export_rim.cut("made-up", sources)
    target = os.path.join(sources, "rims", "made-up")
    check(os.path.exists(os.path.join(target, "export.glb")), "export.glb was not written into rims/made-up.")
    check(os.path.exists(os.path.join(target, "work.blend")), "The rim's Blender file was not kept beside its export.")
    check(fingerprint(car_file) == before, "The car's own Blender file changed.")
    check(any("460 mm across" in line and "210 mm wide" in line for line in lines), f"The report says {lines}.")

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(target, "export.glb"))
    meshes = [ob for ob in bpy.context.scene.objects if ob.type == "MESH"]
    check([ob.name for ob in meshes] == ["Rim"], f"The export holds {[ob.name for ob in meshes]}, not only the rim.")
    rim = meshes[0]
    check([slot.material.name for slot in rim.material_slots] == ["Rim_Metal"], "The rim lost its material.")
    pictures = [n.image for n in rim.material_slots[0].material.node_tree.nodes if n.type == "TEX_IMAGE" and n.image]
    check(len(pictures) == 1, f"The rim's material has {len(pictures)} pictures, not its one.")
    corners = [rim.matrix_world @ v.co for v in rim.data.vertices]
    low = Vector([min(c[k] for c in corners) for k in range(3)])
    high = Vector([max(c[k] for c in corners) for k in range(3)])
    check(abs(low.x + 0.1) < 1e-3 and abs(high.x - 0.11) < 1e-3, f"The rim lies from x {low.x:.4f} to {high.x:.4f}.")
    check(all(abs(low[k] + high[k]) < 1e-3 for k in (1, 2)), f"The rim is not around its hub: {low} to {high}.")
    print("test_export_rim.py: all checks passed.")
finally:
    shutil.rmtree(folder, ignore_errors=True)
