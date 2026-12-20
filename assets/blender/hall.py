"""Builds the hall of the website from its design file, assets/blender/hall.json (milestone 4 of PLAN.md and
docs/hall-brief.md): a brick workshop of about 1930, turned into a showroom for classic cars, at blue hour.

From a terminal it makes the hall's Blender file from nothing:

    blender --background --python-exit-code 1 --python assets/blender/hall.py -- assets/blender/hall.json assets/source/hall/work.blend

assets/pipeline/build-hall.mjs does that, bakes the light with bake.py, exports the hall with export.py and
compresses it for the website. The script replaces the collection "Hall", so running it twice gives the same hall, not
two halls.

The hall keeps what section 3.3 fixes, and that is written here: a room of 16 by 68 m, five places for
cars, a point behind each car for its light wall, the points of the camera, and a steel frame every 10 m. The
design file says the rest: the brick, the steel, the windows, the lamps, the front, the street and the sky.

The website does not work out the light of the hall. Blender does that once, with every lamp and every bounce
of light off a wall, and stores it as a picture (bake.py). The website then shows that picture on the walls,
like a photo. So each lamp here is two things: a real Blender lamp, which lights the hall while the light is
baked and is not exported, and, where somebody can look into the lamp, a glowing shape `Light_…`, which the
website shows. Both follow from the lamp's watts and colour, as physics has it (round 3 of docs/hall-brief.md):

- the colour of a lamp comes from its colour temperature in kelvin, seen against a white of 3500 K;
- a spotlight of P watts sends P/4π watts per steradian into its cone, so the glow of its lens is P/(4π·area);
- a diffuser of P watts, such as the opal glass of a pendant, glows with P/(π·area).

Light is measured as Blender measures it: watts per square metre, divided by π. 1 is 2,146 lux, and a surface
shows its albedo times that. What glows without being lit (the sky, the far town, the trees) is written in the
design as the value a visitor should see, and divided here by the exposure outside.

Surfaces with a photo (brick, concrete, asphalt) take it from assets/source/textures/, where the downloads of
assets/SOURCES.md lie. The photo repeats as often as its real size says, and it is made as light or dark as the
albedo of the design.

Blender measures in metres, and Z points up. The doors are at Y = 0, and the hall runs towards +Y. X points
to the right of somebody who walks in. export.py turns that into the directions of the website, where Y
points up and the hall runs towards -Z.

An anchor is a named point without a shape. Four kinds have a direction, said here for Blender:
- a car at `Bay_…` stands as its own file has it, with the nose towards -Y, which is where the doors are;
- a wall at `Wall_Bay_…` is looked at from its -Y side, and its Z points up. The point is the middle of its foot;
- the sign at `Sign_Front` is looked at from its -Y side as well, from the street. The point is its middle;
- a camera at `Cam_…` looks along +Y, and its Z points up.
"""

import json
import math
import os
import random
import sys

import bpy
import numpy as np
from mathutils import Vector, geometry

COLLECTION = "Hall"
HERE = os.path.dirname(os.path.abspath(__file__))
TEXTURES = os.path.normpath(os.path.join(HERE, "..", "source", "textures"))

# What every design keeps (section 3.3 of PLAN.md and docs/hall-brief.md). All measures in metres.
WIDTH, LENGTH = 16.0, 68.0
HALF = WIDTH / 2
BAY_COUNT, BAY_FIRST, BAY_EVERY, BAY_FROM_MIDDLE = 5, 18.0, 10.0, 3.5
LIGHT_WALL = (8.8, 4.7)  # width, height
LIGHT_WALL_BEFORE_WALL = 0.35
# A steel frame stands every 10 m, its columns 0.6 m clear of every light wall.
COLUMNS = tuple(3.0 + 10.0 * index for index in range(7))
EYE = 1.9  # the camera in the hall
BEFORE_CAR = 12.0

SIDE_WALL = 0.45  # how thick the side walls are
WINDOW_IN = 0.3  # how far into a side wall the frame of a window stands, from the inside
SLAB = (4.0, 5.0)  # the slabs of the floor, across and along the hall. Their joints line up with the frames.
GROUND = (60.0, 80.0, 100.0)  # how far the ground reaches: to each side, before the doors, behind them
PICTURE = 1024  # the longest side of a surface's picture, in pixels, unless its design asks for fewer ("picture_px")
# The dome of the sky: its radius, its middle along the hall, and how far below the ground its foot reaches, so
# that no gap shows beyond the edge of the ground. It holds the whole ground, and from every place of the camera its
# far side is nearer than 200 m, where the website's camera stops seeing.
SKY = (130.0, 11.0, -12.0)
SKY_SIDES = 32
SEED = 1975  # the year of the oldest car. The same seed gives the same hall every time.
# Faces that meet at a smaller angle than this are shaded as one rounded surface: the fillets of a rolled column, a
# tube, a rivet. The edges of boxes and plates stay sharp.
SMOOTH = math.radians(65)
LUMA = np.array([0.2126, 0.7152, 0.0722])  # how bright each of red, green and blue looks (Rec. 709)
# The kinds of lamp that the design may list, besides the looks of their housings.
LAMP_KINDS = ("key", "pendant", "grazer", "uplight", "washer", "light_wall", "housing", "enamel")


def read_design(path):
    with open(path, encoding="utf-8") as file:
        return json.load(file)


def bays():
    """Where the cars stand: right and left in turn, the first 18 m from the doors. Each is (x, y, side)."""
    found = []
    for number in range(1, BAY_COUNT + 1):
        side = 1 if number % 2 else -1  # right first
        found.append((side * BAY_FROM_MIDDLE, BAY_FIRST + (number - 1) * BAY_EVERY, side))
    return found


def covered(side, start, end):
    """Whether a light wall of milestone 5 covers part of the side wall from `start` to `end`."""
    half = LIGHT_WALL[0] / 2
    return any(own == side and y - half < end and y + half > start for _, y, own in bays())


def sections():
    """The stretches of a side wall: from the front wall to the first frame, between two frames, and from the
    last frame to the end wall. Each is (from y, to y)."""
    edges = [0.0, *COLUMNS, LENGTH]
    return list(zip(edges, edges[1:]))


# --- colour ---------------------------------------------------------------------------------------------------------


def linear(colour):
    """A colour like "#F2F1EE", as Blender wants it: without the brightening that a screen adds (sRGB)."""

    def channel(text):
        value = int(text, 16) / 255
        return value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4

    return tuple(channel(colour[index : index + 2]) for index in (1, 3, 5))


def kelvin_colour(kelvin, white=3500):
    """The colour of the light of a lamp of `kelvin`, as Blender wants it (linear sRGB): the curve of Kang et al.
    (2002) from colour temperature to chromaticity, divided by the colour of the white point and scaled so that its
    largest part is 1. A lamp of 3500 K is white."""

    def raw(temperature):
        t = float(temperature)
        if t <= 4000:
            x = -0.2661239e9 / t**3 - 0.2343589e6 / t**2 + 0.8776956e3 / t + 0.179910
        else:
            x = -3.0258469e9 / t**3 + 2.1070379e6 / t**2 + 0.2226347e3 / t + 0.240390
        if t <= 2222:
            y = -1.1063814 * x**3 - 1.34811020 * x**2 + 2.18555832 * x - 0.20219683
        elif t <= 4000:
            y = -0.9549476 * x**3 - 1.37418593 * x**2 + 2.09137015 * x - 0.16748867
        else:
            y = 3.0817580 * x**3 - 5.87338670 * x**2 + 3.75112997 * x - 0.37001483
        big_x, big_z = x / y, (1 - x - y) / y
        return (
            3.2406 * big_x - 1.5372 - 0.4986 * big_z,
            -0.9689 * big_x + 1.8758 + 0.0415 * big_z,
            0.0557 * big_x - 0.2040 + 1.0570 * big_z,
        )

    colour = [a / b for a, b in zip(raw(kelvin), raw(white))]
    top = max(colour)
    return tuple(value / top for value in colour)


def luminance(colour):
    return float(sum(LUMA * np.array(colour[:3])))


def shown(colour, design):
    """A colour that glows by itself, as the design gives it (what a visitor sees outside), as it is stored:
    divided by the exposure outside, which the website multiplies it by again."""
    return tuple(value / design["exposure"]["outside"] for value in colour)


# --- pictures -------------------------------------------------------------------------------------------------------


def to_linear(values):
    return np.where(values <= 0.04045, values / 12.92, ((values + 0.055) / 1.055) ** 2.4)


def to_screen(values):
    values = np.clip(values, 0.0, 1.0)
    return np.where(values <= 0.0031308, values * 12.92, 1.055 * np.power(values, 1 / 2.4) - 0.055)


def pixels_of(path):
    """The pixels of a picture file, from the bottom row up, as Blender keeps them. Blender hands over the stored
    values of an 8-bit picture unchanged."""
    if not os.path.exists(path):
        raise RuntimeError(f"{path} is missing. assets/SOURCES.md lists the pictures to download.")
    image = bpy.data.images.load(path, check_existing=False)
    width, height = image.size
    found = np.empty(width * height * 4, dtype=np.float32)
    image.pixels.foreach_get(found)
    bpy.data.images.remove(image)
    return found.reshape(height, width, 4)


def smaller(pixels, size):
    """The picture halved until its longest side is at most `size`, each pixel the mean of four."""
    while max(pixels.shape[:2]) > size:
        pixels = (pixels[0::2, 0::2] + pixels[1::2, 0::2] + pixels[0::2, 1::2] + pixels[1::2, 1::2]) / 4
    return pixels


def keep_picture(name, folder, pixels, colour=True):
    """Saves a picture as PNG into `folder`, for Blender and for the export. `pixels` hold values from 0 to 1 as
    the file stores them, from the bottom row up: red, green and blue, and transparency if there is a fourth."""
    old = bpy.data.images.get(name)
    if old is not None:
        bpy.data.images.remove(old)
    height, width, channels = pixels.shape
    image = bpy.data.images.new(name, width, height, alpha=channels == 4)
    image.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    if channels == 3:
        pixels = np.concatenate([pixels, np.ones((height, width, 1), dtype=np.float32)], axis=2)
    image.pixels.foreach_set(pixels.astype(np.float32).ravel())
    image.filepath_raw = os.path.join(folder, f"{name}.png")
    image.file_format = "PNG"
    image.save()
    return image


def surface_picture(name, folder, surface):
    """The colour picture of a surface: its photo, with the shade of its small dents multiplied in (ambient
    occlusion, the red of the "arm" picture), its colours made weaker by its `saturation`, and its mean made as
    bright as its albedo. The website shows the hall without any light of its own, so the shade of the dents must
    already be in the colour."""
    photo = pixels_of(os.path.join(TEXTURES, surface["texture"], surface["colour"]))
    dents = pixels_of(os.path.join(TEXTURES, surface["texture"], surface["arm"]))
    colour = to_linear(photo[:, :, :3]) * dents[:, :, :1]
    grey = (colour * LUMA).sum(axis=2, keepdims=True)
    colour = grey + (colour - grey) * surface.get("saturation", 1.0)
    colour = smaller(colour, surface.get("picture_px", PICTURE))
    colour = colour * surface["albedo"] / float((colour * LUMA).sum(axis=2).mean())
    return keep_picture(name, folder, to_screen(colour))


def joints_picture(name, folder):
    """One slab of the floor, white, with half of a joint along each of its edges: a dark line about 1 cm wide,
    and a little dirt beside it. The website multiplies the light of the floor by it."""
    centres = np.arange(PICTURE) + 0.5
    edge = np.minimum(centres, PICTURE - centres)  # pixels to the nearest edge
    across, along = edge * SLAB[0] / PICTURE, edge * SLAB[1] / PICTURE  # in metres
    near = np.minimum(along[:, None], across[None, :])
    shade = 1 - 0.6 * np.exp(-((near / 0.006) ** 2)) - 0.06 * np.exp(-((near / 0.04) ** 2))
    return keep_picture(name, folder, np.repeat(shade[:, :, None], 3, axis=2), colour=False)


