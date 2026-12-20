"""Bakes the light of a hall into one picture, which the website lays over its surfaces (milestone 4 of PLAN.md and
docs/hall-brief.md).

    blender --background assets/source/hall/work.blend --python-exit-code 1 --python assets/blender/bake.py

hall.py makes the hall with real Blender lamps, whose watts, colours and beams follow its design. Here Cycles works
out, once, how much light reaches each point of every surface whose light is baked, which are those with the
coordinates "Light": straight from the lamps and the sky, and after bouncing off the other surfaces. That takes a
few minutes on a graphics card. The website then shows each surface as its own colour times that light, and works
out no light itself, which is fast on every phone.

The light is B = E / π, in watts for each square metre and steradian: a white surface under it looks B bright, and
2,146 × B is its lux. Before anything else, a test plane checks that Blender's lamps give the light that physics
says (calibrate). After the bake, the light at the design's light points is checked twice: straight from the lamps,
against the law of the inverse square, and all light together, against the design's targets. The light that falls
on the walls, the floor and the ceiling must be more than the lamps send out, because light bounces, but not much
more (energy). And no surface may be bright enough to glow on the website (bloom safety). Every check stops the
build when it fails.

It writes light.png next to the Blender file, and pictures of the light in false colours, and saves the Blender
file again, now with the coordinates that say where each surface lies in the picture. Each group of parts is
scaled by its own brightest light, so that the dark street keeps as many shades as the bright hall: the picture
holds the light divided by the part's light_scale, as a screen stores colours (sRGB). export.py writes the
light_scale of each part, and the scene's light_map, into the hall's file.

Then it bakes the light of the five light walls (milestone 5), each white at radiance 1, without the sky and the
other lamps, and checks it in the same way. Their light is soft, so it gets a smaller picture: walls.png, grey, of
three layers one below the other, each as big as the picture of light would be at 1,024 pixels. Two walls share a
layer only when they stand at least 30 m apart, and the engine tells them apart by where a surface lies. It colours
and fades each wall's light, and adds it to the light of the hall's inside. The picture holds the square root of the
light divided by the scene's wall_light_scale, which keeps more shades in the dark.
"""

import itertools
import json
import math
import os
import struct
import time
import zlib

import bpy
import numpy as np
from mathutils import Vector

ATLAS = 2048  # pixels on each side of the picture
SAMPLES = 1024  # rays for each pixel. With fewer, grain is left over, which the denoiser must then guess away.
SEED = 1975  # the same rays on every build, so that the same hall bakes to the same picture
GAP = 0.004  # the space around each piece of the picture, as a share of its side: 8 pixels, so 16 between two
# Pixels around each piece that repeat its edge, so that no seam shows the empty picture behind it. Blender bakes one
# part after the other, and the edge it repeats around a later part covers whatever lies there, also the light of
# an earlier part. So it must end before the next piece, also along a diagonal, where it reaches the square root of
# 2 times as far. hall-file.spec.mjs checks that in the hall of the website.
EDGE = 8
FILLED = 0.3  # the least share of the picture that the faces must cover; a good packing covers about two thirds
KEEP = 99.95  # how many percent of the pixels of a group keep their light unclipped
# How many pixels a part gets for each metre, compared with the others: more for the floor, where the cars stand
# and every shadow shows, and fewer for what is high, dark or far away.
DENSITY = {"Floor": 1.4, "Hall_Shell": 1.0, "Hall_Outside": 1.0, "Hall_Ceiling": 0.5, "Ground": 0.5, "Neighbours": 0.15, "Ground_Far": 0.08}
# The groups of parts that share a scale, and how far the website's camera opens up for each (the design's
# exposure): 2 for the hall and its roof, 8 for the front and the street at blue hour.
GROUPS = {
    "inside": (("Floor", "Hall_Shell"), "inside"),
    "roof": (("Hall_Ceiling",), "inside"),
    "front": (("Hall_Outside", "Ground", "Neighbours"), "outside"),
    "far": (("Ground_Far",), "outside"),
}
PICTURE = "light.webp"  # the name of the picture on the website. build-car.mjs makes it from light.png.
DESIGN = os.path.join(os.path.dirname(os.path.abspath(__file__)), "hall.json")
LUX = 683 * math.pi  # lux for each unit of B: 683 lumen in a watt of white light, and E = π B
LUMA = (0.2126, 0.7152, 0.0722)  # how bright red, green and blue look (Rec. 709)

# The calibration: a white plane 2 m below each test lamp, baked at pixels of 7.8 mm, small enough for the steep
# edge of the spot's beam at 19°.
CALIBRATION = {"plane_m": 2.0, "pixels": 256, "samples": 1024, "height_m": 2.0, "watts": 100.0}
CALIBRATED = 0.02  # how far Cycles may be from physics on the test plane

# The light points: a small square 1 mm before the surface, each in its own cell of a small picture.
PROBE = {"side_m": 0.05, "off_m": 0.001, "pixels": 64, "cell": 8, "samples": 4096}
DIRECT = 0.10  # how far the light straight from the lamps may be from the law of the inverse square
CLOSE = 0.03  # ...where the design marks a point close: under the keys of car 1
DARK = 2.0  # lux by which a dim point may be off: the grain that is left
TOTAL = 0.30  # how far all light may be from its target, or at most...
SLACK = {"inside": 60.0, "outside": 6.0}  # ...these many lux, whichever is more
ENERGY = (1.05, 1.6)  # the light on the inside surfaces against the light of the inside lamps
BLOOM_BEFORE = 1.5  # no surface may show more than this before the exposure...
BLOOM_AFTER = 1.0  # ...nor more than this after it, but within this many metres of a lamp:
NEAR_LAMP = 1.0
SURFACE = 2  # the pixels on each side of a pixel over which the colour of a surface is taken: about 15 cm
FACING = {"up": (0, 0, 1), "down": (0, 0, -1), "+x": (1, 0, 0), "-x": (-1, 0, 0), "+y": (0, 1, 0), "-y": (0, -1, 0)}
# What lets light pass, for Cycles: the glows of the lamps, which only a camera sees, and the sky and the trees,
# clear to every ray but the camera's. Glass lets most of it pass.
CLEAR = ("Sky", "Trees")
GLASS = "Hall_Glass"
# False colours, from dark to bright: below 30 lux, up to 100, 300, 1,000 and 3,000, and above.
# The light walls' layer: a quarter of the pixels and half the rays of the main picture, for light that is soft.
# GAP leaves 8 pixels between two pieces at 1,024, more than the square root of 2 times (edge + 1).
WALLS = {"pixels": 1024, "samples": 512, "edge": 3, "apart_m": 30.0}
WALL_LAYERS = (("Wall_Light_01", "Wall_Light_04"), ("Wall_Light_02", "Wall_Light_05"), ("Wall_Light_03",))
WALLS_PICTURE = "walls.webp"  # the name of the picture on the website. build-car.mjs makes it from walls.png.
PIECE_M = 0.25  # the largest piece of a flat lamp in the sums of physics: a light wall is close to the floor
BANDS = (30, 100, 300, 1000, 3000)
BAND_COLOURS = ((40, 40, 90), (40, 90, 200), (40, 170, 90), (230, 210, 60), (240, 140, 40), (220, 50, 40))


