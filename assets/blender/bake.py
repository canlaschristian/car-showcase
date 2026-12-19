"""Bakes the light of a hall into one picture, which the website lays over its surfaces (milestone 4 of PLAN.md and
docs/hall-brief.md).

    blender --background assets/source/hall/work.blend --python-exit-code 1 --python assets/blender/bake.py

hall.py makes the hall with real Blender lamps. Here Cycles works out, once, how much light reaches each point of
every surface whose light is baked, which are those with the coordinates "Light": straight from the lamps and the
moon, and after bouncing off the other surfaces. That takes a few minutes on a graphics card. The website then
shows each surface as its own colour times that light, and works out no light itself, which is fast on every
phone and looks like Blender.

It writes light.png next to the Blender file and saves the Blender file again, now with the coordinates that say
where each surface lies in the picture, and with two properties of the scene, which export.py writes into the
hall's file: light_map, the name of the picture on the website, and light_scale. The picture holds the light
divided by light_scale, as a screen stores colours (sRGB), so that dark light keeps more shades.
"""

import math
import os
import struct
import time
import zlib

import bpy
import numpy as np

ATLAS = 2048  # pixels on each side of the picture
SAMPLES = 1024  # rays for each pixel. With fewer, grain is left over, which the denoiser must then guess away.
GAP = 0.004  # the space around each piece of the picture, as a share of its side: 8 pixels, so 16 between two
# Pixels around each piece that repeat its edge, so that no seam shows the empty picture behind it. Blender bakes one
# part after the other, and the edge it repeats around a later part covers whatever lies there, also the light of
# an earlier part. So it must end before the next piece, also along a diagonal, where it reaches the square root of
# 2 times as far. hall-file.spec.mjs checks that in the hall of the website.
EDGE = 8
FILLED = 0.3  # the least share of the picture that the faces must cover; a good packing covers about two thirds
KEEP = 99.95  # how many percent of the pixels keep their light unclipped
GLOW = 0.9  # a surface brighter than this would glow on the website, where only lamps should
# How many pixels a part gets for each metre, compared with the others: more for the floor, where the cars stand
# and every shadow shows, and fewer for what is high, dark or far away.
DENSITY = {"Floor": 1.4, "Hall_Shell": 1.0, "Hall_Outside": 1.0, "Hall_Ceiling": 0.5, "Ground": 0.5, "Neighbours": 0.15, "Ground_Far": 0.08}
PICTURE = "light.webp"  # the name of the picture on the website. build-car.mjs makes it from light.png.


def baked_parts():
    hall = bpy.data.collections["Hall"]
    return sorted((t for t in hall.objects if t.type == "MESH" and "Light" in t.data.uv_layers), key=lambda t: t.name)


def select(parts):
    bpy.ops.object.select_all(action="DESELECT")
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]


def unwrap(parts):
    """Lays every face of the parts flat into one square without overlaps: the coordinates "Light". Faces that lie
    in one plane and share their edges stay together, so that their light has no seam."""
    select(parts)
    for part in parts:
        part.data.uv_layers.active = part.data.uv_layers["Light"]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    # The picture of light is square. Without correct_aspect=False, Blender would stretch each face to the shape of
    # the photo on its material, such as the boards of the ceiling, 4 pixels wide and 1,024 high.
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(66), island_margin=0.0, area_weight=0.0, correct_aspect=False, scale_to_bounds=False
    )
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()  # the same number of pixels for each metre everywhere
    bpy.ops.object.mode_set(mode="OBJECT")
    for part in parts:
        layer = part.data.uv_layers["Light"]
        uv = np.empty(len(layer.data) * 2, dtype=np.float32)
        layer.data.foreach_get("uv", uv)
        layer.data.foreach_set("uv", uv * DENSITY.get(part.name, 1.0))
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method="FRACTION", margin=GAP, shape_method="CONCAVE")
    bpy.ops.object.mode_set(mode="OBJECT")
    for part in parts:
        part.data.uv_layers.active = part.data.uv_layers["UVMap"]
    covered = sum(share_of_picture(part) for part in parts)
    if covered < FILLED:
        raise RuntimeError(
            f"The faces cover only {covered:.1%} of the picture of light, which leaves them almost no pixels. Blender "
            "packs it after the shape of each part's picture: make every picture of the hall square."
        )


def share_of_picture(part):
    """How much of the picture of light the faces of a part cover, from 0 to 1."""
    layer = part.data.uv_layers["Light"]
    flat = 0.0
    for polygon in part.data.polygons:
        uv = [layer.data[loop].uv for loop in polygon.loop_indices]
        flat += abs(sum(a.x * b.y - b.x * a.y for a, b in zip(uv, uv[1:] + uv[:1]))) / 2
    return flat


def pixels_per_metre(part):
    """How many pixels of the picture fall on a metre of the part's surface."""
    surface = sum(polygon.area for polygon in part.data.polygons)
    return ATLAS * math.sqrt(share_of_picture(part) / surface) if surface else 0.0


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
            return ", ".join(device.name for device in cards)
    scene.cycles.device = "CPU"
    return "the processor, because Blender found no graphics card it can use"


