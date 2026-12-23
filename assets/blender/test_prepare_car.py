"""Checks the picture work of prepare_car.py on pictures that it makes up, and what its panel shows after each stage.
Blender runs it, because the script needs bpy:

    blender --background --factory-startup --python-exit-code 1 --python assets/blender/test_prepare_car.py

It runs only on a computer with Blender, so not on GitHub. Loaded without "--", prepare_car.py runs no stage.
"""

import importlib.util
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("prepare_car", os.path.join(here, "prepare_car.py"))
prepare_car = importlib.util.module_from_spec(spec)
spec.loader.exec_module(prepare_car)


def check(condition, message):
    if not condition:
        raise AssertionError(message)


def fading_ground(width, height):
    """A dark red ground that is lighter in the middle than at both ends, as the reflector between the tail lights
    of the Porsche is: 46 of 255 in the middle and 38 at the ends."""
    across = np.linspace(-1, 1, width, dtype=np.float32)
    pixels = np.zeros((height, width, 4), dtype=np.float32)
    pixels[..., 0] = (46 - 8 * across**2)[None, :] / 255
    pixels[..., 3] = 1
    return pixels


# Lettering on a ground that fades: each covered letter must take the ground beside it, near an end as in the
# middle. A letter that takes the middle value of its whole row stays visible as a lighter shape near the ends.
ground = fading_ground(400, 40)
pixels = ground.copy()
for start in (180, 350):  # one letter in the middle, one near the end
    pixels[15:21, start : start + 30, 0] = 10 / 255
count = prepare_car.cover_rows(pixels, (0, 0, 400, 40), 0.55)
check(count > 2 * 6 * 30, f"cover_rows covered {count} pixels, fewer than the two letters have.")
worst = float(np.abs(pixels[..., :3] - ground[..., :3]).max() * 255)
check(worst <= 1, f"The covered letters differ from the ground beside them by up to {worst:.1f} of 255.")


# A roundel on a wheel's centre cap: a black ring with blue quarters inside, on a grey cap whose edge is lighter
# farther out. "outside" gives the whole circle the grey just outside it, and leaves everything outside the circle as
# it was. "flat" makes a normal map flat inside the circle.
cap = np.zeros((200, 200, 4), dtype=np.float32)
cap[..., :3], cap[..., 3] = 155 / 255, 1
ys, xs = np.mgrid[0:200, 0:200]
distance = np.hypot(xs + 0.5 - 90, ys + 0.5 - 110)
cap[distance > 80, :3] = 200 / 255  # the cap's lighter edge, outside the band that the grey is taken from
pixels = cap.copy()
pixels[distance <= 50, :3] = 0
pixels[(distance <= 40) & (xs < 90), 2] = 1
untouched = pixels[distance > 60].copy()
count = prepare_car.cover_disc(pixels, (90, 110, 60), "outside", feather=4, band=15)
check(count == int((distance <= 60).sum()), f"cover_disc covered {count} pixels, not the circle's.")
worst = float(np.abs(pixels[distance <= 56, :3] - 155 / 255).max() * 255)
check(worst <= 1, f"Inside the circle the roundel still differs from the cap by up to {worst:.1f} of 255.")
check(np.array_equal(pixels[distance > 60], untouched), "cover_disc changed pixels outside its circle.")
normal = np.zeros((200, 200, 4), dtype=np.float32)
normal[..., :3], normal[..., 3] = (0.3, 0.6, 0.9), 1
prepare_car.cover_disc(normal, (90, 110, 60), "flat", feather=4, band=15)
check(np.allclose(normal[distance <= 56, :3], (0.5, 0.5, 1.0)), "A flat normal map is not flat inside the circle.")
check(np.allclose(normal[distance > 60, :3], (0.3, 0.6, 0.9)), "cover_disc changed the normal map outside its circle.")


# Light lettering that fills 60% of a dark side wall, as on the Mazda's tyres: "median" would paint the whole ring
# in the letters' colour, "dark" gives them the rubber's.
wall = np.zeros((200, 200, 4), dtype=np.float32)
wall[..., :3], wall[..., 3] = 22 / 255, 1
distance = np.hypot(xs + 0.5 - 100, ys + 0.5 - 100)
turned = (np.degrees(np.arctan2(ys + 0.5 - 100, xs + 0.5 - 100)) + 360) % 360
wall[(distance > 60) & (distance < 80) & (turned < 216), :3] = 220 / 255
prepare_car.cover_ring(wall, (100, 100, 50, 90), "dark", feather=4)
worst = float(np.abs(wall[..., :3] - 22 / 255).max() * 255)
check(worst <= 1, f"Light lettering on 60% of the ring still differs from the rubber by up to {worst:.1f} of 255.")