def luminance(colour):
    return sum(weight * value for weight, value in zip(LUMA, colour))


def luminances(pixels):
    return pixels @ np.array(LUMA, dtype=np.float32)


def baked_parts():
    hall = bpy.data.collections["Hall"]
    return sorted((t for t in hall.objects if t.type == "MESH" and "Light" in t.data.uv_layers), key=lambda t: t.name)


def group_of(name):
    for group, (parts, _) in GROUPS.items():
        if name in parts:
            return group
    raise RuntimeError(f'bake.py knows no group for the baked part "{name}": add it to GROUPS.')


def select(parts):
    bpy.ops.object.select_all(action="DESELECT")
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]


def set_up_cycles(scene, samples):
    """Cycles as the design asks: every ray traced the same way on every build, and no light lost on the way."""
    cycles = scene.cycles
    cycles.samples = samples
    cycles.use_adaptive_sampling = False
    cycles.seed = SEED
    cycles.use_light_tree = True
    cycles.max_bounces, cycles.diffuse_bounces, cycles.glossy_bounces = 8, 6, 2
    cycles.transmission_bounces, cycles.transparent_max_bounces = 4, 8
    # Blender clips bright bounces at 10 unless told otherwise, and then light goes missing.
    cycles.sample_clamp_direct = cycles.sample_clamp_indirect = 0.0
    cycles.caustics_reflective = cycles.caustics_refractive = False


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


# --- laying out the picture -----------------------------------------------------------------------------------------


def unwrap(parts):
    """Lays every face of the parts flat into one square without overlaps: the coordinates "Light". Faces that lie
    in one plane and share their edges stay together, so that their light has no seam."""
    select(parts)
    for part in parts:
        part.data.uv_layers.active = part.data.uv_layers["Light"]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    # The picture of light is square. Without correct_aspect=False, Blender would stretch each face to the shape of
    # the photo on its material.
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


def surface_of(part):
    return sum(polygon.area for polygon in part.data.polygons)


def pixels_per_metre(part):
    """How many pixels of the picture fall on a metre of the part's surface."""
    surface = surface_of(part)
    return ATLAS * math.sqrt(share_of_picture(part) / surface) if surface else 0.0


def cover(part, size):
    """The pixels of the picture whose middles lie on a face of the part, as rows (from the bottom, as Blender keeps
    pictures) and columns, and where each lies in the hall."""
    mesh = part.data
    mesh.calc_loop_triangles()
    count = len(mesh.loop_triangles)
    loops = np.empty(count * 3, dtype=np.int32)
    corners = np.empty(count * 3, dtype=np.int32)
    mesh.loop_triangles.foreach_get("loops", loops)
    mesh.loop_triangles.foreach_get("vertices", corners)
    uv = np.empty(len(mesh.loops) * 2, dtype=np.float64)
    mesh.uv_layers["Light"].data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)[loops].reshape(count, 3, 2) * size
    points = np.empty(len(mesh.vertices) * 3, dtype=np.float64)
    mesh.vertices.foreach_get("co", points)
    matrix = np.array(part.matrix_world)
    points = points.reshape(-1, 3) @ matrix[:3, :3].T + matrix[:3, 3]
    points = points[corners].reshape(count, 3, 3)
    rows, columns, places = [], [], []
    for (a, b, c), corner in zip(uv, points):
        low = np.floor(np.minimum(np.minimum(a, b), c)).astype(int).clip(0, size)
        high = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int).clip(0, size)
        if high[0] <= low[0] or high[1] <= low[1]:
            continue
        xs, ys = np.meshgrid(np.arange(low[0], high[0]) + 0.5, np.arange(low[1], high[1]) + 0.5)
        area = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(area) < 1e-12:
            continue
        first = ((b[1] - c[1]) * (xs - c[0]) + (c[0] - b[0]) * (ys - c[1])) / area
        second = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / area
        third = 1.0 - first - second
        inside = (first >= 0) & (second >= 0) & (third >= 0)
        if not inside.any():
            continue
        weights = np.stack([first[inside], second[inside], third[inside]], axis=1)
        rows.append(ys[inside].astype(int))
        columns.append(xs[inside].astype(int))
        places.append(weights @ corner)
    if not rows:
        return np.zeros(0, int), np.zeros(0, int), np.zeros((0, 3))
    return np.concatenate(rows), np.concatenate(columns), np.concatenate(places)


def grown(mask, steps):
    """The mask, grown by `steps` pixels in every direction, along the diagonals too."""
    grow = mask.copy()
    for _ in range(steps):
        wider = grow.copy()
        wider[1:, :] |= grow[:-1, :]
        wider[:-1, :] |= grow[1:, :]
        wider[:, 1:] |= grow[:, :-1]
        wider[:, :-1] |= grow[:, 1:]
        wider[1:, 1:] |= grow[:-1, :-1]
        wider[:-1, :-1] |= grow[1:, 1:]
        wider[1:, :-1] |= grow[:-1, 1:]
        wider[:-1, 1:] |= grow[1:, :-1]
        grow = wider
    return grow