def bake(parts, kind, samples, passes):
    """Bakes into a new picture of floats, the same for all parts, and gives back its pixels from the bottom row
    up, as (height, width, 3)."""
    scene = bpy.context.scene
    scene.cycles.samples = samples
    image = bpy.data.images.new(f"Bake_{kind}", ATLAS, ATLAS, float_buffer=True, alpha=False)
    added = []
    for material in {slot.material for part in parts for slot in part.material_slots}:
        nodes = material.node_tree.nodes
        target = nodes.new("ShaderNodeTexImage")
        target.image = image
        where = nodes.new("ShaderNodeUVMap")
        where.uv_map = "Light"
        material.node_tree.links.new(where.outputs["UV"], target.inputs["Vector"])
        for node in nodes:
            node.select = False
        target.select = True
        nodes.active = target
        added.append((material, target, where))
    select(parts)
    bpy.ops.object.bake(
        type="DIFFUSE",
        pass_filter=passes,
        uv_layer="Light",
        margin=EDGE,
        margin_type="EXTEND",
        use_clear=True,
        target="IMAGE_TEXTURES",
    )
    for material, target, where in added:
        material.node_tree.nodes.remove(target)
        material.node_tree.nodes.remove(where)
    found = np.empty(ATLAS * ATLAS * 4, dtype=np.float32)
    image.pixels.foreach_get(found)
    return image, found.reshape(ATLAS, ATLAS, 4)[:, :, :3]


def denoise(image, folder):
    """Takes the grain out of the baked light with Blender's denoiser, which only the compositor offers for a
    picture. A render without a "Render Layers" node does not render the scene, only that."""
    scene = bpy.context.scene
    raw = os.path.join(folder, "light-raw.exr")
    image.filepath_raw = raw
    image.file_format = "OPEN_EXR"
    image.save()
    tree = bpy.data.node_groups.new("Denoise", "CompositorNodeTree")
    tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    read = tree.nodes.new("CompositorNodeImage")
    read.image = image
    clean = tree.nodes.new("CompositorNodeDenoise")
    clean.inputs["HDR"].default_value = True
    output = tree.nodes.new("NodeGroupOutput")
    tree.links.new(read.outputs["Image"], clean.inputs["Image"])
    tree.links.new(clean.outputs["Image"], output.inputs[0])
    scene.compositing_node_group = tree
    scene.render.resolution_x = scene.render.resolution_y = ATLAS
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_depth = "32"
    target = os.path.join(folder, "light-denoised.exr")
    scene.render.filepath = target
    bpy.ops.render.render(write_still=True)
    scene.compositing_node_group = None
    bpy.data.node_groups.remove(tree)
    result = bpy.data.images.load(target, check_existing=False)
    found = np.empty(ATLAS * ATLAS * 4, dtype=np.float32)
    result.pixels.foreach_get(found)
    bpy.data.images.remove(result)
    for path in (raw, target):
        os.remove(path)
    return found.reshape(ATLAS, ATLAS, 4)[:, :, :3]


def write_png16(path, rgb):
    """Saves values from 0 to 1, with the top row first, as a PNG with 16 bits for each colour."""
    height, width, _ = rgb.shape
    data = np.round(np.clip(rgb, 0.0, 1.0) * 65535).astype(">u2")
    raw = b"".join(b"\x00" + data[row].tobytes() for row in range(height))

    def chunk(kind, body):
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body) & 0xFFFFFFFF)

    header = struct.pack(">IIBBBBB", width, height, 16, 2, 0, 0, 0)
    with open(path, "wb") as file:
        file.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b""))


def to_screen(values):
    values = np.clip(values, 0.0, 1.0)
    return np.where(values <= 0.0031308, values * 12.92, 1.055 * np.power(values, 1 / 2.4) - 0.055)


def main():
    if not bpy.data.filepath:
        raise RuntimeError("Open the hall's Blender file first: light.png goes into its folder.")
    folder = os.path.dirname(bpy.data.filepath)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    card = use_graphics_card(scene)
    parts = baked_parts()
    if not parts:
        raise RuntimeError('No part of the hall has the coordinates "Light". Make the hall with hall.py first.')

    started = time.time()
    unwrap(parts)
    print(f"Laid out {len(parts)} parts in {time.time() - started:.0f} s. Pixels for each metre:")
    for part in parts:
        print(f"  {part.name:16} {pixels_per_metre(part):5.1f}")

    started = time.time()
    image, light = bake(parts, "Light", SAMPLES, {"DIRECT", "INDIRECT"})
    print(f"Baked the light with {SAMPLES} rays a pixel on {card} in {time.time() - started:.0f} s.")
    used = light.max(axis=2) > 0  # the pixels on a surface or around one; the rest stays empty
    started = time.time()
    clean = denoise(image, folder)
    bpy.data.images.remove(image)
    print(f"Took out the grain in {time.time() - started:.0f} s.")

    brightest = clean.max(axis=2)[used]
    scale = float(np.percentile(brightest, KEEP))
    # Blender keeps the bottom row first, and a PNG starts with the top one.
    write_png16(os.path.join(folder, "light.png"), to_screen(clean[::-1] / scale))
    print(
        f"light.png: {used.mean():.0%} of the pixels used, the light up to {brightest.max():.2f}, "
        f"scaled by {scale:.3f}, and {(brightest > scale).mean():.3%} of the pixels clipped."
    )

    # The colour of each surface times its light is what the website shows. Above GLOW, it would glow.
    colour_image, colour = bake(parts, "Colour", 1, {"COLOR"})
    bpy.data.images.remove(colour_image)
    shown = (colour * np.minimum(clean, scale)).max(axis=2)[used]
    print(
        f"The brightest surfaces show {np.percentile(shown, 99.9):.2f} (99.9%) and {shown.max():.2f} at most, "
        f"and {(shown > GLOW).mean():.3%} of them more than {GLOW}."
    )

    scene["light_map"] = PICTURE
    scene["light_scale"] = scale
    bpy.ops.wm.save_mainfile()
    print(f"Saved {bpy.data.filepath}")


main()