# The lamps of a car whose body holds them: only faces of the lamps' material glow, in any of the rule's circles.
# Four squares side by side; their middles lie, in a picture of 100 × 100, at x 10, 30, 50 and 70 and y 50.
mesh = bpy.data.meshes.new("lamps")
corners = [(x, y, 0.5) for i in range(4) for x, y in ((i, 0), (i + 0.8, 0), (i + 0.8, 0.8), (i, 0.8))]
mesh.from_pydata(corners, [], [tuple(range(4 * i, 4 * i + 4)) for i in range(4)])
layer = mesh.uv_layers.new()
for polygon in mesh.polygons:
    for k, loop in enumerate(polygon.loop_indices):
        du, dv = ((-0.02, -0.02), (0.02, -0.02), (0.02, 0.02), (-0.02, 0.02))[k]
        layer.data[loop].uv = (0.1 + 0.2 * polygon.index + du, 0.5 + dv)
lens, paint = bpy.data.materials.new("Lens"), bpy.data.materials.new("Paint")
mesh.materials.append(lens)
mesh.materials.append(paint)
mesh.polygons[2].material_index = 1  # a face of the paint, inside a circle
body = bpy.data.objects.new("Body", mesh)
bpy.context.scene.collection.objects.link(body)
picture = np.zeros((100, 100, 4), dtype=np.float32)
found = prepare_car.faces_where(body, picture, {"circles": [[10, 50, 5], [50, 50, 5], [70, 50, 5]]}, "Lens")
check(sorted(found) == [0, 3], f"faces_where found the faces {sorted(found)}, not 0 and 3.")


# A rule may name boxes of the picture instead of circles: two of the four squares have their middle in this one.
found = prepare_car.faces_where(body, picture, {"boxes": [[0, 40, 40, 60]]}, "Lens")
check(sorted(found) == [0, 1], f"faces_where found the faces {sorted(found)} in a box, not 0 and 1.")
# A lamp whose lens has a material of its own needs no rule: all of its faces glow.
found = prepare_car.faces_where(body, None, None, "Lens")
check(sorted(found) == [0, 1, 3], f"Without a rule, faces_where found the faces {sorted(found)}, not all of the lens.")


# One picture that several things of a wheel share: a split gives those in a part of the picture a material of their
# own, and the next split takes only from what is left.
def colour_picture(name):
    material = bpy.data.materials.new(name)
    if material.node_tree is None:
        material.use_nodes = True
    node = material.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = bpy.data.images.new(f"{name}_picture", 100, 100)
    bsdf = prepare_car.principled(material)
    material.node_tree.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
    return material


shared = colour_picture("Shared")
mesh.materials[0] = shared
count = prepare_car.split_material([body], {"material": "Shared", "to": "Shared_disc", "where": {"circles": [[10, 50, 5]]}})
check(count == 2, f"The first split moved {count} triangles, not the 2 of one square.")
count = prepare_car.split_material([body], {"material": "Shared", "to": "Shared_rim", "where": {"boxes": [[0, 0, 40, 100]]}})
check(count == 2, f"The second split moved {count} triangles, not the 2 that the first one left in its box.")
worn = [prepare_car.material_of(body, polygon) for polygon in mesh.polygons]
check(worn == ["Shared_disc", "Shared_rim", "Paint", "Shared"], f"After two splits the squares wear {worn}.")
check(prepare_car.pictures_of(bpy.data.materials["Shared_rim"]), "The split's material lost the shared picture.")


# Both wheels of an axle in one part: each side becomes a part of its own.
mesh = bpy.data.meshes.new("axle")
corners = [(x + dx, dy, 0) for x in (-1, 1) for dx, dy in ((0, 0), (0.2, 0), (0.2, 0.2), (0, 0.2))]
mesh.from_pydata(corners, [], [(0, 1, 2, 3), (4, 5, 6, 7)])
axle = bpy.data.objects.new("Axle.001", mesh)
bpy.context.scene.collection.objects.link(axle)
axle[prepare_car.PIVOT] = [0, 0, 0]
prepare_car.split_sides(axle)
check("Axle.001" not in bpy.data.objects, "The part that held both sides is still there.")
for side, sign in (("L", 1), ("R", -1)):
    half = bpy.data.objects.get(f"Axle.001_{side}")
    check(half is not None, f"There is no Axle.001_{side}.")
    check(len(half.data.polygons) == 1 and half.data.polygons[0].center.x * sign > 0, f"Axle.001_{side} is wrong.")
    check(prepare_car.PIVOT not in half, "A side kept the turning point of the whole axle.")