# --- baking ---------------------------------------------------------------------------------------------------------


def bake(parts, name, size, samples, kind="DIFFUSE", passes=None, edge=EDGE):
    """Bakes into a new picture of floats, the same for all parts, and gives back its pixels from the bottom row
    up, as (height, width, 3)."""
    scene = bpy.context.scene
    scene.cycles.samples = samples
    image = bpy.data.images.new(name, size, size, float_buffer=True, alpha=False)
    added = []
    for material in {slot.material for part in parts for slot in part.material_slots if slot.material}:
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
    settings = {"type": kind, "uv_layer": "Light", "margin": edge, "margin_type": "EXTEND", "use_clear": True}
    if kind == "DIFFUSE":
        settings["pass_filter"] = passes
    if kind == "NORMAL":
        # The directions of the faces in the hall, as 0.5 + 0.5 × the normal. The baked parts stand unturned.
        settings.update(normal_space="OBJECT", normal_r="POS_X", normal_g="POS_Y", normal_b="POS_Z")
    bpy.ops.object.bake(target="IMAGE_TEXTURES", **settings)
    for material, target, where in added:
        material.node_tree.nodes.remove(target)
        material.node_tree.nodes.remove(where)
    found = np.empty(size * size * 4, dtype=np.float32)
    image.pixels.foreach_get(found)
    return image, found.reshape(size, size, 4)[:, :, :3]


def save_exr(name, pixels, folder):
    """Saves pixels, from the bottom row up, as a picture of floats, and gives back its Blender image."""
    height, width, _ = pixels.shape
    image = bpy.data.images.new(name, width, height, float_buffer=True, alpha=False)
    rgba = np.concatenate([pixels, np.ones((height, width, 1), dtype=np.float32)], axis=2)
    image.pixels.foreach_set(rgba.astype(np.float32).ravel())
    image.filepath_raw = os.path.join(folder, f"{name}.exr")
    image.file_format = "OPEN_EXR"
    image.save()
    return image


def denoise(light, normals, folder):
    """Takes the grain out of the baked light with Blender's denoiser (OIDN), which only the compositor offers for a
    picture. It also gets the directions of the faces, so that it keeps every edge between two walls, and a white
    albedo, because the denoiser takes directions only together with one, and the light has no colour of a surface.
    A render without a "Render Layers" node does not render the scene, only that."""
    scene = bpy.context.scene
    size = light.shape[0]
    pictures = [
        save_exr("light-raw", light, folder),
        save_exr("light-albedo", np.ones_like(light), folder),
        save_exr("light-normals", normals, folder),
    ]
    tree = bpy.data.node_groups.new("Denoise", "CompositorNodeTree")
    tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    clean = tree.nodes.new("CompositorNodeDenoise")
    clean.inputs["HDR"].default_value = True
    for picture, socket in zip(pictures, ("Image", "Albedo", "Normal")):
        read = tree.nodes.new("CompositorNodeImage")
        read.image = picture
        tree.links.new(read.outputs["Image"], clean.inputs[socket])
    output = tree.nodes.new("NodeGroupOutput")
    tree.links.new(clean.outputs["Image"], output.inputs[0])
    scene.compositing_node_group = tree
    scene.render.resolution_x = scene.render.resolution_y = size
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_depth = "32"
    target = os.path.join(folder, "light-denoised.exr")
    scene.render.filepath = target
    bpy.ops.render.render(write_still=True)
    scene.compositing_node_group = None
    bpy.data.node_groups.remove(tree)
    result = bpy.data.images.load(target, check_existing=False)
    found = np.empty(size * size * 4, dtype=np.float32)
    result.pixels.foreach_get(found)
    bpy.data.images.remove(result)
    for picture in pictures:
        path = picture.filepath_raw
        bpy.data.images.remove(picture)
        os.remove(path)
    os.remove(target)
    return found.reshape(size, size, 4)[:, :, :3]


def world_strength(scene, strength):
    """Turns the sky's light on (1) or off (0), for the checks of light straight from the lamps."""
    world = scene.world
    if world.node_tree is None:
        world.use_nodes = True
    for node in world.node_tree.nodes:
        if node.type == "BACKGROUND":
            node.inputs["Strength"].default_value = strength


def plain_material(name):
    """A new white material that a bake can write through."""
    material = bpy.data.materials.new(name)
    if material.node_tree is None:
        material.use_nodes = True
    return material


# --- physics --------------------------------------------------------------------------------------------------------


def spot_curve(cosine, half, blend):
    """How much of a spot's light goes into a direction at an angle from its axis whose cosine is `cosine`: 1 in
    the middle of the beam, 0 outside its cone, and a smooth step between, as Cycles has it."""
    edge = math.cos(half)
    if blend <= 0.0:
        return 1.0 if cosine > edge else 0.0
    step = min(1.0, max(0.0, (cosine - edge) / ((1.0 - edge) * blend)))
    return step * step * (3.0 - 2.0 * step)


def lamps_of(scene):
    """The lamps that light the bake, each with its white watts (watts × the luminance of its colour), where it
    stands and shines, and, for a flat lamp, the pieces it is cut into for the sums."""
    found = []
    for thing in scene.objects:
        if thing.type != "LIGHT" or thing.hide_render:
            continue
        light = thing.data
        matrix = thing.matrix_world
        lamp = {
            "name": thing.name,
            "kind": light.type,
            "watts": light.energy * luminance(light.color),
            "at": matrix.translation.copy(),
            "aim": (matrix.to_3x3() @ Vector((0.0, 0.0, -1.0))).normalized(),
        }
        if light.type == "SPOT":
            lamp["half"], lamp["blend"] = light.spot_size / 2, light.spot_blend
        if light.type in ("POINT", "SPOT"):
            lamp["radius"] = light.shadow_soft_size  # Cycles makes it a ball of this radius
        if light.type == "AREA":
            pieces = []
            width, height = (light.size, light.size) if light.shape in ("SQUARE", "DISK") else (light.size, light.size_y)
            # At least 8 × 8, and none larger than PIECE_M, so that the sums stay right close to a big lamp.
            across, up = (max(8, math.ceil(side / PIECE_M)) for side in (width, height))
            for i in range(across):
                for j in range(up):
                    u, v = (i + 0.5) / across - 0.5, (j + 0.5) / up - 0.5
                    if light.shape in ("DISK", "ELLIPSE") and u * u + v * v > 0.25:
                        continue
                    pieces.append(matrix @ Vector((u * width, v * height, 0.0)))
            lamp["pieces"] = pieces
        found.append(lamp)
    return found


