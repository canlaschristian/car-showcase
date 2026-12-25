"""Renders the hall with Cycles and its real lamps from the four camera points of the website, as the website
should show them: the same lens of 38°, the same exposure for the place, and the same tone mapping (Khronos PBR
Neutral). compare-views.mjs then measures the website against these pictures, which checks the whole chain from
the watts of a lamp to the screen. Before a car the website's camera turns 16° towards it (section 2.4 of
PLAN.md), so the points before the first and the last bay are turned so too. Run it by hand after bake.py:

    blender --background assets/source/hall/work.blend --python assets/blender/render_views.py [-- <names>]

It writes Cam_Outside.png and the others to assets/source/hall/views/, 640 × 360, with 256 rays a pixel. Names,
separated by commas, render only those views.
"""

import math
import os
import sys

import bpy
from mathutils import Matrix

VIEWS = ("Cam_Outside", "Cam_Doors", "Cam_Hall_Start", "Cam_Hall_End")
SIZE = (640, 360)
SAMPLES = 256
LENS_DEG = 38  # HALL_LENS of the website, from the bottom of the picture to its top
TURN_TO_CAR_DEG = 16  # TURN_TO_CAR_DEG of the website's hall-path.ts
# The hall position of these points stands before the first bay and before the last.
BEFORE_BAY = {"Cam_Hall_Start": 0, "Cam_Hall_End": -1}


def turn_of(name):
    """How far the website turns the camera at a point about the vertical, in radians: towards the bay that the
    point stands before, to the right for a bay at the doorway's x or more, as hall.ts decides. A turn to the left
    is positive, in Blender as on the website."""
    if name not in BEFORE_BAY:
        return 0.0
    bays = sorted(
        (thing for thing in bpy.data.objects if thing.name.startswith("Bay_") and thing.name[4:].isdigit()),
        key=lambda bay: int(bay.name[4:]),
    )
    bay = bays[BEFORE_BAY[name]]
    doors = bpy.data.objects["Cam_Doors"].matrix_world.translation
    side = 1 if bay.matrix_world.translation.x >= doors.x else -1
    return math.radians(-side * TURN_TO_CAR_DEG)


def exposure_at(y, exposure):
    """The website's exposure for a camera at Blender's y, which is the website's -z: 8 outside and 2 inside. Between
    them it goes the same number of stops for each equal part of the way, starting and ending gently. The website has
    closed down 10 m before the doors already (exposure.ts), but none of the points that are rendered here lies
    between the street and the doors."""
    way = min(1.0, max(0.0, (y - exposure["from_y_m"]) / (exposure["to_y_m"] - exposure["from_y_m"])))
    soft = way * way * (3 - 2 * way)
    return exposure["inside"] ** soft * exposure["outside"] ** (1 - soft)


def use_graphics_card(scene):
    preferences = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("HIP", "OPTIX", "CUDA", "METAL", "ONEAPI"):
        try:
            preferences.compute_device_type = kind
        except TypeError:
            continue
        preferences.get_devices()
        cards = [device for device in preferences.devices if device.type == kind]
        if cards:
            for device in preferences.devices:
                device.use = device in cards
            scene.cycles.device = "GPU"
            return
    scene.cycles.device = "CPU"


def main():
    arguments = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    wanted = arguments[0].split(",") if arguments else VIEWS
    folder = os.path.join(os.path.dirname(bpy.data.filepath), "views")
    os.makedirs(folder, exist_ok=True)
    scene = bpy.context.scene
    exposure = scene.get("exposure")
    if exposure is None:
        raise RuntimeError("The scene has no exposure. Build the hall with hall.py first.")
    scene.render.engine = "CYCLES"
    use_graphics_card(scene)
    scene.cycles.samples = SAMPLES
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.render.resolution_x, scene.render.resolution_y = SIZE
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "Khronos PBR Neutral"
    scene.view_settings.look = "None"
    scene.view_settings.gamma = 1.0
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_depth = "8"

    lens = bpy.data.cameras.new("Website")
    lens.sensor_fit = "VERTICAL"
    lens.angle_y = math.radians(LENS_DEG)
    lens.clip_start, lens.clip_end = 0.1, 200
    camera = bpy.data.objects.new("Website", lens)
    scene.collection.objects.link(camera)
    scene.camera = camera
    # A point of the hall looks along its +Y, and a camera of Blender along its -Z.
    along_y = Matrix.Rotation(math.radians(90), 4, "X")
    try:
        for name in wanted:
            point = bpy.data.objects[name]
            at = point.matrix_world.translation
            turn = Matrix.Translation(at) @ Matrix.Rotation(turn_of(name), 4, "Z") @ Matrix.Translation(-at)
            camera.matrix_world = turn @ point.matrix_world @ along_y
            scene.view_settings.exposure = math.log2(exposure_at(point.matrix_world.translation.y, exposure))
            scene.render.filepath = os.path.join(folder, f"{name}.png")
            bpy.ops.render.render(write_still=True)
            print(
                f"{name}: turned {math.degrees(turn_of(name)):.0f}°, exposure {2 ** scene.view_settings.exposure:.2f}, "
                f"written to {scene.render.filepath}"
            )
    finally:
        bpy.data.objects.remove(camera)
        bpy.data.cameras.remove(lens)


if __name__ == "__main__":
    main()