# Wheels as on the Mazda: steered, leaning inwards, too large, and of one piece with their brakes. The stage makes
# them upright and gives them the maker's tyre and track, and the four stand on the ground, mirrored.
def ring_faces(bm, inner, outer, width, slot, place):
    made = prepare_car.ring_mesh("ring", inner, outer, width, 0, 360, 32)
    before = len(bm.faces)
    made.transform(place)
    bm.from_mesh(made)
    bm.faces.ensure_lookup_table()
    for face in bm.faces[before:]:
        face.material_index = slot
    bpy.data.meshes.remove(made)


def leaning_wheel(name, x, y, steer_deg, lean_deg, radius=0.352):
    side = 1 if x > 0 else -1
    turn = Matrix.Rotation(math.radians(steer_deg), 4, "Z") @ Matrix.Rotation(math.radians(-lean_deg * side), 4, "Y")
    bm = bmesh.new()
    ring_faces(bm, 0.24, radius, 0.26, 0, Matrix())
    ring_faces(bm, 0.02, 0.24, 0.24, 1, Matrix())
    ring_faces(bm, 0, 0.15, 0.03, 2, Matrix.Translation((-0.03 * side, 0, 0)))
    ring_faces(bm, 0.11, 0.16, 0.06, 3, Matrix.Translation((-0.03 * side, 0, 0)))
    bm.transform(Matrix.Translation((x, y, radius)) @ turn)
    wheel = bpy.data.meshes.new(name)
    bm.to_mesh(wheel)
    bm.free()
    for kind in ("tyre", "rim", "disc", "caliper"):
        wheel.materials.append(bpy.data.materials.get(f"made_{kind}") or bpy.data.materials.new(f"made_{kind}"))
    ob = bpy.data.objects.new(name, wheel)
    bpy.context.scene.collection.objects.link(ob)
    ob[prepare_car.PIVOT] = [x, y, radius]


leaning_wheel("w1", 0.73, -1.2, -33, 4.3)
leaning_wheel("w2", -0.73, -1.2, -33, 4.3)
leaning_wheel("w3", 0.78, 1.2, 0, 4.3)
leaning_wheel("w4", -0.78, 1.2, 0, 4.3)
wheels = {
    "materials": {"tyre": "made_tyre", "rim": "made_rim", "disc": "made_disc", "caliper": "made_caliper"},
    "FL": {"part": "w1"}, "FR": {"part": "w2"}, "RL": {"part": "w3"}, "RR": {"part": "w4"},
}
recipe = {
    "size": {"wheelbase_m": 2.425},
    "wheels": wheels,
    "brakes": {"disc_material": "Disc_Metal", "disc": {"color": "#8A8B8D"}, "caliper": {"color": "#1A1B1E"}},
}
bpy.context.view_layer.update()
try:
    prepare_car.check_lean("FL", 4.3, recipe)
    check(False, "A leaning wheel was accepted, although the recipe gives no size of the maker's.")
except prepare_car.StageError as error:
    check("leans" in str(error), f"The leaning wheel was refused for another reason: {error}")
wheels["factory"] = {
    "front": {"track_m": 1.46, "tyre_m": [0.631, 0.225]},
    "rear": {"track_m": 1.5, "tyre_m": [0.689, 0.295]},
}
for ob in (body, *(bpy.data.objects[f"Axle.001_{side}"] for side in "LR")):
    bpy.data.objects.remove(ob)
roof = bpy.data.meshes.new("roof")
roof.from_pydata([(0, 0, 1.27), (1, 0, 1.27), (0, 1, 1.27)], [], [(0, 1, 2)])
bpy.context.scene.collection.objects.link(bpy.data.objects.new("Roof", roof))
prepare_car.stage_wheels(recipe)
bpy.context.view_layer.update()
# The hubs came down from 0.352 m to 0.3155 m in front and 0.3445 m behind: 22 mm on average, and the body with them.
height = prepare_car.box([bpy.data.objects["Roof"]])[1].z
check(abs(height - (1.27 - 0.022)) < 1e-3, f"The body is {height:.3f} m high after its wheels became smaller.")
for key, x, y, diameter, width in (
    ("FL", 0.73, -1.2125, 0.631, 0.225), ("FR", -0.73, -1.2125, 0.631, 0.225),
    ("RL", 0.75, 1.2125, 0.689, 0.295), ("RR", -0.75, 1.2125, 0.689, 0.295),
):
    hub = bpy.data.objects[f"Wheel_{key}"].location
    check((hub - Vector((x, y, diameter / 2))).length < 1e-3, f"Wheel_{key} stands at {tuple(hub)}.")
    lo, hi = prepare_car.box([bpy.data.objects[f"Tyre_{key}"]])
    check(abs(lo.z) < 1e-3 and abs(hi.z - diameter) < 1e-3, f"Tyre_{key} reaches from {lo.z} to {hi.z}.")
    check(abs(hi.x - lo.x - width) < 1e-3, f"Tyre_{key} is {hi.x - lo.x} wide.")
    for kind in ("Rim", "Disc", "Caliper"):
        lo, hi = prepare_car.box([bpy.data.objects[f"{kind}_{key}"]])
        middle = (lo + hi) / 2
        check(abs(middle.y - y) < 2e-3 and abs(middle.z - diameter / 2) < 2e-3, f"{kind}_{key} lies at {middle}.")
    axle = prepare_car.axle_of(prepare_car.points(bpy.data.objects[f"Tyre_{key}"]))
    check(abs(axle.x) > 0.99999, f"The axle of {key} still points along {tuple(axle)}.")