def flux_in_cone(lamp):
    """The watts of white light that a lamp sends out: all of them for a point or a flat lamp, and for a spot
    those inside its cone, P/(4π) for each steradian times its curve."""
    if lamp["kind"] != "SPOT":
        return lamp["watts"]
    steps = 2000
    total = 0.0
    for k in range(steps):
        angle = (k + 0.5) / steps * lamp["half"]
        total += spot_curve(math.cos(angle), lamp["half"], lamp["blend"]) * math.sin(angle) * lamp["half"] / steps
    return lamp["watts"] / (4 * math.pi) * 2 * math.pi * total


def light_from(lamp, point, normal, scene=None):
    """B at `point` on a surface facing `normal`, straight from one lamp, by the law of the inverse square:
    I × cos(incidence) / (π d²). Without a scene, nothing stands in the way. With one, only the parts of the lamp
    that the point sees count, as in Cycles: each piece of a flat lamp, and points across the ball of a point or
    spot lamp, which may peek past a shade that hides the lamp's middle. Light through glass counts at the share
    that a pane lets through."""
    total = 0.0
    centre = lamp["at"]
    pieces = lamp.get("pieces")
    if pieces is None:
        # The ball as the point sees it: a disc across the line to the point, in its middle and on two rings.
        towards = (point - centre).normalized()
        side = towards.orthogonal().normalized()
        up = towards.cross(side)
        radius = lamp.get("radius", 0.0) if scene else 0.0
        pieces = [centre] + [
            centre + (side * math.cos(angle) + up * math.sin(angle)) * radius * ring
            for ring in (0.5, 0.9)
            for angle in (k * math.pi / 4 + ring for k in range(8))
        ] if radius > 0 else [centre]
    for source in pieces:
        towards = point - source
        distance = towards.length
        towards /= distance
        incidence = -normal.dot(towards)
        if incidence <= 0.0:
            continue
        if lamp["kind"] == "POINT":
            intensity = lamp["watts"] / (4 * math.pi) / len(pieces)
        elif lamp["kind"] == "SPOT":
            cone = spot_curve(lamp["aim"].dot((point - centre).normalized()), lamp["half"], lamp["blend"])
            intensity = lamp["watts"] / (4 * math.pi) * cone / len(pieces)
        else:  # a flat lamp shines as its cosine has it: P/(πA) × A × cos, here for one piece of it
            intensity = lamp["watts"] / math.pi * max(0.0, lamp["aim"].dot(towards)) / len(pieces)
        if intensity <= 0.0:
            continue
        seen = 1.0
        if scene is not None:
            blocker, panes = in_the_way(scene, source + towards * 0.02, point)
            seen = 0.0 if blocker else through_a_pane() ** panes
        total += seen * intensity * incidence / (math.pi * distance * distance)
    return total


def material_at(thing, index):
    polygons = thing.data.polygons
    if index < 0 or index >= len(polygons) or not thing.material_slots:
        return None
    material = thing.material_slots[polygons[index].material_index].material
    return material.name if material else None


def in_the_way(scene, start, end):
    """What stands in the way of light from `start` to `end`: the name of the first thing that stops it, or None,
    and the panes of glass it passes. The glows of the lamps, the sky and the trees let light pass in Cycles."""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    direction = end - start
    left = direction.length
    direction.normalize()
    origin = start.copy()
    panes = 0
    for _ in range(64):
        hit, where, _, index, thing, _ = scene.ray_cast(depsgraph, origin, direction, distance=left - 1e-3)
        if not hit:
            break
        name = thing.original.name if thing.original else thing.name
        if not (name in CLEAR or name.startswith("Light_")):
            if material_at(thing, index) != GLASS:
                return name, panes
            panes += 1
        step = (where - origin).length + 1e-4
        left -= step
        origin = where + direction * 1e-4
        if left <= 1e-3:
            break
    return None, panes


def through_a_pane():
    """How much light a pane of the hall's glass lets through to a shadow ray of Cycles: 1 minus its alpha."""
    global PANE
    if PANE is None:
        for node in bpy.data.materials[GLASS].node_tree.nodes:
            if node.type == "BSDF_PRINCIPLED":
                PANE = 1.0 - node.inputs["Alpha"].default_value
                break
        else:
            raise RuntimeError(f"The material {GLASS} has no Principled BSDF, whose alpha says how much light it lets pass.")
    return PANE


PANE = None  # what a pane lets through, read once


# --- the calibration ------------------------------------------------------------------------------------------------