def boards_picture(name, folder, boards, rng):
    """The boards of the ceiling, which run across the hall: one row of pixels for each step along `count` boards,
    each board a little lighter or darker than the next, with a V-joint between two. Its mean is the colour of the
    design. The rows repeat across into a square, although a strip would show the same: Blender packs the picture of
    light after the shape of each part's picture, and a narrow one leaves the light of every part almost no pixels."""
    count, board, joint = boards["count"], boards["board_m"], boards["joint_m"]
    length = count * board
    rows, fine = PICTURE, 16  # each pixel is the mean of 16 points, so that a joint thinner than a pixel still shows
    points = (np.arange(rows * fine) + 0.5) * length / (rows * fine)
    shades = np.array([1 + rng.uniform(-1.0, 1.0) * boards["spread"] for _ in range(count)])
    value = shades[np.minimum((points // board).astype(int), count - 1)]
    to_joint = np.abs(points - np.round(points / board) * board)
    value = np.where(to_joint < joint / 2, value * boards["joint_shade"], value)
    value = value.reshape(rows, fine).mean(axis=1)
    value = value / value.mean()
    colour = np.array(linear(boards["colour"]))[None, :] * value[:, None]
    return keep_picture(name, folder, np.repeat(to_screen(colour)[:, None, :], rows, axis=1))


def trees_picture(name, folder, rng):
    """The crown of a lime, as the website draws it on crossed cards: white where there are leaves and clear
    elsewhere, with a ragged edge and a few gaps where the sky shows through. Its middle is always leaves."""
    size = 256
    rows, columns = np.mgrid[0:size, 0:size] + 0.5
    leaves = np.zeros((size, size), dtype=bool)
    for _ in range(170):
        # A clump of leaves: more of them near the middle of the crown than at its edge.
        angle, reach = rng.uniform(0.0, 2 * math.pi), math.sqrt(rng.random()) * 0.9
        x, y = 128 + math.cos(angle) * reach * 108, 134 + math.sin(angle) * reach * 114
        radius = rng.uniform(7.0, 17.0) * (1.2 - 0.5 * reach)
        leaves |= (columns - x) ** 2 + (rows - y) ** 2 < radius * radius
    for _ in range(26):
        angle, reach = rng.uniform(0.0, 2 * math.pi), rng.uniform(0.35, 0.85)
        x, y = 128 + math.cos(angle) * reach * 100, 134 + math.sin(angle) * reach * 104
        leaves &= (columns - x) ** 2 + (rows - y) ** 2 >= rng.uniform(2.5, 6.0) ** 2
    leaves |= (columns - 128) ** 2 + (rows - 128) ** 2 < 28**2
    pixels = np.ones((size, size, 4), dtype=np.float32)
    pixels[:, :, 3] = leaves
    return keep_picture(name, folder, pixels)


# --- materials ------------------------------------------------------------------------------------------------------


def fresh(name):
    """A material with nothing but a Principled BSDF, made again on every run."""
    made = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    nodes = made.node_tree.nodes
    nodes.clear()
    output = nodes.new("ShaderNodeOutputMaterial")
    shader = nodes.new("ShaderNodeBsdfPrincipled")
    made.node_tree.links.new(shader.outputs["BSDF"], output.inputs["Surface"])
    # As on the website, a face seen from behind is not drawn.
    made.use_backface_culling = True
    made.surface_render_method = "DITHERED"
    made.cycles.emission_sampling = "AUTO"
    for key in list(made.keys()):
        del made[key]
    return made, shader


def matte(shader):
    """A surface whose light is baked reflects no light as a mirror does, so that all of it goes into the bake: the
    website shows such a surface without shine as well."""
    shader.inputs["Specular IOR Level"].default_value = 0.0


def plain(name, colour, roughness=0.8, baked=False, both_sides=False):
    """A material of one colour. With `both_sides`, the inside of an open shape, such as a lamp's shade, shows
    its colour too, so that the shape needs only one wall."""
    made, shader = fresh(name)
    made.use_backface_culling = not both_sides
    value = (*linear(colour), 1.0)
    shader.inputs["Base Color"].default_value = value
    shader.inputs["Roughness"].default_value = roughness
    if baked:
        matte(shader)
    made.diffuse_color = value  # the colour in Blender's own view
    return made


def input_named(node, identifier):
    return next(socket for socket in node.inputs if socket.identifier == identifier)


def textured(name, picture, tile_m, roughness=0.9, factor=1.0):
    """A material that shows a picture, which covers `tile_m` by `tile_m` metres before it repeats, times `factor`.
    Only surfaces whose light is baked have a photo."""
    made, shader = fresh(name)
    nodes, links = made.node_tree.nodes, made.node_tree.links
    where = nodes.new("ShaderNodeUVMap")
    where.uv_map = "UVMap"
    image = nodes.new("ShaderNodeTexImage")
    image.image = picture
    links.new(where.outputs["UV"], image.inputs["Vector"])
    colour = image.outputs["Color"]
    if factor != 1.0:
        # The export writes this as the colour of the material, which glTF multiplies the picture by.
        times = nodes.new("ShaderNodeMix")
        times.data_type, times.blend_type = "RGBA", "MULTIPLY"
        input_named(times, "Factor_Float").default_value = 1.0
        input_named(times, "B_Color").default_value = (factor, factor, factor, 1.0)
        links.new(colour, input_named(times, "A_Color"))
        colour = next(socket for socket in times.outputs if socket.identifier == "Result_Color")
    links.new(colour, shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = roughness
    matte(shader)
    made["tile_m"] = tile_m
    return made


def with_joints(material, joints):
    """Adds the joints of the slabs as glTF's "occlusion", on the third set of coordinates, "Joints". Blender
    ignores it while it bakes; the website multiplies the light of the slabs by it."""
    group = bpy.data.node_groups.get("glTF Material Output")
    if group is None:
        group = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        group.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
        group.interface.new_socket("Thickness", in_out="INPUT", socket_type="NodeSocketFloat")
    nodes, links = material.node_tree.nodes, material.node_tree.links
    where = nodes.new("ShaderNodeUVMap")
    where.uv_map = "Joints"
    image = nodes.new("ShaderNodeTexImage")
    image.image = joints
    split = nodes.new("ShaderNodeSeparateColor")
    output = nodes.new("ShaderNodeGroup")
    output.node_tree = group
    links.new(where.outputs["UV"], image.inputs["Vector"])
    links.new(image.outputs["Color"], split.inputs["Color"])
    links.new(split.outputs["Red"], output.inputs["Occlusion"])
    return material


def glass(name, look):
    made, shader = fresh(name)
    shader.inputs["Base Color"].default_value = (*linear(look["colour"]), 1.0)
    shader.inputs["Roughness"].default_value = look["roughness"]
    shader.inputs["Alpha"].default_value = look["opacity"]
    made.surface_render_method = "BLENDED"
    return made


def glowing(name, colour, strength):
    """A material that glows by itself, for the glows of the lamps."""
    made, shader = fresh(name)
    shader.inputs["Base Color"].default_value = (0.02, 0.02, 0.02, 1.0)
    shader.inputs["Emission Color"].default_value = (*linear(colour), 1.0)
    shader.inputs["Emission Strength"].default_value = strength
    # Its light is in the Blender lamps already: it must not count a second time while the light is baked.
    made.cycles.emission_sampling = "NONE"
    return made


def unlit_mask(name, picture, colour):
    """A material that shows `colour` where its picture is not clear, unlit: no light of the website falls on it,
    and to every ray of Blender but the camera's it is clear. The export marks it as unlit (KHR_materials_unlit)
    with a cut-out mask: Blender's exporter knows this arrangement of nodes."""
    made = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    nodes, links = made.node_tree.nodes, made.node_tree.links
    nodes.clear()
    output = nodes.new("ShaderNodeOutputMaterial")
    image = nodes.new("ShaderNodeTexImage")
    image.image = picture
    times = nodes.new("ShaderNodeMix")
    times.data_type, times.blend_type = "RGBA", "MULTIPLY"
    input_named(times, "Factor_Float").default_value = 1.0
    input_named(times, "B_Color").default_value = (*colour, 1.0)
    links.new(image.outputs["Color"], input_named(times, "A_Color"))
    glow = nodes.new("ShaderNodeEmission")
    links.new(next(s for s in times.outputs if s.identifier == "Result_Color"), glow.inputs["Color"])
    path = nodes.new("ShaderNodeLightPath")
    camera = nodes.new("ShaderNodeMixShader")
    links.new(path.outputs["Is Camera Ray"], camera.inputs["Fac"])
    links.new(nodes.new("ShaderNodeBsdfTransparent").outputs["BSDF"], camera.inputs[1])
    links.new(glow.outputs["Emission"], camera.inputs[2])
    cut = nodes.new("ShaderNodeMath")
    cut.operation = "GREATER_THAN"
    cut.inputs[1].default_value = 0.5
    links.new(image.outputs["Alpha"], cut.inputs[0])
    mask = nodes.new("ShaderNodeMixShader")
    links.new(cut.outputs["Value"], mask.inputs["Fac"])
    links.new(nodes.new("ShaderNodeBsdfTransparent").outputs["BSDF"], mask.inputs[1])
    links.new(camera.outputs["Shader"], mask.inputs[2])
    links.new(mask.outputs["Shader"], output.inputs["Surface"])
    made.use_backface_culling = False  # a card is seen from both sides
    made.surface_render_method = "DITHERED"
    made.cycles.emission_sampling = "NONE"
    for key in list(made.keys()):
        del made[key]
    return made


# --- shapes ---------------------------------------------------------------------------------------------------------


def turned(uv, turn):
    for _ in range(turn % 4):
        uv = (-uv[1], uv[0])
    return uv


class Part:
    """The faces of one object of the hall. Each face has a material and the coordinates of its picture: in metres
    along the surface, divided by the size of the picture. The light of a part is baked unless `baked` is False:
    thin and dark parts, such as steel, are lit on the website by pictures of the baked hall around them.

    A `smooth` part is shaded round where its faces meet at a small angle (SMOOTH). A part with `occlusion` keeps,
    for each face, how much of the light around reaches it ("_OCCLUSION"): little in the narrow channels of a
    column, all of it on its open faces. A part with `joints` has the coordinates of the joints of its slabs."""

    def __init__(self, name, baked=True, joints=False, smooth=False, occlusion=False, pictured=False):
        self.name, self.baked, self.joints, self.smooth, self.occlusion = name, baked, joints, smooth, occlusion
        self.pictured = pictured
        self.points, self.where = [], {}
        self.faces, self.uvs, self.slots, self.materials = [], [], [], []
        self.seams, self.shades = [], []
        self.count = 0

    def piece(self):
        """A group of its own, for a piece that shares no points with any other."""
        self.count += 1
        return ("piece", self.count)

    def point(self, at, group):
        key = (group, *(round(value, 4) + 0.0 for value in at))
        if key not in self.where:
            self.where[key] = len(self.points)
            self.points.append(key[1:])
        return self.where[key]

    def face(self, corners, normal, material, offset=(0.0, 0.0), turn=0, group=None, uv=None, joints=None, shade=1.0):
        """Adds a face, seen from the side its `normal` points to. Blender, and later the website, draw a face only
        from the side on which its corners run anticlockwise, so they are put in that order here. Faces of the same
        `group` share the points they have in common, and their light is baked as one piece: a column, a beam or
        a joint hides where one group ends.

        Without `uv`, a picture lies flat on the face, seen along the axis that the face is most turned to. `joints`
        is (x, y, across, along): where a slab begins and how big it is."""
        corners = [tuple(corner) for corner in corners]
        a, b, c = (Vector(corner) for corner in corners[:3])
        if (b - a).cross(c - a).dot(Vector(normal)) < 0:
            corners = corners[::-1]
            uv = None if uv is None else list(uv)[::-1]
        indices = [self.point(corner, group) for corner in corners]
        if len(set(indices)) < len(indices):
            return
        if uv is None:
            tile = material.get("tile_m")
            if tile is None:
                uv = [(0.0, 0.0)] * len(corners)  # nothing to show: the same everywhere, which costs no bytes
            else:
                axis = max(range(3), key=lambda index: abs(normal[index]))
                first, second = [index for index in range(3) if index != axis]
                uv = [turned((corner[first] / tile, corner[second] / tile), turn) for corner in corners]
                uv = [(u + offset[0], v + offset[1]) for u, v in uv]
        if material not in self.materials:
            self.materials.append(material)
        self.faces.append(indices)
        self.uvs.append(list(uv))
        self.slots.append(self.materials.index(material))
        self.seams.append(joints)
        self.shades.append(shade)

    def box(self, material, x, y, z, skip=(), group=None, shade=1.0, offset=(0.0, 0.0)):
        """The sides of a box, seen from outside. `skip` leaves out sides that nobody sees, such as "-z" for a box
        on the floor."""
        (x0, x1), (y0, y1), (z0, z1) = x, y, z
        group = self.piece() if group is None else group
        sides = {
            "-x": ([(x0, y0, z0), (x0, y1, z0), (x0, y1, z1), (x0, y0, z1)], (-1, 0, 0)),
            "+x": ([(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)], (1, 0, 0)),
            "-y": ([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], (0, -1, 0)),
            "+y": ([(x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)], (0, 1, 0)),
            "-z": ([(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)], (0, 0, -1)),
            "+z": ([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], (0, 0, 1)),
        }
        for key, (corners, normal) in sides.items():
            if key not in skip:
                self.face(corners, normal, material, offset, group=group, shade=shade)

    def tube(self, material, start, end, radius, sides=8, caps=(True, True), inside=False, uv=None):
        """A tube with flat ends from `start` to `end`, seen from outside, or from inside with `inside`."""
        start, end = Vector(start), Vector(end)
        ring = circle(end - start, sides)
        group = self.piece()
        constant = None if uv is None else [uv] * 4
        for k in range(sides):
            a, b = ring[k], ring[(k + 1) % sides]
            out = (a + b).normalized() * (-1 if inside else 1)
            self.face([start + a * radius, start + b * radius, end + b * radius, end + a * radius], tuple(out), material, group=group, uv=constant)
        axis = (end - start).normalized()
        for cap, at, facing in ((caps[0], start, -axis), (caps[1], end, axis)):
            if cap:
                self.face([at + offset * radius for offset in ring], tuple(facing), material, group=self.piece(), uv=None if uv is None else [uv] * sides)

    def make(self, hall, **properties):
        """Makes the object."""
        return place(hall, self.name, self.mesh(), (0.0, 0.0, 0.0), **properties)

    def mesh(self):
        """Makes its shape, which several objects may share. A part with a picture or with baked light gets the
        coordinates of its pictures in "UVMap"; a part whose light is baked also gets "Light", which bake.py fills,
        and a part with slabs "Joints". The website finds them in this order."""
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.points, [], self.faces)
        layers = []
        if self.baked or self.pictured or any(material.get("tile_m") for material in self.materials):
            layers.append(mesh.uv_layers.new(name="UVMap"))
        if self.baked:
            layers.append(mesh.uv_layers.new(name="Light"))
        for polygon, corners in zip(mesh.polygons, self.uvs):
            for loop, uv in zip(polygon.loop_indices, corners):
                for layer in layers:
                    layer.data[loop].uv = uv
        if self.joints:
            joints = mesh.uv_layers.new(name="Joints")
            for polygon, seam in zip(mesh.polygons, self.seams):
                for loop, vertex in zip(polygon.loop_indices, polygon.vertices):
                    if seam is None:
                        joints.data[loop].uv = (0.5, 0.5)  # the middle of a slab, where the picture is white
                    else:
                        x0, y0, across, along = seam
                        x, y, _ = mesh.vertices[vertex].co
                        joints.data[loop].uv = ((x - x0) / across, (y - y0) / along)
        if self.occlusion:
            values = [shade for polygon, shade in zip(mesh.polygons, self.shades) for _ in polygon.loop_indices]
            mesh.attributes.new("_OCCLUSION", "FLOAT", "CORNER").data.foreach_set("value", values)
        for material in self.materials:
            mesh.materials.append(material)
        mesh.polygons.foreach_set("material_index", self.slots)
        if self.smooth:
            mesh.shade_smooth()
            mesh.set_sharp_from_angle(angle=SMOOTH)
        mesh.update()
        return mesh


def circle(axis, sides):
    """`sides` directions around `axis`, evenly spaced, each of length 1."""
    axis = Vector(axis).normalized()
    first = axis.cross(Vector((0.0, 0.0, 1.0)))
    if first.length < 1e-6:
        first = axis.cross(Vector((1.0, 0.0, 0.0)))
    first.normalize()
    second = axis.cross(first)
    return [first * math.cos(2 * math.pi * k / sides) + second * math.sin(2 * math.pi * k / sides) for k in range(sides)]


class Wall:
    """A flat wall, seen from the side its `normal` points to. A point on it is (along, up), and `depth` goes into
    the wall, away from whoever looks at it."""

    def __init__(self, origin, along, normal):
        self.origin, self.along = Vector(origin), Vector(along)
        self.up, self.normal = Vector((0.0, 0.0, 1.0)), Vector(normal)

    def at(self, along, up, depth=0.0):
        return tuple(self.origin + self.along * along + self.up * up - self.normal * depth)

    def facing(self, direction):
        """A direction on the wall (along, up) as a direction in the hall."""
        return self.along * direction[0] + self.up * direction[1]


def counter_clockwise(points):
    area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(points, points[1:] + points[:1]))
    return list(points) if area > 0 else list(points[::-1])


def opening(at, width, bottom, top):
    """The edge of a rectangular opening in a wall, anticlockwise."""
    left, right = at - width / 2, at + width / 2
    return [(left, bottom), (right, bottom), (right, top), (left, top)]


def inset(points, by):
    """The edge of a convex opening, moved `by` metres inwards. `points` run anticlockwise."""
    count = len(points)
    lines = []
    for index in range(count):
        a, b = Vector(points[index]), Vector(points[(index + 1) % count])
        direction = (b - a).normalized()
        lines.append((a + Vector((-direction.y, direction.x)) * by, direction))
    moved = []
    for index in range(count):
        (p, d), (q, e) = lines[index - 1], lines[index]
        cross = d.x * e.y - d.y * e.x
        if abs(cross) < 1e-9:
            moved.append(tuple(q))
        else:
            t = ((q.x - p.x) * e.y - (q.y - p.y) * e.x) / cross
            moved.append(tuple(p + d * t))
    return moved


def flat_wall(part, material, wall, edge, holes, offset=(0.0, 0.0), group=None):
    """A wall with openings, filled with triangles. Where an opening reaches the edge of the wall, as a gate reaches
    the floor, the filling also gives triangles without area. They are left out: they would show nothing, but
    bake.py would give them a place in the picture of light, on top of the light of other parts."""
    loops = [edge, *holes]
    flat = [point for loop in loops for point in loop]
    shapes = [[Vector((a, b, 0.0)) for a, b in loop] for loop in loops]
    for triangle in geometry.tessellate_polygon(shapes):
        a, b, c = (flat[index] for index in triangle)
        if abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2 < 1e-8:
            continue
        part.face([wall.at(*flat[index]) for index in triangle], tuple(wall.normal), material, offset, group=group)


def rectangle(part, material, wall, left, right, bottom, top, offset=(0.0, 0.0), group=None, depth=0.0):
    corners = [wall.at(left, bottom, depth), wall.at(right, bottom, depth), wall.at(right, top, depth), wall.at(left, top, depth)]
    part.face(corners, tuple(wall.normal), material, offset, group=group)


def reveal(part, wall, edge, start, end, sides, sill, group=None, offset=(0.0, 0.0)):
    """The sides of an opening from `start` to `end` metres into the wall, each seen from inside the opening. The
    side at the bottom, which faces up, is the sill."""
    edge = counter_clockwise(edge)
    for index, a in enumerate(edge):
        b = edge[(index + 1) % len(edge)]
        inward = Vector((-(b[1] - a[1]), b[0] - a[0])).normalized()
        corners = [wall.at(*a, start), wall.at(*b, start), wall.at(*b, end), wall.at(*a, end)]
        part.face(corners, tuple(wall.facing(inward)), sill if inward.y > 0.9 else sides, offset, group=group)


def frame(part, material, wall, edge, depth, bars, width=0.05, thick=0.06, both=False):
    """The steel frame of a window or a door at `depth` metres into the wall: a band 50 mm wide around its edge,
    and bars 40 mm wide that divide the glass, given as pairs of points on the wall. With `both`, it is seen from
    both sides, as the windows of the front are."""
    edge = counter_clockwise(edge)
    inner = inset(edge, width)
    near, far = depth - thick / 2, depth + thick / 2
    toward, away = tuple(wall.normal), tuple(-wall.normal)
    group = part.piece()
    for index in range(len(edge)):
        a, b = edge[index], edge[(index + 1) % len(edge)]
        c, d = inner[(index + 1) % len(edge)], inner[index]
        part.face([wall.at(*a, near), wall.at(*b, near), wall.at(*c, near), wall.at(*d, near)], toward, material, group=group)
        if both:
            part.face([wall.at(*a, far), wall.at(*b, far), wall.at(*c, far), wall.at(*d, far)], away, material, group=group)
        inward = Vector((-(c[1] - d[1]), c[0] - d[0])).normalized()
        corners = [wall.at(*d, near), wall.at(*c, near), wall.at(*c, far), wall.at(*d, far)]
        part.face(corners, tuple(wall.facing(inward)), material, group=group)
    for a, b in bars:
        a, b = Vector(a), Vector(b)
        direction = (b - a).normalized()
        side = Vector((-direction.y, direction.x)) * (width * 0.4)
        corners = [a - side, b - side, b + side, a + side]
        bar = part.piece()
        part.face([wall.at(*corner, near) for corner in corners], toward, material, group=bar)
        if both:
            part.face([wall.at(*corner, far) for corner in corners], away, material, group=bar)
        for one, two, facing in ((a - side, b - side, -side), (a + side, b + side, side)):
            corners = [wall.at(*one, near), wall.at(*two, near), wall.at(*two, far), wall.at(*one, far)]
            part.face(corners, tuple(wall.facing(facing).normalized()), material, group=bar)


def pane(part, material, wall, edge, depth, facing=1, tilt=(0.0, 0.0)):
    """The glass of an opening at `depth` metres into the wall, seen from the side of the wall (1) or from the
    other side (-1). Old glass never stands quite flat: `tilt` turns it by two small angles, so that the windows
    do not all mirror the same thing."""
    middle = [sum(point[k] for point in edge) / len(edge) for k in (0, 1)]
    lean = [math.tan(math.radians(angle)) for angle in tilt]
    corners = [wall.at(a, b, depth + (a - middle[0]) * lean[0] + (b - middle[1]) * lean[1]) for a, b in edge]
    shapes = [[Vector((a, b, 0.0)) for a, b in edge]]
    for triangle in geometry.tessellate_polygon(shapes):
        part.face([corners[index] for index in triangle], tuple(wall.normal * facing), material)


def glazing(edge, across, pane_m, width=0.05):
    """The bars that divide the glass of an opening: `across` upright bars, and level bars every `pane_m`."""
    left = min(a for a, _ in edge) + width
    right = max(a for a, _ in edge) - width
    bottom = min(b for _, b in edge) + width
    top = max(b for _, b in edge) - width
    bars = []
    for step in range(1, across + 1):
        at = left + (right - left) * step / (across + 1)
        bars.append(((at, bottom), (at, top)))
    count = max(1, round((top - bottom) / pane_m))
    for step in range(1, count):
        height = bottom + (top - bottom) * step / count
        bars.append(((left, height), (right, height)))
    return bars


def polygon_area(sides, radius):
    """The area of a regular polygon of `sides` corners on a circle of `radius`: what a round glow really covers."""
    return sides / 2 * radius * radius * math.sin(2 * math.pi / sides)


def disc(material, centre, radius, normal, sides=12):
    """A flat round shape of its own, for the glow of a lamp."""
    part = Part("Light", baked=False)
    centre = Vector(centre)
    ring = circle(normal, sides)
    part.face([centre + offset * radius for offset in ring], tuple(Vector(normal).normalized()), material)
    return part


def plate(material, corners, normal):
    """A flat shape of its own with four corners, for the glow of a lamp."""
    part = Part("Light", baked=False)
    part.face(corners, normal, material)
    return part


def shade(part, material, centre, bottom_radius, top_radius, height, sides=12):
    """An enamel shade, open at the bottom and closed on top. Its material shows both sides, so one wall gives
    its outside and its inside."""
    x, y, z = centre
    slope = (bottom_radius - top_radius) / height
    outer, lid = part.piece(), part.piece()
    outside = material
    for k in range(sides):
        a0, a1 = 2 * math.pi * k / sides, 2 * math.pi * (k + 1) / sides
        low = [(x + bottom_radius * math.cos(a), y + bottom_radius * math.sin(a), z) for a in (a0, a1)]
        high = [(x + top_radius * math.cos(a), y + top_radius * math.sin(a), z + height) for a in (a1, a0)]
        middle = (a0 + a1) / 2
        out = Vector((math.cos(middle), math.sin(middle), slope)).normalized()
        part.face([*low, *high], tuple(out), outside, group=outer)
    ring = [2 * math.pi * k / sides for k in range(sides)]
    part.face([(x + top_radius * math.cos(a), y + top_radius * math.sin(a), z + height) for a in ring], (0, 0, 1), outside, group=lid)


def annulus(part, material, centre, normal, inner, outer, sides=8):
    """A flat ring between two radii, facing `normal`."""
    centre, ring = Vector(centre), circle(normal, sides)
    group = part.piece()
    for k in range(sides):
        a, b = ring[k], ring[(k + 1) % sides]
        part.face([centre + a * inner, centre + b * inner, centre + b * outer, centre + a * outer], tuple(normal), material, group=group)


def extrude(part, material, outline, start, end, across, up, skip=(), shades=None, group=None):
    """A straight piece of steel: the outline of its section, given in metres along `across` and `up`, carried from
    `start` to `end`. The outline runs anticlockwise when `across` points right and `up` points up; each of its
    edges becomes a long face, which `shades` may give its own share of the light around."""
    start, end, across, up = Vector(start), Vector(end), Vector(across), Vector(up)
    group = part.piece() if group is None else group
    count = len(outline)
    for index in range(count):
        if index in skip:
            continue
        (p0, q0), (p1, q1) = outline[index], outline[(index + 1) % count]
        a, b = across * p0 + up * q0, across * p1 + up * q1
        normal = (across * (q1 - q0) - up * (p1 - p0)).normalized()
        shade_of = 1.0 if shades is None else shades[index]
        part.face([start + a, start + b, end + b, end + a], tuple(normal), material, group=group, shade=shade_of)


def h_outline(depth, width, web, flange, fillet, segments=3):
    """The section of a rolled H column, anticlockwise, as (across its depth, along its flanges): two flanges joined
    by a web, with round fillets where they meet. Each edge has a name: the "front" face of the flange toward the
    hall, the "back" face of the other flange, the flange "tips", their "inner" faces, the "fillets" and the "web".
    """
    a, c, f, w, r = depth / 2, width / 2, depth / 2 - flange, web / 2, fillet
    points, names = [], []

    def add(point, name):
        points.append(point)
        names.append(name)

    def bend(centre, start_deg, end_deg):
        for k in range(segments):
            angle = math.radians(start_deg + (end_deg - start_deg) * k / segments)
            add((centre[0] + r * math.cos(angle), centre[1] + r * math.sin(angle)), "fillet")

    add((-a, -c), "tip")
    add((-f, -c), "inner")
    bend((-f + r, -w - r), 180, 90)
    add((-f + r, -w), "web")
    bend((f - r, -w - r), 90, 0)
    add((f, -w - r), "inner")
    add((f, -c), "tip")
    add((a, -c), "back")
    add((a, c), "tip")
    add((f, c), "inner")
    bend((f - r, w + r), 0, -90)
    add((f - r, w), "web")
    bend((-f + r, w + r), -90, -180)
    add((-f, w + r), "inner")
    add((-f, c), "tip")
    add((-a, c), "front")
    return points, names


def t_outline(leg, thick, gap):
    """The section of two equal angles back to back, a gusset's width apart: a T, anticlockwise, with the
    outstanding legs along `across` at the bottom and the legs that hold the gussets up. Its edges are the
    outstanding legs' underside, edge, top; the stem's side, end, side; and the other leg's top and edge."""
    half, stem = leg + gap / 2, thick + gap / 2
    return [(-half, 0.0), (half, 0.0), (half, thick), (stem, thick), (stem, leg), (-stem, leg), (-stem, thick), (-half, thick)]


T_SHADES = (1.0, 1.0, 0.7, 0.8, 1.0, 0.8, 0.7, 1.0)


def angle_centroid(leg, thick):
    """How far the middle of an equal angle lies from the back of its legs."""
    return (leg * leg + leg * thick - thick * thick) / (2 * (2 * leg - thick))


def i_outline(depth, width, web, flange):
    """The section of a rolled I beam without its fillets, anticlockwise: (across, up), its web upright."""
    c, w = width / 2, web / 2
    h, f = depth, flange
    return [(-c, 0.0), (c, 0.0), (c, f), (w, f), (w, h - f), (c, h - f), (c, h), (-c, h), (-c, h - f), (-w, h - f), (-w, f), (-c, f)]


def rivet(part, material, centre, normal, radius=0.016, height=0.012, sides=5):
    """The round head of a rivet on a plate: a low pyramid of five faces, which the shading makes round."""
    centre, normal = Vector(centre), Vector(normal).normalized()
    ring = [centre + offset * radius for offset in circle(normal, sides)]
    top = centre + normal * height
    group = part.piece()
    for k in range(sides):
        a, b = ring[k], ring[(k + 1) % sides]
        out = ((a + b) / 2 - centre).normalized() + normal * 0.5
        part.face([a, b, top], tuple(out), material, group=group)


def nut(part, material, x, y, bottom, top, radius=0.023):
    """A hexagonal nut on an anchor bolt, standing on a plate."""
    corners = [(x + radius * math.cos(math.pi * k / 3), y + radius * math.sin(math.pi * k / 3)) for k in range(6)]
    for k in range(6):
        (ax, ay), (bx, by) = corners[k], corners[(k + 1) % 6]
        out = (math.cos(math.pi * (k + 0.5) / 3), math.sin(math.pi * (k + 0.5) / 3), 0.0)
        part.face([(ax, ay, bottom), (bx, by, bottom), (bx, by, top), (ax, ay, top)], out, material, group=part.piece())
    part.face([(cx, cy, top) for cx, cy in corners], (0, 0, 1), material, group=part.piece())


# --- the hall -------------------------------------------------------------------------------------------------------


def remove_old_hall():
    old = bpy.data.collections.get(COLLECTION)
    if old is None:
        return
    for thing in list(old.objects):
        data = thing.data
        bpy.data.objects.remove(thing, do_unlink=True)
        if data is not None and data.users == 0:
            (bpy.data.lights if isinstance(data, bpy.types.Light) else bpy.data.meshes).remove(data)
    bpy.data.collections.remove(old)


def place(hall, name, data, at, turn=(0.0, 0.0, 0.0), **properties):
    thing = bpy.data.objects.new(name, data)
    if thing.name != name:
        taken = thing.name
        bpy.data.objects.remove(thing)
        raise RuntimeError(
            f'There is already an object called "{name}" outside the collection "{COLLECTION}", so '
            f'Blender offered the name "{taken}". The website finds the parts of the hall by their '
            "names: rename or delete the other object."
        )
    thing.location = at
    thing.rotation_euler = turn
    for key, value in properties.items():
        thing[key] = value  # export.py writes these into the file, where the website reads them
    hall.objects.link(thing)
    return thing


def anchor(hall, name, at, turn=(0.0, 0.0, 0.0), **properties):
    point = place(hall, name, None, at, turn, **properties)
    point.empty_display_type = "ARROWS"
    point.empty_display_size = 0.5
    return point


def to_gltf(point):
    """A point or a direction of Blender in the coordinates of the website's file, where Y points up."""
    x, y, z = point
    return [x + 0.0, z + 0.0, -y + 0.0]


def box_in_gltf(low, high):
    """A box of Blender, from its lowest to its highest corner, as the website's file has it: its lowest and
    highest corner there."""
    a, b = to_gltf(low), to_gltf(high)
    return [min(p, q) for p, q in zip(a, b)], [max(p, q) for p, q in zip(a, b)]


def lamp(hall, name, kind, at, kelvin, watts, aim=(0.0, 0.0, -1.0), radius=0.05, cone_deg=None, blend=0.3, area=None):
    """A real Blender lamp, which lights the hall while its light is baked. The export leaves it out. Its colour
    comes from `kelvin`, and its strength is set so that its light is `watts` of white light, whatever its colour.
    A spot of radius `radius` is a ball as big as the glow of its lens; `area` is (width, height) of a flat lamp, or
    (diameter,) of a round one."""
    colour = kelvin_colour(kelvin)
    light = bpy.data.lights.new(name, kind)
    light.color = colour
    light.energy = watts / luminance(colour)
    if kind in ("POINT", "SPOT"):
        light.shadow_soft_size = radius
    if kind == "SPOT":
        light.spot_size = math.radians(cone_deg)
        light.spot_blend = blend  # how soft the edge of its light is
    if kind == "AREA":
        if len(area) == 1:
            light.shape, light.size = "DISK", area[0]
        else:
            light.shape = "RECTANGLE"
            light.size, light.size_y = area
    thing = place(hall, name, light, tuple(at))
    # A lamp shines along its own -Z.
    thing.rotation_euler = (-Vector(aim)).to_track_quat("Z", "Y").to_euler()
    return thing


def beam(spec):
    """What a spot of the design writes about its beam onto its glow."""
    return {"cone_deg": spec["cone_deg"], "blend": spec["blend"]}


class Lamps:
    """The glowing shapes of the lamps, numbered from the doors when they are made. Each carries what the website
    needs to know of its lamp: its watts and colour, how bright it glows, its kind, its beam, its shape and size,
    and the direction it faces (`axis`, in the website's coordinates)."""

    def __init__(self):
        self.glows = []

    def lens(self, material, centre, aim, radius, kelvin, watts, kind, sides=12, **more):
        """The glow of a spot's lens: as bright as the spot's light per steradian, spread over the lens."""
        aim = Vector(aim).normalized()
        glow = disc(material, Vector(centre) + aim * 0.002, radius, aim, sides)
        size = 2 * radius
        self.add(glow, watts / (4 * math.pi * polygon_area(sides, radius)), kelvin, watts, kind, "lens", size, aim, **more)

    def diffuser(self, part, kelvin, watts, kind, area, size, axis, **more):
        """The glow of a diffuser, such as opal glass: its watts spread evenly over its area and its half of space."""
        self.add(part, watts / (math.pi * area), kelvin, watts, kind, "diffuser", size, Vector(axis), **more)

    def add(self, part, brightness, kelvin, watts, kind, shape, size, axis, **more):
        colour = kelvin_colour(kelvin)
        extras = {
            "watts": watts,
            "colour": [value / luminance(colour) for value in colour],
            "kind": kind,
            "shape": shape,
            "size_m": size,
            "axis": to_gltf(axis.normalized()),
            **more,
        }
        self.glows.append((part, brightness, extras))

    def make(self, hall):
        def middle(glow):
            points = glow[0].points
            return tuple(round(sum(p[axis] for p in points) / len(points), 3) for axis in (1, 0, 2))

        for number, (part, brightness, extras) in enumerate(sorted(self.glows, key=middle), start=1):
            part.name = f"Light_{number:02d}"
            thing = part.make(hall, brightness=brightness, **extras)
            # Only a camera sees it. Its light is in the Blender lamp beside it.
            for ray in ("diffuse", "glossy", "transmission", "volume_scatter", "shadow"):
                setattr(thing, f"visible_{ray}", False)


# --- the walls ------------------------------------------------------------------------------------------------------


def side_windows(design, side):
    """The windows of one side wall, as edges on the wall (along it, up): two in every stretch of 10 m between two
    frames and one in the last, but none where a light wall will stand."""
    windows = design["windows"]
    found = []
    for start, end in sections()[1:]:
        if covered(side, start, end):
            continue
        length = end - start
        count = 2 if length > 8 else 1
        for step in range(count):
            at = start + length * (step + 0.5) / count
            found.append(opening(at, windows["width_m"], windows["bottom_m"], windows["spring_m"]))
    return found


def front_openings(front):
    """The openings of the front wall, as edges on the wall (x, up): the gate first, then its windows."""
    gate = front["gate"]
    found = [opening(0.0, gate["width_m"], 0.0, gate["height_m"])]
    for window in front["windows"]:
        for at in window["at_m"]:
            found.append(opening(at, window["width_m"], window["bottom_m"], window["spring_m"]))
    return found


def stretch(part, materials, wall, start, end, top, low, holes, offset, group):
    """A stretch of wall from `start` to `end` along it: painted up to `low` (the dado) and limed brick above it,
    with openings. An opening that reaches the floor, a gate, cuts through the paint as well."""
    spans = [(start, end)]
    for hole in holes:
        below = [a for a, b in hole if b < low]
        if below:
            left, right = min(below), max(below)
            spans = [piece for s, e in spans for piece in ((s, min(e, left)), (max(s, right), e)) if piece[1] - piece[0] > 1e-6]
    for s, e in spans:
        rectangle(part, materials["dado"], wall, s, e, 0.0, low, group=group)
    upper = [[(a, max(b, low)) for a, b in hole] for hole in holes]
    flat_wall(part, materials["brick"], wall, [(start, low), (end, low), (end, top), (start, top)], upper, offset, group)


def pier(part, materials, wall, start, end, out, top, low, offset, group):
    """A pier of brick that stands `out` metres out of a wall from `start` to `end` along it, painted at its foot
    as the wall is."""
    for bottom, height, material in ((0.0, low, materials["dado"]), (low, top, materials["brick"])):
        rectangle(part, material, wall, start, end, bottom, height, offset, group, depth=-out)
        for at, facing in ((start, -1), (end, 1)):
            corners = [wall.at(at, bottom, -out), wall.at(at, bottom, 0.0), wall.at(at, height, 0.0), wall.at(at, height, -out)]
            part.face(corners, tuple(wall.along * facing), material, offset, group=group)


def build_walls(design, materials, steel, panes, rng):
    """The walls inside: both side walls with a pier behind every column and tall windows between them, the end
    wall with its bricked-up goods gate, and the inside of the front. Up to the dado line they are painted, above it
    limed brick, up to the boards of the ceiling."""
    top = design["boards_m"]
    shell = Part("Hall_Shell")
    brick, stone = materials["brick"], materials["stone"]
    walls, windows = design["walls"], design["windows"]
    low = walls["dado"]["height_m"]
    half_pier, out = walls["piers"]["width_m"] / 2, walls["piers"]["out_m"]
    tilt = design["glass"]["tilt_deg"]

    def leaning():
        return (rng.uniform(-tilt, tilt), rng.uniform(-tilt, tilt))

    for side in (1, -1):
        wall = Wall((side * HALF, 0.0, 0.0), (0.0, 1.0, 0.0), (-side, 0.0, 0.0))
        holes = side_windows(design, side)
        edges = [0.0, *[edge for y in COLUMNS for edge in (y - half_pier, y + half_pier)], LENGTH]
        # Each stretch between two piers shows the bricks from another place of the photo, and every course of
        # brick runs level through all of them. The pier hides where one stretch ends and the next begins.
        for number in range(len(edges) // 2):
            start, end = edges[2 * number], edges[2 * number + 1]
            inside = [hole for hole in holes if start < hole[0][0] < end]
            group, offset = ("wall", side, number), (rng.random(), 0.0)
            stretch(shell, materials, wall, start, end, top, low, inside, offset, group)
            for hole in inside:
                reveal(shell, wall, hole, 0.0, WINDOW_IN, brick, stone, group, offset)
        for number, y in enumerate(COLUMNS):
            pier(shell, materials, wall, y - half_pier, y + half_pier, out, top, low, (rng.random(), 0.0), ("pier", side, number))
        for hole in holes:
            frame(steel, materials["steel"], wall, hole, WINDOW_IN, glazing(hole, windows["bars_across"], windows["pane_m"]))
            pane(panes, materials["glass"], wall, hole, WINDOW_IN + 0.01, tilt=leaning())

    # The end wall, with two piers, and the goods gate of the old workshop: bricked up, 115 mm behind the face of
    # the wall, under a riveted steel lintel that bears 0.4 m into the wall on each side.
    end = Wall((0.0, LENGTH, 0.0), (1.0, 0.0, 0.0), (0.0, -1.0, 0.0))
    gate = design["end_gate"]
    half_gate, gate_top, back = gate["width_m"] / 2, gate["height_m"], gate["back_m"]
    span, deep = gate["lintel_m"]
    pocket = span / 2
    hole = [(-half_gate, 0.0), (half_gate, 0.0), (half_gate, gate_top), (pocket, gate_top), (pocket, gate_top + deep), (-pocket, gate_top + deep), (-pocket, gate_top), (-half_gate, gate_top)]
    end_piers = walls["piers"]["end_at_m"]
    edges = [-HALF, *[edge for x in end_piers for edge in (x - half_pier, x + half_pier)], HALF]
    for number in range(len(edges) // 2):
        start, stop = edges[2 * number], edges[2 * number + 1]
        inside = [hole] if start < 0.0 < stop else []
        stretch(shell, materials, end, start, stop, top, low, inside, (rng.random(), 0.0), ("end", number))
    for number, x in enumerate(end_piers):
        pier(shell, materials, end, x - half_pier, x + half_pier, out, top, low, (rng.random(), 0.0), ("end pier", number))
    bricked = Wall((0.0, LENGTH + back, 0.0), (1.0, 0.0, 0.0), (0.0, -1.0, 0.0))
    offset = (rng.random(), 0.0)
    stretch(shell, materials, bricked, -half_gate, half_gate, gate_top, low, [], offset, ("gate",))
    for x, facing in ((-half_gate, 1), (half_gate, -1)):
        for bottom, height, material in ((0.0, low, materials["dado"]), (low, gate_top, brick)):
            corners = [end.at(x, bottom), end.at(x, bottom, back), end.at(x, height, back), end.at(x, height)]
            shell.face(corners, (facing, 0, 0), material, offset, group=("gate",))
    lintel(steel, materials["steel"], design)

    # The inside of the front, with the gate and the windows of the front. The inner half of each opening, up to
    # the frames in the middle of the wall, belongs to the hall: the outer half to the front outside.
    front = design["front"]
    inside = Wall((0.0, 0.0, 0.0), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0))
    holes = front_openings(front)
    offset = (rng.random(), 0.0)
    stretch(shell, materials, inside, -HALF, HALF, top, low, holes, offset, ("front inside",))
    middle = front["depth_m"] / 2
    for hole in holes[1:]:
        reveal(shell, inside, hole, 0.0, middle, brick, stone, ("front inside",), offset)
    half, tall = front["gate"]["width_m"] / 2, front["gate"]["height_m"]
    for x, facing in ((-half, 1), (half, -1)):
        for bottom, height, material in ((0.0, low, materials["dado"]), (low, tall, brick)):
            corners = [inside.at(x, bottom), inside.at(x, bottom, middle), inside.at(x, height, middle), inside.at(x, height)]
            shell.face(corners, (facing, 0, 0), material, offset, group=("front inside",))
    return shell


def lintel(steel, material, design):
    """The riveted I-beam over the bricked-up gate of the end wall: the edges of its flanges 10 mm out of the
    brick, and its web set back between them, with two rows of rivets."""
    gate = design["end_gate"]
    half_gate, bottom, back = gate["width_m"] / 2, gate["height_m"], gate["back_m"]
    span, deep = gate["lintel_m"]
    reach, top = span / 2, bottom + deep
    front, web = LENGTH - 0.01, LENGTH + 0.06
    flange = 0.02
    group = steel.piece()
    for z0, z1 in ((bottom, bottom + flange), (top - flange, top)):
        steel.face([(-reach, front, z0), (reach, front, z0), (reach, front, z1), (-reach, front, z1)], (0, -1, 0), material, group=group, shade=1.0)
    steel.face([(-reach, web, bottom + flange), (reach, web, bottom + flange), (reach, web, top - flange), (-reach, web, top - flange)], (0, -1, 0), material, group=group, shade=0.6)
    steel.face([(-reach, front, top - flange), (reach, front, top - flange), (reach, web, top - flange), (-reach, web, top - flange)], (0, 0, -1), material, group=group, shade=0.6)
    steel.face([(-half_gate, front, bottom), (half_gate, front, bottom), (half_gate, LENGTH + back, bottom), (-half_gate, LENGTH + back, bottom)], (0, 0, -1), material, group=steel.piece())
    for x, facing in ((-reach, 1), (reach, -1)):
        steel.face([(x, front, bottom + flange), (x, web, bottom + flange), (x, web, top - flange), (x, front, top - flange)], (facing, 0, 0), material, group=steel.piece(), shade=0.6)
    count = gate["rivets"]
    for z in (bottom + deep * 0.3, bottom + deep * 0.7):
        for k in range(count):
            x = -reach + 0.3 + (span - 0.6) * k / (count - 1)
            rivet(steel, material, (x, web, z), (0, -1, 0))


# --- the steel ------------------------------------------------------------------------------------------------------


def build_frames(hall, design, materials):
    """The seven steel frames that carry the roof, all alike: two rolled H columns on bolted foot plates, stiff
    knees, and a riveted truss of double angles between them. They share one shape, which the file stores once:
    build-car.mjs makes them one part "Hall_Frames" that the graphics card draws seven times."""
    frame = Part("Hall_Frames", baked=False, smooth=True, occlusion=True)
    portal(frame, materials["steel"], 0.0, design)
    shape = frame.mesh()
    for number, y in enumerate(COLUMNS, start=1):
        place(hall, f"Hall_Frames_{number:02d}", shape, (0.0, y, 0.0))


def portal(part, steel, y, design):
    """One frame, in the plane across the hall at `y`."""
    spec, occlusion = design["frame"], design["steel"]["occlusion"]
    column, foot, cap, knee, truss = spec["column"], spec["foot"], spec["cap"], spec["knee"], spec["truss"]
    axis, top = column["axis_m"], column["top_m"]
    depth, width, web, flange, fillet = column["section_m"]
    outline, names = h_outline(depth, width, web, flange, fillet)
    light = {"front": 1.0, "tip": 1.0, "inner": occlusion["inner"], "fillet": (occlusion["inner"] + occlusion["web"]) / 2, "web": occlusion["web"]}
    shades = [light.get(name, 1.0) for name in names]
    back = [index for index, name in enumerate(names) if name == "back"]
    bottom = truss["bottom_m"]

    for side in (1, -1):
        # The column, its flanges along the wall and its web across, from its foot plate to its cap plate. The
        # face of the flange against the pier is never seen.
        base = Vector((side * axis, y, 0.0))
        extrude(part, steel, outline, base + Vector((0, 0, foot["thick_m"])), base + Vector((0, 0, top)), (side, 0, 0), (0, 1, 0), back, shades)
        x0, x1 = sorted((side * foot["from_m"], side * foot["to_m"]))
        part.box(steel, (x0, x1), (y - foot["along_m"] / 2, y + foot["along_m"] / 2), (0.0, foot["thick_m"]), skip=("-z",))
        along, near, far = foot["bolts_m"]
        for dy in (-along, along):
            for x in (near, far):
                nut(part, steel, side * x, y + dy, foot["thick_m"], foot["thick_m"] + 0.022)
        x0, x1 = sorted((side * cap["from_m"], side * cap["to_m"]))
        part.box(steel, (x0, x1), (y - cap["along_m"] / 2, y + cap["along_m"] / 2), (top, top + cap["thick_m"]), skip=("+z",))

        # The knee: a plate between the column and the truss, its free edge stiffened, riveted on the face toward
        # the doors, which the cameras see.
        face = side * (axis - depth / 2)
        low = Vector((face, y, knee["from_m"]))
        high = Vector((face, y, bottom))
        far_end = Vector((face - side * knee["reach_m"], y, bottom))
        half = truss["gusset_m"] / 2
        for facing in (1, -1):
            shift = Vector((0.0, facing * half, 0.0))
            part.face([low + shift, high + shift, far_end + shift], (0, facing, 0), steel, group=part.piece())
        edge = (far_end - low).normalized()
        outward = (low + far_end) / 2 - high
        outward = (outward - edge * outward.dot(edge)).normalized()
        extrude(part, steel, [(-0.045, 0.0), (0.045, 0.0), (0.045, 0.009), (-0.045, 0.009)], low, far_end, (0, 1, 0), outward)
        rise, reach = bottom - knee["from_m"], knee["reach_m"]
        for z in (knee["from_m"] + rise * share for share in (0.23, 0.45, 0.68, 0.9)):
            rivet(part, steel, (face - side * 0.06, y - half, z), (0, -1, 0))
        for share in (0.2, 0.4, 0.6, 0.8):
            rivet(part, steel, (face - side * reach * share, y - half, bottom - 0.06), (0, -1, 0))

    # The truss: Pratt, flat, its diagonals falling toward the middle, a gusset at every node.
    panels, gap, reach = truss["panels"], truss["gusset_m"], truss["reach_m"]
    nodes = [-axis + 2 * axis * k / panels for k in range(panels + 1)]
    lower_leg, lower_thick = truss["bottom_chord_m"]
    upper_leg, upper_thick = truss["top_chord_m"]
    roof = truss["top_m"]
    extrude(part, steel, t_outline(lower_leg, lower_thick, gap), (-reach, y, bottom), (reach, y, bottom), (0, 1, 0), (0, 0, 1), (2, 4, 6), T_SHADES)
    extrude(part, steel, t_outline(upper_leg, upper_thick, gap), (-reach, y, roof), (reach, y, roof), (0, 1, 0), (0, 0, -1), (0,), T_SHADES)
    low, high = bottom + lower_leg, roof - upper_leg
    leg, thick = truss["verticals_m"]
    for x in nodes:
        toward = 1.0 if x <= 0 else -1.0
        start = Vector((x - toward * angle_centroid(leg, thick), y, low))
        extrude(part, steel, t_outline(leg, thick, gap), start, start + Vector((0, 0, high - low)), (0, 1, 0), (toward, 0, 0), shades=T_SHADES)
    leg, thick = truss["diagonals_m"]
    upper = roof - angle_centroid(upper_leg, upper_thick)
    lower = bottom + angle_centroid(lower_leg, lower_thick)
    for k in range(panels):
        left_half = k < panels // 2
        start = Vector((nodes[k] if left_half else nodes[k + 1], y, upper))
        end = Vector((nodes[k + 1] if left_half else nodes[k], y, lower))
        along = end - start
        a, b = (high - upper) / (lower - upper), (low - upper) / (lower - upper)
        direction = along.normalized()
        up = Vector((direction.z, 0.0, -direction.x))
        shift = -up * angle_centroid(leg, thick)
        extrude(part, steel, t_outline(leg, thick, gap), start + along * a + shift, start + along * b + shift, (0, 1, 0), up, shades=T_SHADES)
    for k, x in enumerate(nodes):
        outer, inner = 0.30, 0.16
        left = -0.10 if k == 0 else -outer
        right = 0.10 if k == panels else outer
        narrow = (max(left, -inner), min(right, inner))
        for edge, far_side in ((bottom + lower_thick, bottom + lower_thick + 0.45), (roof - upper_thick, roof - upper_thick - 0.45)):
            corners = [(x + left, edge), (x + right, edge), (x + narrow[1], far_side), (x + narrow[0], far_side)]
            for facing in (1, -1):
                part.face([(a, y + facing * gap / 2, b) for a, b in corners], (0, facing, 0), steel, group=part.piece())
        for dx in (-0.18, 0.18):
            if abs(x + dx) < axis:
                rivet(part, steel, (x + dx, y - (lower_thick + gap / 2), bottom + lower_thick + 0.045), (0, -1, 0))
                rivet(part, steel, (x + dx, y - (upper_thick + gap / 2), roof - upper_thick - 0.05), (0, -1, 0))

    # The boxes of the roof uplights, back to back on the bottom chord.
    at = design["lamps"]["uplight"]["at_m"]
    stem = lower_thick + gap / 2
    for x in (-at, at):
        for ahead in (1, -1):
            y0, y1 = sorted((y + ahead * stem, y + ahead * 0.136))
            part.box(steel, (x - 0.09, x + 0.09), (y0, y1), (bottom + lower_thick, bottom + lower_thick + 0.14), skip=("+z", "-y" if ahead > 0 else "+y"))


def build_roof_steel(design, materials, steel):
    """The purlins on the trusses, which carry the boards, and the crossed rods that brace the roof in its first and
    last field."""
    material = materials["steel"]
    roof = design["frame"]["truss"]["top_m"]
    axis, panels = design["frame"]["column"]["axis_m"], design["frame"]["truss"]["panels"]
    depth, width, web, flange = design["roof"]["purlin_m"]
    shades = (1.0, 1.0, 0.6, 0.3, 0.6, 1.0, 1.0, 1.0, 0.6, 0.3, 0.6, 1.0)
    for k in range(panels + 1):
        x = -axis + 2 * axis * k / panels
        extrude(steel, material, i_outline(depth, width, web, flange), (x, 0.0, roof), (x, LENGTH, roof), (1, 0, 0), (0, 0, 1), (6,), shades)
    bracing = design["roof"]["bracing"]
    radius = bracing["radius_m"]
    for y0, y1 in bracing["fields_m"]:
        for x0, x1 in ((-axis, 0.0), (0.0, axis)):
            steel.tube(material, (x0, y0, roof - 0.02), (x1, y1, roof - 0.02), radius, 8, caps=(False, False))
            steel.tube(material, (x1, y0, roof - 0.05), (x0, y1, roof - 0.05), radius, 8, caps=(False, False))


def build_ceiling(design, materials, rng):
    """The ceiling: limewashed boards on the purlins, one face for each field between two frames. Each field starts
    at another board of the picture, so that no line of joints runs on from one field into the next."""
    part = Part("Hall_Ceiling")
    look, z, count = materials["boards"], design["boards_m"], design["boards"]["count"]
    edges = [0.0, *COLUMNS, LENGTH]
    for number, (y0, y1) in enumerate(zip(edges, edges[1:])):
        start = rng.randrange(count) / count
        part.face([(-HALF, y0, z), (HALF, y0, z), (HALF, y1, z), (-HALF, y1, z)], (0, 0, -1), look, (0.0, start), group=("boards", number))
    return part


def build_floor(design, materials, rng):
    """The concrete floor of the room and of the gateway, in slabs. Each slab shows the photo of concrete from
    another place and turned another way, so that no pattern repeats. The joints hide where a slab ends."""
    floor = Part("Floor", joints=True)
    look = materials["floor"]
    front = design["front"]
    seam = (0.0, COLUMNS[0], *SLAB)
    xs = [-HALF + SLAB[0] * k for k in range(round(WIDTH / SLAB[0]) + 1)]
    ys = [0.0, *[COLUMNS[0] + SLAB[1] * k for k in range(round((LENGTH - COLUMNS[0]) / SLAB[1]) + 1)]]
    for row, (y0, y1) in enumerate(zip(ys, ys[1:])):
        for x0, x1 in zip(xs, xs[1:]):
            corners = [(x0, y0, 0.0), (x1, y0, 0.0), (x1, y1, 0.0), (x0, y1, 0.0)]
            floor.face(corners, (0, 0, 1), look, (rng.random(), rng.random()), rng.randrange(4), group=row // 3, joints=seam)
    half, depth = front["gate"]["width_m"] / 2, front["depth_m"]
    corners = [(-half, -depth, 0.0), (half, -depth, 0.0), (half, 0.0, 0.0), (-half, 0.0, 0.0)]
    floor.face(corners, (0, 0, 1), look, (rng.random(), rng.random()), group=0, joints=seam)
    return floor


# --- outside --------------------------------------------------------------------------------------------------------


def build_ground(design, materials):
    """The ground around the hall, cut along every edge it has into pieces: the forecourt of concrete slabs, the
    pavement, the curb, the road 0.12 m lower, the far pavement where the camera stands outside, the yards beside the
    hall, and asphalt beyond. Near the front, where the camera sees it, its light is baked finely ("Ground"); the
    rest is "Ground_Far". Nothing lies under a wall."""
    street, front, around = design["street"], design["front"], design["surroundings"]
    court_side, court_end = street["forecourt_m"]
    pavement, (curb_width, curb_height) = street["pavement_m"], street["curb_m"]
    curb = pavement - curb_width
    road, far_pavement = street["road_m"], street["far_pavement_m"]
    near_side, near_behind = street["near_m"]
    side, before, behind = GROUND
    face, front_half, gate = -front["depth_m"], front["width_m"] / 2, front["gate"]["width_m"] / 2
    outer = HALF + SIDE_WALL
    fire, yard = around["fire_wall"], around["yard_wall"]
    xs = sorted({-side, -near_side, fire["x_m"][0], fire["x_m"][1], -court_side, -front_half, -outer, -gate, gate, outer, front_half, court_side, yard["x_m"][1], near_side, side})
    ys = sorted({-before, far_pavement, road, curb, pavement, court_end, fire["y_m"][0], face, 0.0, near_behind, fire["y_m"][1], LENGTH + SIDE_WALL, behind})

    def inside(box, x, y):
        (x0, x1), (y0, y1) = box
        return x0 < x < x1 and y0 < y < y1

    walls = [
        ((-outer, outer), (0.0, LENGTH + SIDE_WALL)),  # the hall
        ((-front_half, front_half), (face, 0.0)),  # the front, and the gateway, which is floor
        (tuple(fire["x_m"]), tuple(fire["y_m"])),
        (tuple(yard["x_m"]), tuple(yard["y_m"])),
    ]
    near, far = Part("Ground", joints=True), Part("Ground_Far")
    concrete, asphalt = materials["forecourt"], materials["ground"]
    slabs = (0.0, face, *SLAB)
    flags = (0.0, pavement, street["flag_m"], street["flag_m"])
    for x0, x1 in zip(xs, xs[1:]):
        for y0, y1 in zip(ys, ys[1:]):
            x, y = (x0 + x1) / 2, (y0 + y1) / 2
            if any(inside(wall, x, y) for wall in walls):
                continue
            low = road < y < curb
            z = -curb_height if low else 0.0
            hidden = (x > yard["x_m"][1] and yard["y_m"][0] < y < yard["y_m"][1]) or (x < fire["x_m"][0] and fire["y_m"][0] < y < fire["y_m"][1])
            corners = [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)]
            if abs(x) < near_side and far_pavement < y < near_behind and not hidden:
                if low:
                    near.face(corners, (0, 0, 1), asphalt, group="road")
                elif abs(x) < court_side and court_end < y < face:
                    near.face(corners, (0, 0, 1), concrete, group="court", joints=slabs)
                elif curb < y < court_end or far_pavement < y < road:
                    near.face(corners, (0, 0, 1), concrete, group="pavement", joints=flags)
                else:
                    near.face(corners, (0, 0, 1), asphalt, group="yards")
            else:
                far.face(corners, (0, 0, 1), asphalt, group="road" if low else "ground")
    # The faces of the curbs, where the road lies lower than the pavements.
    for y, facing in ((curb, -1), (road, 1)):
        for x0, x1, part in ((-near_side, near_side, near), (-side, -near_side, far), (near_side, side, far)):
            corners = [(x0, y, -curb_height), (x1, y, -curb_height), (x1, y, 0.0), (x0, y, 0.0)]
            look = concrete if part is near else asphalt
            part.face(corners, (0, facing, 0), look, group=part.piece())
    return near, far


def build_front(hall, design, materials, steel, shades, panes, lamps, rng):
    """The front outside: brick between four piers on a stone plinth, the gate under twin riveted girders, a tall
    window over it and one on each side, a string course, a frieze kept free for the sign, a stone cornice and a
    parapet. Then the doors, and the lamps that light the front and the street."""
    front = design["front"]
    depth, half = front["depth_m"], front["width_m"] / 2
    outside = Part("Hall_Outside")
    brick, stone = materials["brick"], materials["stone"]
    face = Wall((0.0, -depth, 0.0), (1.0, 0.0, 0.0), (0.0, -1.0, 0.0))
    inside = Wall((0.0, 0.0, 0.0), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0))
    piers = front["piers"]
    spots = sorted(
        [(sign * piers["corner_m"][0], piers["corner_m"][1]) for sign in (-1, 1)] + [(sign * piers["inner_m"][0], piers["inner_m"][1]) for sign in (-1, 1)]
    )
    spans = [(at - width / 2, at + width / 2) for at, width in spots]
    gaps = [(spans[k][1], spans[k + 1][0]) for k in range(len(spans) - 1)]
    plinth, base_out, pier_out = front["plinth"]["height_m"], front["plinth"]["out_m"], piers["out_m"]
    course, course_high, course_out = front["string_course_m"]
    cornice = front["cornice"]
    cornice_top = cornice["at_m"] + sum(height for height, _ in cornice["courses_m"])
    wall_top = front["wall_top_m"]
    coping_high, coping_out = front["coping_m"]
    gate = front["gate"]
    gate_half, gate_top = gate["width_m"] / 2, gate["height_m"]
    girder_top = gate_top + front["girders"]["height_m"]
    holes = front_openings(front)
    windows = holes[1:]

    for number, (left, right) in enumerate(gaps):
        group, offset = ("front", number), (rng.random(), 0.0)
        mine = [hole for hole in windows if left < hole[0][0] < right]
        if left < 0.0 < right:
            # Beside the gate, a narrow strip of brick up to the girders; above them, the wall with the tall window.
            for a, b in ((left, -gate_half), (gate_half, right)):
                rectangle(outside, brick, face, a, b, plinth, gate_top, offset, group)
            flat_wall(outside, brick, face, [(left, girder_top), (right, girder_top), (right, course), (left, course)], mine, offset, group)
        else:
            flat_wall(outside, brick, face, [(left, plinth), (right, plinth), (right, course), (left, course)], mine, offset, group)
        rectangle(outside, brick, face, left, right, course + course_high, cornice["at_m"], offset, group)
        rectangle(outside, brick, face, left, right, cornice_top, wall_top, offset, group)
        # Stone bands, each dying into the piers at its ends: the string course, the cornice of two courses, each
        # further out than the one below it, and the coping of the parapet.
        ledge(outside, stone, face, left, right, course, course + course_high, course_out)
        bottom, below = cornice["at_m"], 0.0
        for height, out in cornice["courses_m"]:
            ledge(outside, stone, face, left, right, bottom, bottom + height, out, below)
            bottom, below = bottom + height, out
        ledge(outside, stone, face, left, right, wall_top, wall_top + coping_high, coping_out)

    # The piers, on the plinth, and their stone caps. Only what can be seen from the street is made: their fronts
    # and the side of each that faces the middle.
    top, cap = piers["top_m"], piers["cap_m"]
    out_at = -depth - pier_out
    for (left, right), (at, _) in zip(spans, spots):
        offset = (rng.random(), 0.0)
        group = outside.piece()
        outside.face([(left, out_at, plinth), (right, out_at, plinth), (right, out_at, top), (left, out_at, top)], (0, -1, 0), brick, offset, group=group)
        x, facing = (left, (-1, 0, 0)) if at > 0 else (right, (1, 0, 0))
        outside.face([(x, out_at, plinth), (x, -depth, plinth), (x, -depth, top), (x, out_at, top)], facing, brick, offset, group=group)
        outside.box(stone, (left - 0.05, right + 0.05), (out_at - 0.05, -depth), (top, top + cap), skip=("+y", "+z", "+x" if at > 0 else "-x"))

    # The plinth: around each pier and along the wall between them, cut by the gate. A pier's base beside the gate
    # reaches the gate's edge.
    nearest = min(abs(at) for at, _ in spots)
    bases = []
    for (left, right), (at, _) in zip(spans, spots):
        a, b = left - base_out, right + base_out
        if abs(at) == nearest:  # beside the gate
            a, b = (a, -gate_half) if at < 0 else (gate_half, b)
        bases.append((a, b))
        # Its side away from the middle is never seen from the street.
        outside.box(stone, (a, b), (out_at - base_out, -depth), (0.0, plinth), skip=("+y", "-z", "+x" if at > 0 else "-x"))
    for (_, b), (a, _) in zip(bases, bases[1:]):
        if a - b > 0.01 and not b < 0.0 < a:
            outside.box(stone, (b, a), (-depth - base_out, -depth), (0.0, plinth), skip=("+y", "-z", "-x", "+x"))

    # Each opening goes through the wall, with its sides of brick and its sill of stone, and its frame in the middle
    # of the wall. Seen from outside, the windows show the lit hall through their clear glass.
    middle = depth / 2
    for hole in windows:
        offset = (rng.random(), 0.0)
        reveal(outside, face, hole, 0.0, middle, brick, stone, offset=offset)
    for hole, window in zip(windows, [w for w in front["windows"] for _ in w["at_m"]]):
        frame(steel, materials["steel"], face, hole, middle, glazing(hole, window["bars_across"], window["pane_m"]), both=True)
        lean = design["glass"]["tilt_deg"]
        tilt = (rng.uniform(-lean, lean), rng.uniform(-lean, lean))
        pane(panes, materials["glass"], face, hole, middle - 0.005, tilt=tilt)
        pane(panes, materials["glass"], inside, hole, middle - 0.005, tilt=(-tilt[0], -tilt[1]))
        left, right = hole[0][0], hole[1][0]
        bottom, spring = hole[0][1], hole[2][1]
        if "sill_m" in window:
            outside.box(stone, (left - 0.08, right + 0.08), (-depth - 0.07, -depth), (bottom - window["sill_m"], bottom), skip=("+y", "-z"))
        if "lintel_m" in window:
            outside.box(stone, (left - 0.15, right + 0.15), (-depth - 0.03, -depth), (spring, spring + window["lintel_m"]), skip=("+y", "+z"))
    for x, facing in ((-gate_half, 1), (gate_half, -1)):
        offset = (rng.random(), 0.0)
        for bottom, height, material in ((0.0, plinth, stone), (plinth, gate_top, brick)):
            corners = [face.at(x, bottom), face.at(x, bottom, middle), face.at(x, height, middle), face.at(x, height)]
            outside.face(corners, (facing, 0, 0), material, offset)

    girders(steel, materials["steel"], design, spans)
    build_doors(hall, design, materials)
    street_lamps(hall, design, materials, shades, lamps)
    anchor(hall, "Sign_Front", (0.0, -depth, front["sign_m"][0]), width_m=front["sign_m"][1], height_m=front["sign_m"][2])
    return outside


def ledge(part, material, wall, left, right, bottom, top, out, below=0.0):
    """A band of stone that stands `out` metres out of a wall: its face, and its underside beyond the band below it,
    which stands `below` metres out. Its top lies above every eye."""
    rectangle(part, material, wall, left, right, bottom, top, depth=-out)
    corners = [wall.at(left, bottom, -below), wall.at(right, bottom, -below), wall.at(right, bottom, -out), wall.at(left, bottom, -out)]
    part.face(corners, (0, 0, -1), material)


def girders(steel, material, design, spans):
    """The twin plate girders over the gate. The outer one shows its web plate between two flanges, upright
    stiffeners every metre and two rows of rivets on its flanges; the inner one is a plain plate. Under them, the
    soffit of the gateway."""
    front = design["front"]
    spec, depth = front["girders"], front["depth_m"]
    gate_half, z0 = front["gate"]["width_m"] / 2, front["gate"]["height_m"]
    z1 = z0 + spec["height_m"]
    reach = min(left for left, _ in spans if left > 0)  # where the inner piers begin
    flange, out = spec["flange_m"], spec["out_m"]
    y = -depth
    group = steel.piece()
    steel.face([(-reach, y - out / 2, z0 + flange), (reach, y - out / 2, z0 + flange), (reach, y - out / 2, z1 - flange), (-reach, y - out / 2, z1 - flange)], (0, -1, 0), material, group=group, shade=0.8)
    steel.box(material, (-reach, reach), (y - out, y), (z0, z0 + flange), skip=("+y", "-x", "+x", "+z"))
    steel.box(material, (-reach, reach), (y - out, y), (z1 - flange, z1), skip=("+y", "-x", "+x", "+z"))
    count = round(2 * gate_half / spec["stiffeners_every_m"])
    for k in range(count + 1):
        x = -gate_half + 2 * gate_half * k / count
        steel.box(material, (x - 0.03, x + 0.03), (y - out, y - out / 2), (z0 + flange, z1 - flange), skip=("+y", "-z", "+z"))
    every = spec["rivets_every_m"]
    count = int(2 * (reach - 0.1) / every)
    first = -every * count / 2
    for z in (z0 + flange / 2, z1 - flange / 2):
        for k in range(count + 1):
            rivet(steel, material, (first + every * k, y - out, z), (0, -1, 0), radius=0.014, height=0.01)
    inner = gate_half + 0.45
    steel.face([(-inner, 0.005, z0), (inner, 0.005, z0), (inner, 0.005, z1), (-inner, 0.005, z1)], (0, 1, 0), material, group=steel.piece())
    steel.face([(-gate_half, y, z0), (gate_half, y, z0), (gate_half, 0.0, z0), (-gate_half, 0.0, z0)], (0, 0, -1), material, group=steel.piece(), shade=0.8)


def build_doors(hall, design, materials):
    """The doors: leaves of steel and glass, each with its point at its outer edge, where milestone 9 turns it
    open."""
    front = design["front"]
    gate, depth = front["gate"], front["depth_m"]
    count, width, tall = gate["leaves"], gate["width_m"], gate["height_m"]
    leaf, rail = width / count, 0.08
    for number in range(1, count + 1):
        left = -width / 2 + (number - 1) * leaf
        hinge = left if number <= count / 2 else left + leaf
        part = Part(f"Door_{number:02d}", baked=False)
        x0, x1 = left - hinge + 0.005, left + leaf - hinge - 0.005
        for x, z in (((x0, x0 + rail), (0.0, tall)), ((x1 - rail, x1), (0.0, tall)), ((x0, x1), (0.0, rail * 1.5)), ((x0, x1), (tall - rail, tall))):
            part.box(materials["steel"], x, (-0.03, 0.03), z, skip=("-z",))
        for k in range(1, gate.get("rails", 0) + 1):
            z = tall * k / (gate["rails"] + 1)
            part.box(materials["steel"], (x0 + rail, x1 - rail), (-0.025, 0.025), (z - rail / 3, z + rail / 3))
        corners = [(x0 + rail, 0.0, rail * 1.5), (x1 - rail, 0.0, rail * 1.5), (x1 - rail, 0.0, tall - rail), (x0 + rail, 0.0, tall - rail)]
        part.face(corners, (0, -1, 0), materials["glass"])
        part.face(corners, (0, 1, 0), materials["glass"], group="inside")
        part.make(hall).location = (hinge, -depth / 2, 0.0)


def build_neighbours(hall, design, materials, lamps, rng):
    """What stands around the hall, all of old brick: the fire wall of a house long gone on the left, a chimney far
    behind it, and on the right the wall of a yard with a low workshop behind it, two of its windows still lit."""
    around = design["surroundings"]
    look = materials["neighbours"]
    part = Part("Neighbours")
    fire = around["fire_wall"]
    (x0, x1), (y0, y1), high = fire["x_m"], fire["y_m"], fire["height_m"]
    offset = (rng.random(), 0.0)
    part.face([(x1, y0, 0), (x1, y1, 0), (x1, y1, high), (x1, y0, high)], (1, 0, 0), look, offset, group=part.piece())
    part.face([(x0, y0, 0), (x1, y0, 0), (x1, y0, high), (x0, y0, high)], (0, -1, 0), look, offset, group=part.piece())

    yard = around["yard_wall"]
    (x0, x1), (y0, y1), high = yard["x_m"], yard["y_m"], yard["height_m"]
    width, pier_high = yard["pier_m"]
    middle = (x0 + x1) / 2
    offset = (rng.random(), 0.0)
    part.face([(x0, y0 + width, 0), (x0, y1, 0), (x0, y1, high), (x0, y0 + width, high)], (-1, 0, 0), look, offset, group=part.piece())
    part.box(look, (middle - width / 2, middle + width / 2), (y0, y0 + width), (0.0, pier_high), skip=("-z", "+z", "+x", "+y"), offset=offset)

    shop = around["workshop"]
    (x0, x1), (y0, y1), high = shop["x_m"], shop["y_m"], shop["height_m"]
    windows = shop["windows"]
    (wide, tall), sill = windows["size_m"], windows["sill_m"]
    wall = Wall((0.0, y0, 0.0), (1.0, 0.0, 0.0), (0.0, -1.0, 0.0))
    holes = [opening(at, wide, sill, sill + tall) for at in windows["at_m"]]
    offset, group = (rng.random(), 0.0), part.piece()
    flat_wall(part, look, wall, [(x0, 0.0), (x1, 0.0), (x1, high), (x0, high)], holes, offset, group)
    for hole in holes:
        reveal(part, wall, hole, 0.0, 0.15, look, look, group, offset)
    part.face([(x0, y0, 0), (x0, y1, 0), (x0, y1, high), (x0, y0, high)], (-1, 0, 0), look, offset, group=part.piece())
    for number, at in enumerate(windows["at_m"], start=1):
        glow = plate(materials["lamp"], [(at - wide / 2, y0 + 0.15, sill), (at + wide / 2, y0 + 0.15, sill), (at + wide / 2, y0 + 0.15, sill + tall), (at - wide / 2, y0 + 0.15, sill + tall)], (0, -1, 0))
        lamps.diffuser(glow, windows["kelvin"], windows["watts"], "window", wide * tall, [wide, tall], (0, -1, 0))
        lamp(hall, f"Workshop_Window_{number}", "AREA", (at, y0 + 0.14, sill + tall / 2), windows["kelvin"], windows["watts"], aim=(0, -1, 0), area=(wide, tall))

    chimney = around["chimney"]
    (cx, cy), (base, base_high) = chimney["at_m"], chimney["plinth_m"]
    part.box(look, (cx - base / 2, cx + base / 2), (cy - base / 2, cy + base / 2), (0.0, base_high), skip=("-z", "+z"), offset=(rng.random(), 0.0))
    sides, (foot, head), high = chimney["sides"], chimney["radius_m"], chimney["height_m"]
    group = part.piece()
    for k in range(sides):
        a0, a1 = 2 * math.pi * k / sides, 2 * math.pi * (k + 1) / sides
        corners = [(cx + foot * math.cos(a0), cy + foot * math.sin(a0), base_high), (cx + foot * math.cos(a1), cy + foot * math.sin(a1), base_high), (cx + head * math.cos(a1), cy + head * math.sin(a1), high), (cx + head * math.cos(a0), cy + head * math.sin(a0), high)]
        middle = (a0 + a1) / 2
        part.face(corners, (math.cos(middle), math.sin(middle), (foot - head) / (high - base_high)), look, group=group)
    return part


def build_trees(design, materials):
    """Three limes in the yard on the right: a trunk, and a crown of three crossed cards that show the leaves of a
    picture. At blue hour they are dark against the sky, as they would be."""
    trees = Part("Trees", baked=False, smooth=True, pictured=True)
    look = materials["trees"]
    for number, tree in enumerate(design["trees"]["limes"]):
        (x, y), high, (radius, base) = tree["at_m"], tree["height_m"], tree["crown_m"]
        trees.tube(look, (x, y, 0.0), (x, y, base + 0.8), 0.2, 6, caps=(False, False), uv=(0.5, 0.5))
        for k in range(3):
            angle = math.pi * k / 3 + 0.4 * number
            dx, dy = math.cos(angle) * radius, math.sin(angle) * radius
            corners = [(x - dx, y - dy, base - 0.4), (x + dx, y + dy, base - 0.4), (x + dx, y + dy, high), (x - dx, y - dy, high)]
            trees.face(corners, (-dy, dx, 0.0), look, group=trees.piece(), uv=[(0, 0), (1, 0), (1, 1), (0, 1)])
    return trees


# --- the lamps ------------------------------------------------------------------------------------------------------


def spot_housing(shades, material, lens, aim, lens_radius, radius, body, hat, sides=6):
    """A spotlight: a round body of `radius` that reaches `body` metres behind its lens, and a top hat that reaches
    `hat` metres in front of it, which hides the lens from the side without cutting into its beam. Its inside is
    seen through the open end, since the housing shows both sides. Without a hat, nobody looks into the lamp, and
    its body is a closed can."""
    lens, aim = Vector(lens), Vector(aim).normalized()
    if hat == 0:
        shades.tube(material, lens - aim * body, lens, radius, sides)
        return
    shades.tube(material, lens - aim * body, lens + aim * hat, radius, sides, caps=(True, False))
    annulus(shades, material, lens, aim, lens_radius, radius, sides)


def bar(part, material, start, end, half):
    """A square bar from `start` to `end`, `half` metres from its axis to each side, with open ends."""
    part.tube(material, start, end, half * math.sqrt(2), 4, caps=(False, False))


def keys(hall, design, materials, shades, lamps):
    """Two spotlights for each car, hung under the bottom chords of the frames before and behind it, on the other
    side of the walk, aimed at the middle of the car. They light the side that visitors see."""
    spec = design["lamps"]["key"]
    chord = design["frame"]["truss"]["bottom_m"]
    housing = materials["housing"]
    radius = spec["radius_m"]
    for number, (x, y, side) in enumerate(bays(), start=1):
        for truss in (y - spec["from_bay_m"], y + spec["from_bay_m"]):
            lens = Vector((-side * spec["across_m"], truss, spec["lens_m"]))
            aim = (Vector((x, y, spec["aim_up_m"])) - lens).normalized()
            spot_housing(shades, housing, lens, aim, radius, 0.12, 0.30, 0.15)
            pivot = lens - aim * 0.15
            tilt = aim.cross(Vector((0.0, 0.0, 1.0))).normalized() * 0.15
            top = Vector((0.0, 0.0, 0.145))
            bar(shades, housing, pivot - tilt + top, pivot + tilt + top, 0.012)
            for arm in (-tilt, tilt):
                bar(shades, housing, pivot + arm, pivot + arm + top, 0.01)
            shades.tube(housing, pivot + top, (pivot.x, pivot.y, chord), 0.015, 4, caps=(False, False))
            lamps.lens(materials["lamp"], lens, aim, radius, spec["kelvin"], spec["watts"], "key", bay=number, **beam(spec))
            name = f"Key_{number:02d}_{'Front' if truss < y else 'Back'}"
            lamp(hall, name, "SPOT", lens + aim * radius, spec["kelvin"], spec["watts"], aim=aim, radius=radius, cone_deg=spec["cone_deg"], blend=spec["blend"])


def pendants(hall, design, materials, shades, lamps):
    """Enamel pendants over the walk, each on a rod from the middle purlin, with an opal disc in its mouth. A pendant
    level with a bay is that bay's hanging lamp, and says so as its spotlights do: the car casts its shadow."""
    spec = design["lamps"]["pendant"]
    purlin = design["frame"]["truss"]["top_m"]
    mouth, radius = spec["mouth_m"], spec["radius_m"]
    bay_at = {y: number for number, (_, y, _) in enumerate(bays(), start=1)}
    for y in spec["at_m"]:
        shade(shades, materials["enamel"], (0.0, y, mouth), 0.25, 0.06, 0.30)
        shades.tube(materials["housing"], (0.0, y, mouth + 0.30), (0.0, y, purlin), 0.006, 4, caps=(False, False))
        glow = disc(materials["lamp"], (0.0, y, mouth + 0.029), radius, (0, 0, -1), 16)
        bay = {"bay": bay_at[y]} if y in bay_at else {}
        lamps.diffuser(glow, spec["kelvin"], spec["watts"], "pendant", polygon_area(16, radius), 2 * radius, (0, 0, -1), **bay)
        lamp(hall, f"Pendant_{y:02.0f}", "AREA", (0.0, y, mouth + 0.03), spec["kelvin"], spec["watts"], area=(2 * radius,))


def grazers(hall, design, materials, shades, lamps):
    """A small spotlight on the flange of every column, aimed along the wall and down at the brick beside it, away
    from any light wall."""
    spec = design["lamps"]["grazer"]
    column = design["frame"]["column"]
    face = column["axis_m"] - column["section_m"][0] / 2
    radius = spec["radius_m"]
    down, toward = math.radians(spec["down_deg"]), math.radians(spec["toward_wall_deg"])
    for y in COLUMNS:
        for side in (1, -1):
            ahead = -1 if covered(side, y, y + BAY_EVERY) else 1
            lens = Vector((side * (face - 0.03), y + ahead * 0.28, spec["height_m"]))
            aim = Vector((side * math.sin(toward) * math.cos(down), ahead * math.cos(toward) * math.cos(down), -math.sin(down)))
            spot_housing(shades, materials["housing"], lens, aim, radius, 0.06, 0.10, 0.08)
            flange = column["section_m"][3]
            clamp = (sorted((side * (face - 0.01), side * (face + flange + 0.01))), sorted((y + ahead * 0.13, y + ahead * 0.21)))
            shades.box(materials["housing"], *clamp, (lens.z - 0.02, lens.z + 0.02))
            lamps.lens(materials["lamp"], lens, aim, radius, spec["kelvin"], spec["watts"], "grazer", sides=8, **beam(spec))
            lamp(hall, f"Grazer_{y:02.0f}_{'Right' if side > 0 else 'Left'}", "SPOT", lens + aim * radius, spec["kelvin"], spec["watts"], aim=aim, radius=radius, cone_deg=spec["cone_deg"], blend=spec["blend"])


def uplights(hall, design):
    """Four spotlights on every bottom chord, two each way, aimed up the boards of the ceiling. Nobody can look
    into them, so they have no glow; their boxes are part of the frames."""
    spec = design["lamps"]["uplight"]
    up = math.radians(spec["up_deg"])
    for y in COLUMNS:
        for x in (-spec["at_m"], spec["at_m"]):
            for ahead in (1, -1):
                lens = Vector((x, y + ahead * 0.15, spec["height_m"]))
                aim = Vector((0.0, ahead * math.cos(up), math.sin(up)))
                name = f"Uplight_{y:02.0f}_{'Right' if x > 0 else 'Left'}_{'Back' if ahead > 0 else 'Front'}"
                lamp(hall, name, "SPOT", lens + aim * spec["radius_m"], spec["kelvin"], spec["watts"], aim=aim, radius=spec["radius_m"], cone_deg=spec["cone_deg"], blend=spec["blend"])


def washers(hall, design, materials, shades):
    """Two floodlights on the last frame that wash the bricked-up gate of the end wall, crosswise. They face away
    from every camera, so they have no glow."""
    spec = design["lamps"]["washer"]
    chord = design["frame"]["truss"]["bottom_m"]
    y = COLUMNS[-1]
    for side in (1, -1):
        lens = Vector((side * spec["at_m"], y, spec["height_m"]))
        target = Vector((-side * spec["aim_m"][0], spec["aim_m"][1], spec["aim_m"][2]))
        aim = (target - lens).normalized()
        spot_housing(shades, materials["housing"], lens, aim, spec["radius_m"], 0.12, 0.24, 0.0)
        shades.tube(materials["housing"], lens - aim * 0.12 + Vector((0, 0, 0.11)), (lens - aim * 0.12).to_tuple()[:2] + (chord,), 0.015, 4, caps=(False, False))
        lamp(hall, f"Washer_{'Right' if side > 0 else 'Left'}", "SPOT", lens + aim * spec["radius_m"], spec["kelvin"], spec["watts"], aim=aim, radius=spec["radius_m"], cone_deg=spec["cone_deg"], blend=spec["blend"])


def street_lamps(hall, design, materials, shades, lamps):
    """The lamps outside: an uplight before each pier, two floodlights on stands that light the front crosswise,
    and two lanterns at the pavement."""
    front = design["front"]
    spec_of = front["lamps"]
    housing = materials["housing"]
    depth, piers = front["depth_m"], front["piers"]
    face = -depth - piers["out_m"]

    spec = spec_of["pier"]
    for number, x in enumerate(sorted(sign * piers[kind][0] for kind in ("corner_m", "inner_m") for sign in (-1, 1)), start=1):
        y, lens_z = face - spec["before_m"], spec["height_m"]
        shades.box(housing, (x - 0.125, x + 0.125), (y - 0.125, y + 0.125), (0.0, lens_z), skip=("-z",))
        lens = Vector((x, y, lens_z))
        aim = (Vector((x, face, spec["aim_up_m"])) - lens).normalized()
        lamp(hall, f"Pier_Uplight_{number}", "SPOT", lens + aim * spec["radius_m"], spec["kelvin"], spec["watts"], aim=aim, radius=spec["radius_m"], cone_deg=spec["cone_deg"], blend=spec["blend"])

    spec = spec_of["flood"]
    for side in (1, -1):
        x, y = side * spec["at_m"][0], spec["at_m"][1]
        lens = Vector((x, y, spec["stand_m"] + 0.15))
        target = Vector((-side * spec["aim_m"][0], spec["aim_m"][1], spec["aim_m"][2]))
        aim = (target - lens).normalized()
        radius = spec["radius_m"]
        spot_housing(shades, housing, lens, aim, radius, 0.17, 0.25, 0.15)
        shades.tube(housing, (x, y, 0.02), (x, y, spec["stand_m"]), 0.03, 4, caps=(False, False))
        shades.box(housing, (x - 0.15, x + 0.15), (y - 0.15, y + 0.15), (0.0, 0.02), skip=("-z",))
        lamps.lens(materials["lamp"], lens, aim, radius, spec["kelvin"], spec["watts"], "flood", **beam(spec))
        lamp(hall, f"Flood_{'Right' if side > 0 else 'Left'}", "SPOT", lens + aim * radius, spec["kelvin"], spec["watts"], aim=aim, radius=radius, cone_deg=spec["cone_deg"], blend=spec["blend"])

    spec = spec_of["lantern"]
    (wide, tall), post = spec["head_m"], spec["post_m"]
    half = wide / 2
    for side in (1, -1):
        x, y = side * spec["at_m"][0], spec["at_m"][1]
        shades.tube(housing, (x, y, 0.0), (x, y, post - 0.05), 0.06, 8, caps=(False, False))
        shades.box(housing, (x - 0.07, x + 0.07), (y - 0.07, y + 0.07), (post - 0.05, post), skip=("+z",))
        shades.box(housing, (x - 0.1, x + 0.1), (y - 0.1, y + 0.1), (0.0, 0.35), skip=("-z",))
        low, high = post, post + tall
        for cx, cy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            shades.box(housing, sorted((x + cx * half, x + cx * (half - 0.025))), sorted((y + cy * half, y + cy * (half - 0.025))), (low, high), skip=("-z", "+z"))
        roof = shades.piece()
        rim = half + 0.04
        corners = [(x - rim, y - rim), (x + rim, y - rim), (x + rim, y + rim), (x - rim, y + rim)]
        apex = (x, y, high + 0.22)
        for k in range(4):
            (a, b), (c, d) = corners[k], corners[(k + 1) % 4]
            out = Vector(((a + c) / 2 - x, (b + d) / 2 - y, rim * 0.6))
            shades.face([(a, b, high), (c, d, high), apex], tuple(out), housing, group=roof)
        shades.face([(a, b, high) for a, b in corners], (0, 0, -1), housing, group=shades.piece())
        glass_wide, inner = wide - 0.05, half - 0.002
        sides = (((1, 0, 0), (x + inner, y)), ((-1, 0, 0), (x - inner, y)), ((0, 1, 0), (x, y + inner)), ((0, -1, 0), (x, y - inner)))
        for normal, (px, py) in sides:
            nx, ny, _ = normal
            ax, ay = -ny * glass_wide / 2, nx * glass_wide / 2
            glow = plate(materials["lamp"], [(px - ax, py - ay, low), (px + ax, py + ay, low), (px + ax, py + ay, high), (px - ax, py - ay, high)], normal)
            lamps.diffuser(glow, spec["kelvin"], spec["side_watts"], "lantern", glass_wide * tall, [glass_wide, tall], normal)
            name = f"Lantern_{'Right' if side > 0 else 'Left'}_{'XY'[abs(ny) > 0]}{'+' if nx + ny > 0 else '-'}"
            lamp(hall, name, "AREA", (px - nx * 0.01, py - ny * 0.01, (low + high) / 2), spec["kelvin"], spec["side_watts"], aim=normal, area=(glass_wide, tall))
        glow = plate(materials["lamp"], [(x - half, y - half, low - 0.001), (x + half, y - half, low - 0.001), (x + half, y + half, low - 0.001), (x - half, y + half, low - 0.001)], (0, 0, -1))
        lamps.diffuser(glow, spec["kelvin"], spec["bottom_watts"], "lantern", wide * wide, [wide, wide], (0, 0, -1))
        lamp(hall, f"Lantern_{'Right' if side > 0 else 'Left'}_Down", "AREA", (x, y, low + 0.005), spec["kelvin"], spec["bottom_watts"], area=(wide, wide))


def light_walls(hall, design):
    """The light walls of milestone 5 as Blender lamps, each a flat lamp of white light as big as its wall. They are
    off while the hall's light is baked; bake.py lights them one layer at a time, for the engine to colour."""
    watts = design["lamps"]["light_wall"]["watts"]
    width, tall = LIGHT_WALL
    for number, (_, y, side) in enumerate(bays(), start=1):
        name = f"Wall_Light_{number:02d}"
        light = bpy.data.lights.new(name, "AREA")
        light.shape = "RECTANGLE"
        light.size, light.size_y = width, tall
        light.energy = watts
        thing = place(hall, name, light, (side * (HALF - LIGHT_WALL_BEFORE_WALL), y, tall / 2))
        thing.rotation_euler = Vector((side, 0.0, 0.0)).to_track_quat("Z", "Y").to_euler()  # it shines into the hall
        thing.hide_render = True


# --- the sky --------------------------------------------------------------------------------------------------------


def sky_colour(stops, elevation):
    """The colour of the sky at an elevation in degrees, between the two stops around it, mixed as light mixes."""
    below = max((stop for stop in stops if stop[0] <= elevation), key=lambda stop: stop[0], default=stops[0])
    above = min((stop for stop in stops if stop[0] >= elevation), key=lambda stop: stop[0], default=stops[-1])
    share = 0.0 if above[0] == below[0] else (elevation - below[0]) / (above[0] - below[0])
    return [a + (b - a) * share for a, b in zip(linear(below[1]), linear(above[1]))]


def build_sky(hall, design):
    """The sky at blue hour that the website shows: a dome around the hall and its ground, with the colours of the
    design from below the horizon up to the top, one at each of its corners, and a far town along its foot: a ring
    of dark roofs with a few lit windows. Between the corners the colours change smoothly, without the steps that a
    picture of 8 bits shows in a sky this dark. The camera alone sees it, so the light that is baked comes from the
    world behind it. It glows by itself, and the export marks it as such (KHR_materials_unlit)."""
    sky = design["sky"]
    radius, middle, foot = SKY
    lowest = math.degrees(math.asin(foot / radius))
    made = bpy.data.materials.get("Hall_Sky") or bpy.data.materials.new("Hall_Sky")
    nodes, links = made.node_tree.nodes, made.node_tree.links
    nodes.clear()
    output = nodes.new("ShaderNodeOutputMaterial")
    colours = nodes.new("ShaderNodeVertexColor")
    colours.layer_name = "Sky"
    glow = nodes.new("ShaderNodeEmission")
    path = nodes.new("ShaderNodeLightPath")
    clear = nodes.new("ShaderNodeBsdfTransparent")
    mix = nodes.new("ShaderNodeMixShader")
    links.new(colours.outputs["Color"], glow.inputs["Color"])
    # Only a ray from the camera sees the colours; to every other ray the dome is clear.
    links.new(path.outputs["Is Camera Ray"], mix.inputs["Fac"])
    links.new(clear.outputs["BSDF"], mix.inputs[1])
    links.new(glow.outputs["Emission"], mix.inputs[2])
    links.new(mix.outputs["Shader"], output.inputs["Surface"])
    made.use_backface_culling = True
    made.cycles.emission_sampling = "NONE"  # no light comes from it
    for key in list(made.keys()):
        del made[key]

    points, shades, faces = [], [], []
    centre = Vector((0.0, middle, 0.0))

    def point(at, colour):
        points.append(tuple(at))
        shades.append((*shown(colour, design), 1.0))
        return len(points) - 1

    def facing_in(corners):
        """The corners in the order that makes the face seen from the middle of the dome."""
        a, b, c = (Vector(points[index]) for index in corners[:3])
        inward = Vector((centre.x, centre.y, a.z)) - a
        return corners if (b - a).cross(c - a).dot(inward) > 0 else corners[::-1]

    # A ring of corners at the foot of the dome, at each colour of the design and at 60°, where the dome would grow
    # too flat without one; between two rings the colours of the design change evenly, as on the dome.
    stops = [elevation for elevation, _ in sky["colours"] if lowest < elevation < 90.0]
    rings = sorted({lowest, *stops, 60.0, 90.0})
    sides = SKY_SIDES

    def on_dome(elevation, step):
        a, b = math.radians(elevation), 2 * math.pi * step / sides
        return (radius * math.cos(a) * math.cos(b), middle + radius * math.cos(a) * math.sin(b), radius * math.sin(a))

    grid = [[point(on_dome(elevation, step), sky_colour(sky["colours"], elevation)) for step in range(sides)] for elevation in rings[:-1]]
    top = point(on_dome(90.0, 0), sky_colour(sky["colours"], 90.0))
    for k in range(len(rings) - 1):
        for step in range(sides):
            if k == len(rings) - 2:
                faces.append(facing_in([grid[k][step], top, grid[k][(step + 1) % sides]]))
            else:
                faces.append(facing_in([grid[k][step], grid[k + 1][step], grid[k + 1][(step + 1) % sides], grid[k][(step + 1) % sides]]))

    town = sky["skyline"]
    rng = random.Random(SEED + 1)
    dark = linear(town["colour"])
    count = 72
    heights = []
    while len(heights) < count:
        heights += [rng.uniform(*town["height_m"])] * rng.randint(1, 4)
    heights = heights[:count]
    reach = town["radius_m"]
    base = -4.0  # below every line of sight over the edge of the ground
    for k, high in enumerate(heights):
        a0, a1 = 2 * math.pi * k / count, 2 * math.pi * (k + 1) / count
        ring = [(reach * math.cos(a), middle + reach * math.sin(a)) for a in (a0, a1)]
        corners = [point((*ring[0], base), dark), point((*ring[1], base), dark), point((*ring[1], high), dark), point((*ring[0], high), dark)]
        faces.append(facing_in(corners))
    for _ in range(town["windows"]):
        k = rng.randrange(count)
        angle = 2 * math.pi * (k + rng.uniform(0.25, 0.75)) / count
        z = rng.uniform(2.5, heights[k] - 2.0)
        colour = kelvin_colour(rng.uniform(*town["kelvin"]))
        value = rng.uniform(*town["glow"])
        colour = [c / luminance(colour) * value for c in colour]
        wide, near = 0.7 / reach, reach - 0.3
        ring = [(near * math.cos(a), middle + near * math.sin(a)) for a in (angle - wide, angle + wide)]
        corners = [point((*ring[0], z), colour), point((*ring[1], z), colour), point((*ring[1], z + 1.1), colour), point((*ring[0], z + 1.1), colour)]
        faces.append(facing_in(corners))

    mesh = bpy.data.meshes.new("Sky")
    mesh.from_pydata(points, [], faces)
    layer = mesh.color_attributes.new("Sky", "FLOAT_COLOR", "POINT")
    layer.data.foreach_set("color", [value for shade_of in shades for value in shade_of])
    mesh.materials.append(made)
    mesh.update()
    thing = place(hall, "Sky", mesh, (0.0, 0.0, 0.0))
    for ray in ("diffuse", "glossy", "transmission", "volume_scatter", "shadow"):
        setattr(thing, f"visible_{ray}", False)


def build_world(design):
    """The light of the sky while the hall is baked: the colours of the dome in every direction, stored as the dome
    stores them, about 2 lux on open ground. There is no moon at blue hour."""
    sky = design["sky"]
    world = bpy.data.worlds.get("Blue hour") or bpy.data.worlds.new("Blue hour")
    nodes, links = world.node_tree.nodes, world.node_tree.links
    nodes.clear()
    output = nodes.new("ShaderNodeOutputWorld")
    background = nodes.new("ShaderNodeBackground")
    where = nodes.new("ShaderNodeTexCoord")
    split = nodes.new("ShaderNodeSeparateXYZ")
    angle = nodes.new("ShaderNodeMath")
    angle.operation = "ARCSINE"
    scale = nodes.new("ShaderNodeMapRange")
    scale.inputs["From Min"].default_value, scale.inputs["From Max"].default_value = -math.pi / 2, math.pi / 2
    ramp = nodes.new("ShaderNodeValToRGB")
    links.new(where.outputs["Generated"], split.inputs["Vector"])
    links.new(split.outputs["Z"], angle.inputs[0])
    links.new(angle.outputs["Value"], scale.inputs["Value"])
    links.new(scale.outputs["Result"], ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], background.inputs["Color"])
    links.new(background.outputs["Background"], output.inputs["Surface"])
    stops = sorted(sky["colours"])
    elements = ramp.color_ramp.elements
    elements[0].position, elements[1].position = (stops[0][0] + 90) / 180, (stops[-1][0] + 90) / 180
    for elevation, _ in stops[1:-1]:
        elements.new((elevation + 90) / 180)
    for element, (_, colour) in zip(elements, stops):
        element.color = (*shown(linear(colour), design), 1.0)
    bpy.context.scene.world = world


# --- the whole hall -------------------------------------------------------------------------------------------------


def build(design, folder):
    """Builds the hall of a design. Its pictures are saved into `folder`, next to its Blender file."""
    for kind in design["lamps"]:
        if kind not in LAMP_KINDS:
            raise ValueError(f'The design asks for lamps of the kind "{kind}", and hall.py knows only {", ".join(LAMP_KINDS)}.')
    remove_old_hall()
    hall = bpy.data.collections.new(COLLECTION)
    bpy.context.scene.collection.children.link(hall)
    rng = random.Random(SEED)
    os.makedirs(folder, exist_ok=True)

    walls, floor, ground, neighbours, lamp_looks = design["walls"], design["floor"], design["ground"], design["neighbours"], design["lamps"]
    floor_picture = surface_picture("floor", folder, floor)
    joints = joints_picture("joints", folder)
    boards = design["boards"]
    materials = {
        "brick": textured("Hall_Brick", surface_picture("brick", folder, walls), walls["width_m"]),
        "dado": plain("Hall_Dado", walls["dado"]["colour"], walls["dado"]["roughness"], baked=True),
        "stone": plain("Hall_Stone", design["stone"]["colour"], baked=True),
        "floor": with_joints(textured("Hall_Floor", floor_picture, floor["width_m"]), joints),
        "forecourt": with_joints(textured("Hall_Forecourt", floor_picture, floor["width_m"], factor=design["street"]["concrete_shade"]), joints),
        "ground": textured("Hall_Ground", surface_picture("ground", folder, ground), ground["width_m"]),
        "neighbours": textured("Hall_Neighbours", surface_picture("neighbours", folder, neighbours), neighbours["width_m"]),
        "boards": textured("Hall_Boards", boards_picture("boards", folder, boards, rng), boards["count"] * boards["board_m"]),
        "steel": plain("Hall_Steel", design["steel"]["colour"], design["steel"]["roughness"]),
        "housing": plain("Hall_Housing", lamp_looks["housing"]["colour"], lamp_looks["housing"]["roughness"], both_sides=True),
        "enamel": plain("Hall_Enamel", lamp_looks["enamel"]["colour"], lamp_looks["enamel"]["roughness"], both_sides=True),
        "glass": glass("Hall_Glass", design["glass"]),
        "lamp": glowing("Hall_Lamp", "#FFFFFF", 3.0),
        "trees": unlit_mask("Hall_Trees", trees_picture("trees", folder, rng), shown((design["trees"]["shown"],) * 3, design)),
    }

    steel = Part("Hall_Steelwork", baked=False, smooth=True, occlusion=True)
    shades = Part("Hall_Lamps", baked=False, smooth=True)
    panes = Part("Hall_Windows", baked=False)
    lamps = Lamps()

    build_walls(design, materials, steel, panes, rng).make(hall)
    build_frames(hall, design, materials)
    build_roof_steel(design, materials, steel)
    build_ceiling(design, materials, rng).make(hall)
    build_floor(design, materials, rng).make(hall)
    for part in build_ground(design, materials):
        part.make(hall)
    build_front(hall, design, materials, steel, shades, panes, lamps, rng).make(hall)
    build_neighbours(hall, design, materials, lamps, rng).make(hall)
    build_trees(design, materials).make(hall)
    keys(hall, design, materials, shades, lamps)
    pendants(hall, design, materials, shades, lamps)
    grazers(hall, design, materials, shades, lamps)
    uplights(hall, design)
    washers(hall, design, materials, shades)
    light_walls(hall, design)
    for part in (steel, shades, panes):
        part.make(hall)
    lamps.make(hall)
    build_sky(hall, design)
    build_world(design)
    bpy.context.scene["exposure"] = design["exposure"]

    quarter = math.pi / 2
    width, tall = LIGHT_WALL
    for number, (x, y, side) in enumerate(bays(), start=1):
        anchor(hall, f"Bay_{number:02d}", (x, y, 0.0))
        anchor(
            hall,
            f"Wall_Bay_{number:02d}",
            (side * (HALF - LIGHT_WALL_BEFORE_WALL), y, 0.0),
            turn=(0.0, 0.0, -side * quarter),  # so that its -Y looks at the car
            width_m=width,
            height_m=tall,
        )

    out = design["outside"]
    anchor(
        hall,
        "Cam_Outside",
        (0.0, -out["before_doors_m"], out["above_ground_m"]),
        turn=(math.radians(out["upwards_deg"]), 0.0, 0.0),
    )
    anchor(hall, "Cam_Doors", (0.0, 0.0, EYE))
    anchor(hall, "Cam_Hall_Start", (0.0, BAY_FIRST - BEFORE_CAR, EYE))
    last_bay = BAY_FIRST + (BAY_COUNT - 1) * BAY_EVERY
    anchor(hall, "Cam_Hall_End", (0.0, last_bay - BEFORE_CAR, EYE))

    probes = design["probes"]
    low, high = box_in_gltf((-HALF, 0.0, 0.0), (HALF, LENGTH, design["boards_m"]))
    anchor(hall, "Probe_Hall", tuple(probes["hall_m"]), box_min=low, box_max=high)
    street = design["street"]
    low, high = box_in_gltf((-street["forecourt_m"][0], street["pavement_m"], 0.0), (street["forecourt_m"][0], -design["front"]["depth_m"], design["front"]["piers"]["top_m"]))
    anchor(hall, "Probe_Outside", tuple(probes["outside_m"]), box_min=low, box_max=high)
    return hall


if __name__ == "__main__":
    arguments = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    if len(arguments) != 2:
        raise RuntimeError(
            "Give a design file and the Blender file to make, for example: -- "
            "assets/blender/hall.json assets/source/hall/work.blend"
        )
    # A new file comes with a cube, a camera and a lamp. The hall's file starts empty.
    bpy.ops.wm.read_factory_settings(use_empty=True)
    target = os.path.abspath(arguments[1])
    build(read_design(arguments[0]), os.path.dirname(target))
    bpy.ops.wm.save_as_mainfile(filepath=target)
    print(f"Saved {target}")