# A blank plate lies flat on the first thing that a look from the rear meets, here a wall that leans back by 20°, level
# and just in front of it.
for ob in [ob for ob in bpy.context.scene.objects if ob.type == "MESH"]:
    bpy.data.objects.remove(ob)
wall = bpy.data.meshes.new("wall")
wall.from_pydata([(-1, 2, 0), (1, 2, 0), (1, 2 - math.tan(math.radians(20)), 1), (-1, 2 - math.tan(math.radians(20)), 1)],
                 [], [(0, 1, 2, 3)])
bpy.context.scene.collection.objects.link(bpy.data.objects.new("Wall", wall))
bpy.context.view_layer.update()
prepare_car.add_plate({"on": "rear", "height_m": 0.4, "size_m": [0.33, 0.165], "why": "none came with the car"})
pts = prepare_car.points(bpy.data.objects["Plate_Rear"])
across, up = Vector((1, 0, 0)), Vector((0, -math.sin(math.radians(20)), math.cos(math.radians(20))))
out = Vector((0, math.cos(math.radians(20)), math.sin(math.radians(20))))
foot = Vector((0, 2 - 0.4 * math.tan(math.radians(20)), 0.4))
for direction, least, most in ((across, -0.165, 0.165), (up, -0.0825, 0.0825), (out, 0, 0.003)):
    along = [(Vector(p) - foot).dot(direction) for p in pts]
    check(abs(min(along) - least) < 1e-4 and abs(max(along) - most) < 1e-4,
          f"The plate reaches from {min(along):.4f} to {max(along):.4f} along {tuple(direction)}.")


# The panel. A stage that ran shows a tick in place of its button, and only the next stage can be clicked. Check
# changes nothing and may run as often as you like, so it keeps its button: a tick on it says that the last Check
# passed. Here the stages only say that they ran, or fail when asked to.
def states():
    return {key: state for _, key, _, state in prepare_car.panel_rows(bpy.context.scene)}


def made_up_stage(key):
    def run_stage(recipe):
        if key in failing:
            raise prepare_car.StageError(f"{key} found something wrong.")
        return [f"{key} ran."]

    return run_stage


failing = set()
prepare_car.STAGES = [(key, title, made_up_stage(key)) for key, title, _ in prepare_car.STAGES]
prepare_car.load_recipe = lambda: {}
scene = bpy.context.scene

scene[prepare_car.DONE] = "tidy"
check(
    states() == {"tidy": "done", "size": "ready", "wheels": "waiting", "materials": "waiting", "lamps": "waiting",
                 "cover": "waiting", "check": "waiting", "export": "waiting"},
    f"After Tidy the panel shows {states()}.",
)
scene[prepare_car.DONE] = "tidy,size,wheels,materials,lamps,cover"
check(states()["check"] == "ready" and states()["export"] == "ready", f"After Cover the panel shows {states()}.")

prepare_car.run("check")
check(states()["check"] == "passed", f"After a Check that passed, its button shows {states()['check']}, not a tick.")
check(prepare_car.run("check") == ["check ran."], "Check did not run a second time.")

failing.add("check")
try:
    prepare_car.run("check")
    check(False, "The failing Check did not fail.")
except prepare_car.StageError as error:
    check(str(error) == "check found something wrong.", f"Check failed for another reason: {error}")
check(states()["check"] == "ready", "After a Check that failed, its button still shows the tick of the one before.")

failing.clear()
prepare_car.run("export")
check(
    states()["export"] == "done" and states()["check"] == "passed",
    f"Export checks the car before it writes the file, but the panel then shows {states()}.",
)

print("prepare_car.py: all checks passed")
