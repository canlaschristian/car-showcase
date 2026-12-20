"""Checks the picture work of prepare_car.py on pictures that it makes up, and what its panel shows after each stage.
Blender runs it, because the script needs bpy:

    blender --background --factory-startup --python-exit-code 1 --python assets/blender/test_prepare_car.py

It runs only on a computer with Blender, so not on GitHub. Loaded without "--", prepare_car.py runs no stage.
"""

import importlib.util
import os

import bpy
import numpy as np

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