def calibrate(card):
    """Checks on a white test plane that Cycles gives the light that physics says, before the hall is baked: a point
    lamp, a spot on its axis and at 15° and 19° from it, and a flat lamp, one at a time, 2 m above the plane. If not,
    the build stops, because then the brightness that hall.py gives the glows would not match the light."""
    hall = bpy.context.scene
    test = bpy.data.scenes.new("Calibration")
    test.render.engine = "CYCLES"
    test.cycles.device = hall.cycles.device
    set_up_cycles(test, CALIBRATION["samples"])
    test.world = bpy.data.worlds.new("Calibration")
    world_strength(test, 0.0)
    side, pixels, high, watts = (CALIBRATION[key] for key in ("plane_m", "pixels", "height_m", "watts"))
    mesh = bpy.data.meshes.new("Calibration")
    half = side / 2
    mesh.from_pydata([(-half, -half, 0), (half, -half, 0), (half, half, 0), (-half, half, 0)], [], [(0, 1, 2, 3)])
    layer = mesh.uv_layers.new(name="Light")
    for loop, uv in zip(layer.data, ((0, 0), (1, 0), (1, 1), (0, 1))):
        loop.uv = uv
    material = plain_material("Calibration")
    mesh.materials.append(material)
    plane = bpy.data.objects.new("Calibration", mesh)
    test.collection.objects.link(plane)
    window = bpy.context.window
    window.scene = test
    started = time.time()
    results = []
    try:
        cases = (
            ("point", "POINT", {}, (0.0,)),
            ("spot", "SPOT", {"spot_size": math.radians(40), "spot_blend": 0.5}, (0.0, 15.0, 19.0)),
            ("flat", "AREA", {"shape": "SQUARE", "size": 1.0}, (0.0,)),
        )
        for label, kind, settings, angles in cases:
            light = bpy.data.lights.new(f"Calibration {label}", kind)
            light.energy = watts
            light.color = (1.0, 1.0, 1.0)
            if kind != "AREA":
                light.shadow_soft_size = 0.0
            for key, value in settings.items():
                setattr(light, key, value)
            lamp = bpy.data.objects.new(f"Calibration {label}", light)
            lamp.location = (0.0, 0.0, high)  # it shines along its -Z, straight down
            test.collection.objects.link(lamp)
            image, found = bake([plane], f"Calibration {label}", pixels, CALIBRATION["samples"], passes={"DIRECT"}, edge=0)
            bpy.data.images.remove(image)
            described = lamps_of(test)[0]
            for angle in angles:
                # The mean of 4 × 4 pixels, against the law at the middles of the same pixels.
                x = high * math.tan(math.radians(angle))
                column = int((x + half) / side * pixels)
                row = pixels // 2
                block = [(row + i, column + j) for i in range(-2, 2) for j in range(-2, 2)]
                baked = float(np.mean([luminance(found[r, c]) for r, c in block]))
                expected = float(np.mean([
                    light_from(described, Vector(((c + 0.5) / pixels * side - half, (r + 0.5) / pixels * side - half, 0.0)), Vector((0, 0, 1)))
                    for r, c in block
                ]))
                results.append((label, angle, baked, expected))
            test.collection.objects.unlink(lamp)
            bpy.data.objects.remove(lamp)
            bpy.data.lights.remove(light)
    finally:
        window.scene = hall
        bpy.data.objects.remove(plane)
        bpy.data.meshes.remove(mesh)
        bpy.data.materials.remove(material)
        world = test.world
        bpy.data.scenes.remove(test)
        bpy.data.worlds.remove(world)
    print(f"Calibrated the lamps on {card} in {time.time() - started:.0f} s:")
    wrong = []
    for label, angle, baked, expected in results:
        print(f"  {label:5} at {angle:4.1f}°: Cycles {baked:.4f}, physics {expected:.4f}, {baked / expected - 1:+.2%}")
        if abs(baked / expected - 1) > CALIBRATED:
            wrong.append(f"{label} at {angle}°")
    if wrong:
        raise RuntimeError(
            f"Cycles is more than {CALIBRATED:.0%} from physics for the {', '.join(wrong)}: the rules of hall.py's lamps "
            "(watts, the spot's curve, a flat lamp's radiance) no longer hold in this Blender."
        )


# --- the checks after the bake --------------------------------------------------------------------------------------


def light_points(scene, points):
    """Places a small square on the surface at each light point of the design, 1 mm before it, each with its own
    cell of a small picture. The squares are taken away again before the Blender file is saved."""
    cells = PROBE["pixels"] // PROBE["cell"]
    if len(points) > cells * cells:
        raise RuntimeError(f"The design has {len(points)} light points, and the probe picture holds {cells * cells}.")
    vertices, faces, places = [], [], []
    for index, point in enumerate(points):
        normal = Vector(FACING[point["facing"]])
        at = Vector(point["at_m"])
        # The surface itself: the design's numbers may lie a little before or behind it.
        start = at + normal * 0.2
        depsgraph = bpy.context.evaluated_depsgraph_get()
        hit, where, _, _, thing, _ = scene.ray_cast(depsgraph, start, -normal, distance=0.5)
        if not hit or (where - at).length > 0.15:
            raise RuntimeError(f"No surface faces {point['facing']} at light point {point['name']} {tuple(at)}.")
        centre = where + normal * PROBE["off_m"]
        along = normal.orthogonal().normalized()
        up = normal.cross(along)
        half = PROBE["side_m"] / 2
        first = len(vertices)
        for du, dv in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            vertices.append(centre + (along * du + up * dv) * half)
        faces.append((first, first + 1, first + 2, first + 3))
        places.append((point, centre, normal))
    mesh = bpy.data.meshes.new("Probe_Points")
    mesh.from_pydata([tuple(v) for v in vertices], [], faces)
    layer = mesh.uv_layers.new(name="Light")
    size, cell = PROBE["pixels"], PROBE["cell"]
    for index, polygon in enumerate(mesh.polygons):
        column, row = index % (size // cell), index // (size // cell)
        low, high = (column * cell + 1) / size, (column * cell + cell - 1) / size
        bottom, top = (row * cell + 1) / size, (row * cell + cell - 1) / size
        for loop, uv in zip(polygon.loop_indices, ((low, bottom), (high, bottom), (high, top), (low, top))):
            layer.data[loop].uv = uv
    material = plain_material("Probe_Points")
    mesh.materials.append(material)
    probes = bpy.data.objects.new("Probe_Points", mesh)
    scene.collection.objects.link(probes)
    return probes, places


def read_cells(found, count):
    """The light in the middle of each cell of the probe picture, as lux."""
    size, cell = PROBE["pixels"], PROBE["cell"]
    values = []
    for index in range(count):
        column, row = index % (size // cell), index // (size // cell)
        block = found[row * cell + 2 : row * cell + cell - 2, column * cell + 2 : column * cell + cell - 2]
        values.append(float(luminances(block.reshape(-1, 3)).mean()) * LUX)
    return values


def check_points(scene, points, lamps, sky=True):
    """Bakes the light at the light points, once straight from the lamps with the sky dark, once in all, and checks
    both: the first against the law of the inverse square, the second against the design's targets. Without the
    sky, the light of the lamps alone is checked both times."""
    probes, places = light_points(scene, points)
    started = time.time()
    try:
        world_strength(scene, 0.0)
        image, found = bake([probes], "Probe direct", PROBE["pixels"], PROBE["samples"], passes={"DIRECT"}, edge=1)
        bpy.data.images.remove(image)
        direct = read_cells(found, len(places))
        world_strength(scene, 1.0 if sky else 0.0)
        image, found = bake([probes], "Probe total", PROBE["pixels"], PROBE["samples"], passes={"DIRECT", "INDIRECT"}, edge=1)
        bpy.data.images.remove(image)
        total = read_cells(found, len(places))
    finally:
        world_strength(scene, 1.0)
        mesh, material = probes.data, probes.data.materials[0]
        bpy.data.objects.remove(probes)
        bpy.data.meshes.remove(mesh)
        bpy.data.materials.remove(material)
    print(f"Baked the {len(places)} light points in {time.time() - started:.0f} s. Lux: straight from the lamps (Cycles, physics), all light (Cycles, target):")
    wrong = []
    for (point, centre, normal), cycles_direct, cycles_total in zip(places, direct, total):
        expected = sum(light_from(lamp, centre, normal, scene) for lamp in lamps) * LUX
        outside = point["at_m"][1] < 0
        allowed = CLOSE if point.get("close") else DIRECT
        # The share, or for a dim point a few lux, which is the grain that is left after 4,096 rays.
        if abs(cycles_direct - expected) <= max(allowed * expected, DARK):
            verdict = "ok"
        else:
            verdict = f"off by more than {allowed:.0%}" if expected >= DARK else "too bright"
        if verdict != "ok":
            wrong.append(f"{point['name']} straight from the lamps ({cycles_direct:.0f} lux against {expected:.0f}, {verdict})")
        target = point["lux"]
        slack = max(TOTAL * target, SLACK["outside" if outside else "inside"])
        if abs(cycles_total - target) > slack:
            wrong.append(f"{point['name']} in all ({cycles_total:.0f} lux against {target})")
        print(
            f"  {point['name']:3} {point['what']:46} {cycles_direct:7.0f} {expected:7.0f}  {verdict:26}"
            f"{cycles_total:7.0f} {target:6}"
        )
    return wrong


def check_energy(parts, light, covers, lamps):
    """The light on the walls, the floor and the ceiling of the hall, against the light of the lamps inside it. More
    falls on them than the lamps send out, because light that bounces off one surface falls on the next."""
    inside = [part for part in parts if GROUPS[group_of(part.name)][1] == "inside"]
    received = 0.0
    for part in inside:
        rows, columns, _ = covers[part.name]
        received += math.pi * float(luminances(light[rows, columns]).mean()) * surface_of(part)
    hall = [lamp for lamp in lamps if abs(lamp["at"].x) < 8 and 0 < lamp["at"].y < 68]
    sent = sum(flux_in_cone(lamp) for lamp in hall)
    ratio = received / sent
    print(f"Energy: {received:.0f} W fall on the inside surfaces, {sent:.0f} W leave the {len(hall)} lamps inside: {ratio:.2f} times.")
    if ENERGY[0] <= ratio <= ENERGY[1]:
        return []
    return [f"the light inside falls {ratio:.2f} times as strong as the lamps send it, outside {ENERGY[0]}…{ENERGY[1]}"]


def local_mean(values, radius):
    """The mean of the square of (2 × radius + 1)² pixels around each pixel of a picture."""
    size = 2 * radius + 1
    total = np.pad(np.pad(values, radius, mode="edge").cumsum(0).cumsum(1), ((1, 0), (1, 0)))
    return (total[size:, size:] - total[:-size, size:] - total[size:, :-size] + total[:-size, :-size]) / size**2


def check_bloom(parts, light, colour, covers, scales, scale_of, lamps, design):
    """Only lamps may glow on the website, so the surfaces keep to two rules.

    - Before the exposure, no pixel may show more than BLOOM_BEFORE: the website's bloom starts at 2.
    - After the exposure, no surface may show more than BLOOM_AFTER, which is brighter than white, but within
      NEAR_LAMP of a lamp, as a real wall beside a lamp does. A surface here is a patch of about 15 cm (SURFACE),
      and what it shows is the mean of its colour times its light, as a visitor sees it from a few metres: a
      single bright grain of a photo, or a pixel at a corner, may show more, as in a camera, where it does not
      glow either.
    """
    places = np.array([tuple(lamp["at"]) for lamp in lamps])
    shown = colour * np.minimum(light, scale_of[:, :, None])
    patch = np.stack([local_mean(shown[:, :, channel], SURFACE) for channel in range(3)], axis=2)
    problems = []
    print("The brightest surfaces show, before the exposure, after it, and after it farther than 1 m from a lamp:")
    for part in parts:
        group = group_of(part.name)
        exposure = design["exposure"][GROUPS[group][1]]
        rows, columns, where = covers[part.name]
        if not len(rows):
            continue
        before = luminances(shown[rows, columns])
        after = luminances(patch[rows, columns]) * exposure
        # A thousand pixels at a time, to spare memory.
        far = np.zeros(len(after), dtype=bool)
        bright = np.flatnonzero(after > BLOOM_AFTER)
        for first in range(0, len(bright), 1000):
            chunk = bright[first : first + 1000]
            gaps = np.linalg.norm(where[chunk][:, None, :] - places[None, :, :], axis=2).min(axis=1)
            far[chunk] = gaps > NEAR_LAMP
        away = float(after[far].max()) if far.any() else float(after[after <= BLOOM_AFTER].max(initial=0.0))
        print(f"  {part.name:16} {before.max():5.2f} {after.max():5.2f} {away:5.2f}")
        if before.max() >= BLOOM_BEFORE:
            problems.append(f"{part.name} shows {before.max():.2f} before the exposure, and the bloom would make it glow")
        if far.any():
            spot = where[far][np.argmax(after[far])]
            problems.append(
                f"{part.name} shows {away:.2f} after the exposure at {int(far.sum())} pixels farther than {NEAR_LAMP} m "
                f"from a lamp, the brightest at {tuple(round(float(value), 2) for value in spot)}"
            )
    return problems


def false_colours(parts, light, covers, folder):
    """Pictures of the light of each group in false colours, for a person to look at: dark blue below 30 lux, then
    blue, green, yellow and orange up to 3,000 lux, and red above."""
    for group, (names, _) in GROUPS.items():
        picture = np.zeros((ATLAS, ATLAS, 3), dtype=np.uint8)
        for part in parts:
            if part.name not in names:
                continue
            rows, columns, _ = covers[part.name]
            lux = luminances(light[rows, columns]) * LUX
            band = np.searchsorted(np.array(BANDS), lux)
            picture[rows, columns] = np.array(BAND_COLOURS, dtype=np.uint8)[band]
        write_png(os.path.join(folder, f"light-{group}-lux.png"), picture[::-1], bits=8)


def check_views(scene, design):
    """From the street, every lamp and lit window that faces it can be seen: nothing stands in the way of at least
    one of a few points of its glow, and a tree's crown counts as its box."""
    eye = bpy.data.objects["Cam_Outside"].matrix_world.translation
    boxes = []
    for tree in design["trees"]["limes"]:
        (x, y), high, (radius, base) = tree["at_m"], tree["height_m"], tree["crown_m"]
        boxes.append((Vector((x - radius, y - radius, base)), Vector((x + radius, y + radius, high))))
    hidden, seen = [], 0
    for thing in bpy.data.collections["Hall"].objects:
        if not thing.name.startswith("Light_") or thing.get("kind") not in ("lantern", "flood", "window"):
            continue
        corners = [thing.matrix_world @ vertex.co for vertex in thing.data.vertices]
        centre = sum(corners, Vector()) / len(corners)
        # The axis that hall.py wrote for the website, which counts in its coordinates: x, z, -y of Blender.
        x, y, z = thing["axis"]
        if Vector((x, -z, y)).dot(eye - centre) <= 0:
            continue  # it faces away from the street, so nobody sees it glow from there
        seen += 1
        # The middle, and halfway from the middle to each corner: a bar of a window may hide the middle alone.
        points = [centre] + [(centre + corner) / 2 for corner in corners]
        blockers = []
        for point in points:
            blocker, _ = in_the_way(scene, eye, point)  # glass hides nothing
            if blocker is None:
                blocker = "a tree" if any(crosses_box(eye, point, low, high) for low, high in boxes) else None
            if blocker is None:
                break
            blockers.append(blocker)
        else:
            hidden.append(f"{thing.name} ({thing['kind']}) behind {', '.join(sorted(set(blockers)))}")
    print(f"From the street, {seen - len(hidden)} of the {seen} lamps and windows that face it can be seen.")
    return [f"from the street, {name} cannot be seen" for name in hidden]


def crosses_box(start, end, low, high):
    """Whether the line from start to end passes through the box from low to high."""
    direction = end - start
    near, far = 0.0, 1.0
    for axis in range(3):
        if abs(direction[axis]) < 1e-9:
            if not low[axis] <= start[axis] <= high[axis]:
                return False
            continue
        a, b = (low[axis] - start[axis]) / direction[axis], (high[axis] - start[axis]) / direction[axis]
        near, far = max(near, min(a, b)), min(far, max(a, b))
        if near > far:
            return False
    return True


# --- the light walls' layer -----------------------------------------------------------------------------------------


def bake_walls(scene, parts, design, folder):
    """Bakes the light of the light walls, one layer at a time, with only the walls of that layer lit and the sky
    dark, and checks each layer as the hall's light is checked: its energy, and its light points straight from the
    walls and in all. Writes walls.png and gives back the scale of its light and the problems found."""
    size, edge = WALLS["pixels"], WALLS["edge"]
    lamps = [thing for thing in scene.objects if thing.type == "LIGHT"]
    walls = {thing.name: thing for thing in lamps if thing.name.startswith("Wall_Light_")}
    listed = sorted(name for layer in WALL_LAYERS for name in layer)
    if sorted(walls) != listed:
        raise RuntimeError(f"bake.py bakes the light walls {listed}, and the hall has {sorted(walls)}.")
    for layer in WALL_LAYERS:
        for one, other in itertools.combinations(layer, 2):
            apart = (walls[one].matrix_world.translation - walls[other].matrix_world.translation).length
            if apart < WALLS["apart_m"]:
                raise RuntimeError(f"{one} and {other} share a layer, but stand only {apart:.1f} m apart.")
    image, facing = bake(parts, "Bake_Walls_Normals", size, 1, kind="NORMAL", edge=edge)
    bpy.data.images.remove(image)
    normals = np.where(facing.sum(axis=2, keepdims=True) > 0, facing * 2.0 - 1.0, 0.0).astype(np.float32)
    covers = {part.name: cover(part, size) for part in parts}
    points = design["wall_points"]["points"]
    hidden = {thing.name: thing.hide_render for thing in lamps}
    layers, problems = [], []
    try:
        for names in WALL_LAYERS:
            for thing in lamps:
                thing.hide_render = thing.name not in names
            world_strength(scene, 0.0)
            started = time.time()
            image, raw = bake(parts, "Bake_Walls", size, WALLS["samples"], passes={"DIRECT", "INDIRECT"}, edge=edge)
            bpy.data.images.remove(image)
            light = denoise(raw, normals, folder)
            print(f"Baked the light of {' and '.join(names)} in {time.time() - started:.0f} s.")
            lit = lamps_of(scene)
            problems += [f"{' and '.join(names)}: {problem}" for problem in check_energy(parts, light, covers, lit)]
            mine = [point for point in points if f"Wall_Light_{point['wall']:02d}" in names]
            problems += check_points(scene, mine, lit, sky=False)
            layers.append(luminances(light))
    finally:
        world_strength(scene, 1.0)
        for thing in lamps:
            thing.hide_render = hidden[thing.name]
    inside = np.zeros((size, size), dtype=bool)
    for part in parts:
        if GROUPS[group_of(part.name)][1] == "inside":
            rows, columns, _ = covers[part.name]
            inside[rows, columns] = True
    scale = float(np.percentile(np.stack(layers)[:, inside], KEEP))
    # The top row first, as a PNG has it: the first layer at the top, then the second, then the third.
    stacked = np.concatenate([np.sqrt(np.clip(layer[::-1] / scale, 0.0, 1.0)) for layer in layers], axis=0)
    write_png(os.path.join(folder, "walls.png"), np.round(stacked * 255), bits=8)
    print(f"walls.png: {len(layers)} layers, the light divided by {scale:.4f}.")
    return scale, problems


# --- writing --------------------------------------------------------------------------------------------------------


def write_png(path, pixels, bits=16):
    """Saves a picture with the top row first, as a PNG: values from 0 to 1 with 16 bits for each colour, or whole
    numbers from 0 to 255 with 8. A picture of (height, width) is grey, one of (height, width, 3) has colours."""
    height, width = pixels.shape[:2]
    kind = 0 if pixels.ndim == 2 else 2
    if bits == 16:
        data = np.round(np.clip(pixels, 0.0, 1.0) * 65535).astype(">u2")
    else:
        data = pixels.astype(np.uint8)
    raw = b"".join(b"\x00" + data[row].tobytes() for row in range(height))

    def chunk(kind, body):
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body) & 0xFFFFFFFF)

    header = struct.pack(">IIBBBBB", width, height, bits, kind, 0, 0, 0)
    with open(path, "wb") as file:
        file.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b""))


def to_screen(values):
    values = np.clip(values, 0.0, 1.0)
    return np.where(values <= 0.0031308, values * 12.92, 1.055 * np.power(values, 1 / 2.4) - 0.055)


def main():
    if not bpy.data.filepath:
        raise RuntimeError("Open the hall's Blender file first: light.png goes into its folder.")
    with open(DESIGN, encoding="utf-8") as file:
        design = json.load(file)
    folder = os.path.dirname(bpy.data.filepath)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    card = use_graphics_card(scene)
    calibrate(card)
    set_up_cycles(scene, SAMPLES)
    parts = baked_parts()
    if not parts:
        raise RuntimeError('No part of the hall has the coordinates "Light". Make the hall with hall.py first.')
    for part in parts:
        if part.matrix_world != part.matrix_world.Identity(4):
            raise RuntimeError(f"{part.name} is moved or turned: the directions of its faces would be baked wrong.")

    started = time.time()
    unwrap(parts)
    print(f"Laid out {len(parts)} parts in {time.time() - started:.0f} s. Pixels for each metre:")
    for part in parts:
        print(f"  {part.name:16} {pixels_per_metre(part):5.1f}")
    covers = {part.name: cover(part, ATLAS) for part in parts}

    started = time.time()
    image, raw = bake(parts, "Bake_Light", ATLAS, SAMPLES, passes={"DIRECT", "INDIRECT"})
    bpy.data.images.remove(image)
    print(f"Baked the light with {SAMPLES} rays a pixel on {card} in {time.time() - started:.0f} s.")
    image, facing = bake(parts, "Bake_Normals", ATLAS, 1, kind="NORMAL")
    bpy.data.images.remove(image)
    normals = np.where(facing.sum(axis=2, keepdims=True) > 0, facing * 2.0 - 1.0, 0.0).astype(np.float32)
    used = raw.max(axis=2) > 0  # the pixels on a surface or around one; the rest stays empty
    started = time.time()
    light = denoise(raw, normals, folder)
    print(f"Took out the grain in {time.time() - started:.0f} s.")

    # Each group gets its own scale: its brightest light but the brightest 0.05% of its pixels, which then clip.
    scales, masks = {}, {}
    scale_of = np.full((ATLAS, ATLAS), np.nan, dtype=np.float32)
    for group, (names, _) in GROUPS.items():
        mask = np.zeros((ATLAS, ATLAS), dtype=bool)
        for name in names:
            if name in covers:
                rows, columns, _ = covers[name]
                mask[rows, columns] = True
        if not mask.any():
            continue
        brightest = light.max(axis=2)[mask]
        scales[group], masks[group] = float(np.percentile(brightest, KEEP)), mask
        scale_of[mask] = scales[group]
        clipped = (brightest > scales[group]).mean()
        print(f"  {group:6} light up to {brightest.max():.3f}, scaled by {scales[group]:.4f}, {clipped:.3%} of its pixels clipped")
    # The repeated edge around each piece takes the scale of its piece.
    for group, mask in masks.items():
        scale_of[grown(mask, EDGE + 2) & np.isnan(scale_of)] = scales[group]
    scale_of[np.isnan(scale_of)] = scales["inside"]
    # Blender keeps the bottom row first, and a PNG starts with the top one.
    write_png(os.path.join(folder, "light.png"), to_screen(light[::-1] / scale_of[::-1, :, None]))
    print(f"light.png: {used.mean():.0%} of the pixels used.")

    image, colour = bake(parts, "Bake_Colour", ATLAS, 1, passes={"COLOR"})
    bpy.data.images.remove(image)
    lamps = lamps_of(scene)
    # Every check runs and reports, and then the build stops if any failed.
    problems = check_bloom(parts, light, colour, covers, scales, scale_of, lamps, design)
    problems += check_energy(parts, light, covers, lamps)
    false_colours(parts, light, covers, folder)
    problems += check_points(scene, design["light_points"]["points"], lamps)
    problems += check_views(scene, design)
    walls_scale, wrong = bake_walls(scene, parts, design, folder)
    problems += wrong
    if problems:
        raise RuntimeError("The light breaks the design:\n  " + "\n  ".join(problems))

    scene["light_map"] = PICTURE
    scene["light_scale"] = scales["inside"]
    scene["walls_map"] = WALLS_PICTURE
    scene["wall_light_scale"] = walls_scale
    # Each light wall's point tells the engine which layer of walls.png holds the wall's light.
    for layer, names in enumerate(WALL_LAYERS):
        for name in names:
            bpy.data.objects[name.replace("Wall_Light_", "Wall_Bay_")]["walls_layer"] = layer
    for part in parts:
        part["light_scale"] = scales[group_of(part.name)]
    bpy.ops.wm.save_mainfile()
    print(f"Saved {bpy.data.filepath}")


if __name__ == "__main__":
    main()
