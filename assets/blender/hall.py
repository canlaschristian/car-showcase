"""Builds a factory hall from a design file in assets/blender/halls/ (milestone 4 of PLAN.md and
docs/hall-brief.md): an old brick factory, turned into a showroom for classic cars, at night.

From a terminal it makes the hall's Blender file from nothing:

    blender --background --python-exit-code 1 --python assets/blender/hall.py -- assets/blender/halls/red-brick.json assets/source/hall/designs/red-brick/work.blend

assets/pipeline/build-designs.mjs does that for every design, bakes the light with bake.py and exports the
hall with export.py. The script replaces the collection "Hall", so running it twice gives the same hall, not
two halls.

Every design keeps what section 3.3 fixes, and that is written here: a room of 16 by 68 m, five places for
cars, a point behind each car for its light wall, the points of the camera, and steel columns every 10 m. The
design file says the rest: the height, the bricks, the windows, the lamps, the front and the sky.

The website does not work out the light of the hall. Blender does that once, with every lamp and every bounce
of light off a wall, and stores it as a picture (bake.py). The website then shows that picture on the walls,
like a photo. So each lamp here is two things: a real Blender lamp, which lights the hall while the light is
baked and is not exported, and a glowing shape `Light_…`, which the website shows.

Surfaces with a photo (brick, concrete, asphalt) take it from assets/source/textures/, where the downloads of
assets/SOURCES.md lie, and the photo repeats as often as its real size says.

Blender measures in metres, and Z points up. The doors are at Y = 0, and the hall runs towards +Y. X points
to the right of somebody who walks in. export.py turns that into the directions of the website, where Y
points up and the hall runs towards -Z.

An anchor is a named point without a shape. Three kinds have a direction, said here for Blender:
- a car at `Bay_…` stands as its own file has it, with the nose towards -Y, which is where the doors are;
- a wall at `Wall_Bay_…` is looked at from its -Y side, and its Z points up. The point is the middle of its foot;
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
# A steel column stands every 10 m on both walls, 0.6 m clear of every light wall.
COLUMNS = tuple(3.0 + 10.0 * index for index in range(7))
EYE = 1.9  # the camera in the hall
BEFORE_CAR = 12.0

SIDE_WALL = 0.45  # how thick the side walls are
WINDOW_IN = 0.3  # how far into a wall the frame of a window stands, from the inside
SLAB = (4.0, 5.0)  # the slabs of the floor, across and along the hall. Their joints line up with the columns.
GROUND = (60.0, 80.0, 100.0)  # how far the ground reaches: to each side, before the doors, behind them
NEAR = (16.0, 30.0)  # the ground near the front, whose light is baked finely: to each side, before the doors
PICTURE = 1024  # the longest side of a surface's picture, in pixels, unless its design asks for fewer ("picture_px")
# The dome of the sky: its radius, its middle along the hall, and how far below the ground its foot reaches, so
# that no gap shows beyond the edge of the ground. It holds the whole ground, and from every place of the camera its
# far side is nearer than 200 m, where the website's camera stops seeing.
SKY = (130.0, 11.0, -12.0)
SEED = 1975  # the year of the oldest car. The same seed gives the same hall every time.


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
    """The stretches of a side wall: from the front wall to the first column, between two columns, and from the
    last column to the end wall. Each is (from y, to y)."""
    edges = [0.0, *COLUMNS, LENGTH]
    return list(zip(edges, edges[1:]))


def linear(colour):
    """A colour like "#F2F1EE", as Blender wants it: without the brightening that a screen adds (sRGB)."""

    def channel(text):
        value = int(text, 16) / 255
        return value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4

    return tuple(channel(colour[index : index + 2]) for index in (1, 3, 5))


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


def keep_picture(name, folder, rgb, colour=True):
    """Saves a picture as PNG into `folder`, for Blender and for the export. `rgb` holds values from 0 to 1 as
    the file stores them, from the bottom row up."""
    old = bpy.data.images.get(name)
    if old is not None:
        bpy.data.images.remove(old)
    height, width = rgb.shape[:2]
    image = bpy.data.images.new(name, width, height, alpha=False)
    image.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    rgba = np.concatenate([rgb, np.ones((height, width, 1), dtype=np.float32)], axis=2)
    image.pixels.foreach_set(rgba.astype(np.float32).ravel())
    image.filepath_raw = os.path.join(folder, f"{name}.png")
    image.file_format = "PNG"
    image.save()
    return image


def surface_picture(name, folder, surface):
    """The colour picture of a surface: its photo, with the shade of its small dents multiplied in (ambient
    occlusion, the red of the "arm" picture), and made lighter or darker by its `tint`. The website shows the
    hall without any light of its own, so that shade must already be in the colour."""
    photo = pixels_of(os.path.join(TEXTURES, surface["texture"], surface["colour"]))
    dents = pixels_of(os.path.join(TEXTURES, surface["texture"], surface["arm"]))
    colour = to_linear(photo[:, :, :3]) * dents[:, :, :1] * surface.get("tint", 1.0)
    return keep_picture(name, folder, to_screen(smaller(colour, surface.get("picture_px", PICTURE))))


def joints_picture(name, folder):
    """One slab of the floor, white, with half of a joint along each of its edges: a dark line about 1 cm wide,
    and a little dirt beside it. The website multiplies the light of the floor by it."""
    centres = np.arange(PICTURE) + 0.5
    edge = np.minimum(centres, PICTURE - centres)  # pixels to the nearest edge
    across, along = edge * SLAB[0] / PICTURE, edge * SLAB[1] / PICTURE  # in metres
    near = np.minimum(along[:, None], across[None, :])
    shade = 1 - 0.6 * np.exp(-((near / 0.006) ** 2)) - 0.06 * np.exp(-((near / 0.04) ** 2))
    return keep_picture(name, folder, np.repeat(shade[:, :, None], 3, axis=2), colour=False)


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


def plain(name, colour, roughness=0.8):
    made, shader = fresh(name)
    value = (*linear(colour), 1.0)
    shader.inputs["Base Color"].default_value = value
    shader.inputs["Roughness"].default_value = roughness
    made.diffuse_color = value  # the colour in Blender's own view
    return made


def textured(name, picture, tile_m, roughness=0.9):
    """A material that shows a picture, which covers `tile_m` by `tile_m` metres before it repeats."""
    made, shader = fresh(name)
    nodes, links = made.node_tree.nodes, made.node_tree.links
    where = nodes.new("ShaderNodeUVMap")
    where.uv_map = "UVMap"
    image = nodes.new("ShaderNodeTexImage")
    image.image = picture
    links.new(where.outputs["UV"], image.inputs["Vector"])
    links.new(image.outputs["Color"], shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = roughness
    made["tile_m"] = tile_m
    return made


def with_joints(material, joints):
    """Adds the joints of the floor as glTF's "occlusion", on the third set of coordinates, "Joints". Blender
    ignores it while it bakes; the website multiplies the floor's light by it."""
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
    """A material that glows by itself, for the lamps and for the panes of lit windows."""
    made, shader = fresh(name)
    shader.inputs["Base Color"].default_value = (0.02, 0.02, 0.02, 1.0)
    shader.inputs["Emission Color"].default_value = (*linear(colour), 1.0)
    shader.inputs["Emission Strength"].default_value = strength
    # Its light is in the Blender lamps already: it must not count a second time while the light is baked.
    made.cycles.emission_sampling = "NONE"
    return made


# --- shapes ---------------------------------------------------------------------------------------------------------


def turned(uv, turn):
    for _ in range(turn % 4):
        uv = (-uv[1], uv[0])
    return uv


class Part:
    """The faces of one object of the hall. Each face has a material and the coordinates of its picture: in metres
    along the surface, divided by the size of the picture. The light of a part is baked unless `baked` is False:
    thin and dark parts, such as steel, are lit on the website by what the baked hall around them shows."""

    def __init__(self, name, baked=True, joints=False):
        self.name, self.baked, self.joints = name, baked, joints
        self.points, self.where = [], {}
        self.faces, self.uvs, self.slots, self.materials = [], [], [], []

    def point(self, at, group):
        key = (group, *(round(value, 4) + 0.0 for value in at))
        if key not in self.where:
            self.where[key] = len(self.points)
            self.points.append(key[1:])
        return self.where[key]

    def face(self, corners, normal, material, offset=(0.0, 0.0), turn=0, group=None):
        """Adds a face, seen from the side its `normal` points to. Blender, and later the website, draw a face only
        from the side on which its corners run anticlockwise, so they are put in that order here. Faces of the same
        `group` share the points they have in common, and their light is baked as one piece: a column, a beam or
        a joint hides where one group ends."""
        corners = [tuple(corner) for corner in corners]
        a, b, c = (Vector(corner) for corner in corners[:3])
        if (b - a).cross(c - a).dot(Vector(normal)) < 0:
            corners = corners[::-1]
        indices = [self.point(corner, group) for corner in corners]
        if len(set(indices)) < len(indices):
            return
        # The picture lies flat on the face, seen along the axis that the face is most turned to.
        axis = max(range(3), key=lambda index: abs(normal[index]))
        first, second = [index for index in range(3) if index != axis]
        tile = material.get("tile_m", 1.0)
        uv = [turned((corner[first] / tile, corner[second] / tile), turn) for corner in corners]
        if material not in self.materials:
            self.materials.append(material)
        self.faces.append(indices)
        self.uvs.append([(u + offset[0], v + offset[1]) for u, v in uv])
        self.slots.append(self.materials.index(material))

    def box(self, material, x, y, z, skip=(), group=None):
        """The sides of a box, seen from outside. `skip` leaves out sides that nobody sees, such as "-z" for a box
        on the floor."""
        (x0, x1), (y0, y1), (z0, z1) = x, y, z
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
                self.face(corners, normal, material, group=group)

    def tube(self, material, start, end, radius, sides=8, caps=(True, True)):
        """A tube with flat ends from `start` to `end`, seen from outside."""
        start, end = Vector(start), Vector(end)
        axis = (end - start).normalized()
        first = axis.cross(Vector((0.0, 0.0, 1.0)))
        if first.length < 1e-6:
            first = axis.cross(Vector((1.0, 0.0, 0.0)))
        first.normalize()
        second = axis.cross(first)
        ring = [first * math.cos(2 * math.pi * k / sides) + second * math.sin(2 * math.pi * k / sides) for k in range(sides)]
        for k in range(sides):
            a, b = ring[k], ring[(k + 1) % sides]
            self.face([start + a * radius, start + b * radius, end + b * radius, end + a * radius], tuple((a + b).normalized()), material)
        for cap, at, facing in ((caps[0], start, -axis), (caps[1], end, axis)):
            if cap:
                self.face([at + offset * radius for offset in ring], tuple(facing), material)

    def make(self, hall, **properties):
        """Makes the object, with the coordinates of its pictures in "UVMap". A part whose light is baked also gets
        "Light", which bake.py fills, and the floor "Joints" for its joints. The website finds them in this order."""
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.points, [], self.faces)
        layers = [mesh.uv_layers.new(name="UVMap")]
        if self.baked:
            layers.append(mesh.uv_layers.new(name="Light"))
        for polygon, corners in zip(mesh.polygons, self.uvs):
            for loop, uv in zip(polygon.loop_indices, corners):
                for layer in layers:
                    layer.data[loop].uv = uv
        if self.joints:
            joints = mesh.uv_layers.new(name="Joints")
            for polygon in mesh.polygons:
                for loop, vertex in zip(polygon.loop_indices, polygon.vertices):
                    x, y, _ = mesh.vertices[vertex].co
                    joints.data[loop].uv = (x / SLAB[0], (y - COLUMNS[0]) / SLAB[1])
        for material in self.materials:
            mesh.materials.append(material)
        mesh.polygons.foreach_set("material_index", self.slots)
        mesh.update()
        return place(hall, self.name, mesh, (0.0, 0.0, 0.0), **properties)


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


def arch(left, right, spring, rise, segments):
    """The points of a flat arch from the right end over the top to the left end, without the two ends."""
    half, middle = (right - left) / 2, (left + right) / 2
    radius = (rise * rise + half * half) / (2 * rise)
    centre = spring + rise - radius
    start = math.atan2(spring - centre, half)
    end = math.pi - start
    return [
        (middle + radius * math.cos(angle), centre + radius * math.sin(angle))
        for angle in (start + (end - start) * step / segments for step in range(1, segments))
    ]


def opening(at, width, bottom, spring, rise=0.0, segments=10):
    """The edge of an opening in a wall, anticlockwise: a rectangle, or one with a flat arch on top."""
    left, right = at - width / 2, at + width / 2
    points = [(left, bottom), (right, bottom), (right, spring)]
    if rise > 0:
        points += arch(left, right, spring, rise, segments)
    points.append((left, spring))
    return points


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
    """A wall with openings, filled with triangles. Where an opening reaches the edge of the wall, as a door reaches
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


def reveal(part, wall, edge, start, end, sides, sill, group=None):
    """The sides of an opening from `start` to `end` metres into the wall, each seen from inside the opening. The
    side at the bottom, which faces up, is the sill."""
    edge = counter_clockwise(edge)
    for index, a in enumerate(edge):
        b = edge[(index + 1) % len(edge)]
        inward = Vector((-(b[1] - a[1]), b[0] - a[0])).normalized()
        corners = [wall.at(*a, start), wall.at(*b, start), wall.at(*b, end), wall.at(*a, end)]
        part.face(corners, tuple(wall.facing(inward)), sill if inward.y > 0.9 else sides, group=group)


def frame(part, material, wall, edge, depth, bars, width=0.05, thick=0.06, both=False):
    """The steel frame of a window or a door at `depth` metres into the wall: a band around its edge, and the bars
    that divide the glass, given as pairs of points on the wall. With `both`, it is seen from both sides, as the
    windows of the front are."""
    edge = counter_clockwise(edge)
    inner = inset(edge, width)
    near, far = depth - thick / 2, depth + thick / 2
    toward, away = tuple(wall.normal), tuple(-wall.normal)
    for index in range(len(edge)):
        a, b = edge[index], edge[(index + 1) % len(edge)]
        c, d = inner[(index + 1) % len(edge)], inner[index]
        part.face([wall.at(*a, near), wall.at(*b, near), wall.at(*c, near), wall.at(*d, near)], toward, material)
        if both:
            part.face([wall.at(*a, far), wall.at(*b, far), wall.at(*c, far), wall.at(*d, far)], away, material)
        inward = Vector((-(c[1] - d[1]), c[0] - d[0])).normalized()
        corners = [wall.at(*d, near), wall.at(*c, near), wall.at(*c, far), wall.at(*d, far)]
        part.face(corners, tuple(wall.facing(inward)), material)
    for a, b in bars:
        a, b = Vector(a), Vector(b)
        direction = (b - a).normalized()
        side = Vector((-direction.y, direction.x)) * (width * 0.4)
        corners = [a - side, b - side, b + side, a + side]
        part.face([wall.at(*corner, near) for corner in corners], toward, material)
        if both:
            part.face([wall.at(*corner, far) for corner in corners], away, material)
        for one, two, facing in ((a - side, b - side, -side), (a + side, b + side, side)):
            corners = [wall.at(*one, near), wall.at(*two, near), wall.at(*two, far), wall.at(*one, far)]
            part.face(corners, tuple(wall.facing(facing).normalized()), material)


def pane(part, material, wall, edge, depth, facing=1):
    """The glass of an opening at `depth` metres into the wall, seen from the side of the wall (1) or from the
    other side (-1)."""
    shapes = [[Vector((a, b, 0.0)) for a, b in edge]]
    for triangle in geometry.tessellate_polygon(shapes):
        part.face([wall.at(*edge[index], depth) for index in triangle], tuple(wall.normal * facing), material)


def top_of(edge, at):
    """How high the edge of an opening is at `at` along the wall: the highest point above it."""
    best = None
    for index, a in enumerate(edge):
        b = edge[(index + 1) % len(edge)]
        if (a[0] - at) * (b[0] - at) <= 0 and a[0] != b[0]:
            height = a[1] + (b[1] - a[1]) * (at - a[0]) / (b[0] - a[0])
            best = height if best is None else max(best, height)
    return best


def glazing(edge, across, pane_m, width=0.05):
    """The bars that divide the glass of an opening: `across` upright bars, and level bars every `pane_m` up to
    where its top begins to curve."""
    left = min(a for a, _ in edge) + width
    right = max(a for a, _ in edge) - width
    bottom = min(b for _, b in edge) + width
    spring = sorted(b for _, b in edge)[2] - width  # the lower end of the top
    bars = []
    for step in range(1, across + 1):
        at = left + (right - left) * step / (across + 1)
        bars.append(((at, bottom), (at, top_of(edge, at) - width)))
    count = max(1, round((spring - bottom) / pane_m))
    for step in range(1, count):
        height = bottom + (spring - bottom) * step / count
        bars.append(((left, height), (right, height)))
    return bars


def disc(material, centre, radius, normal, sides=12):
    """A flat round shape of its own, for the glow of a lamp."""
    part = Part("Light", baked=False)
    centre, normal = Vector(centre), Vector(normal).normalized()
    first = normal.cross(Vector((1.0, 0.0, 0.0)) if abs(normal.x) < 0.9 else Vector((0.0, 1.0, 0.0))).normalized()
    second = normal.cross(first)
    angles = [2 * math.pi * k / sides for k in range(sides)]
    part.face([centre + (first * math.cos(a) + second * math.sin(a)) * radius for a in angles], tuple(normal), material)
    return part


def plate(material, corners, normal):
    """A flat shape of its own with four corners, for the glow of a lamp."""
    part = Part("Light", baked=False)
    part.face(corners, normal, material)
    return part


def shade(part, outside, inside, centre, bottom_radius, top_radius, height, sides=12):
    """An enamel shade, open at the bottom, with one colour outside and another inside."""
    x, y, z = centre
    slope = (bottom_radius - top_radius) / height
    for k in range(sides):
        a0, a1 = 2 * math.pi * k / sides, 2 * math.pi * (k + 1) / sides
        low = [(x + bottom_radius * math.cos(a), y + bottom_radius * math.sin(a), z) for a in (a0, a1)]
        high = [(x + top_radius * math.cos(a), y + top_radius * math.sin(a), z + height) for a in (a1, a0)]
        middle = (a0 + a1) / 2
        out = Vector((math.cos(middle), math.sin(middle), slope)).normalized()
        part.face([*low, *high], tuple(out), outside)
        # Its own points: a face on the same points as another one would be lost in the export.
        part.face([*low, *high], tuple(-out), inside, group="inside")
    ring = [2 * math.pi * k / sides for k in range(sides)]
    part.face([(x + top_radius * math.cos(a), y + top_radius * math.sin(a), z + height) for a in ring], (0, 0, 1), outside)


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


def lamp(hall, name, kind, at, colour, watts, aim=(0.0, 0.0, -1.0), size=0.1, cone_deg=None, area=None, blend=0.3):
    """A real Blender lamp, which lights the hall while its light is baked. The export leaves it out."""
    light = bpy.data.lights.new(name, kind)
    light.color = linear(colour)
    light.energy = watts
    if kind == "SUN":
        light.angle = math.radians(size)
    else:
        light.shadow_soft_size = size
    if kind == "SPOT":
        light.spot_size = math.radians(cone_deg)
        light.spot_blend = blend  # how soft the edge of its light is
    if kind == "AREA":
        light.shape = "RECTANGLE"
        light.size, light.size_y = area
    thing = place(hall, name, light, at)
    # A lamp shines along its own -Z.
    thing.rotation_euler = (-Vector(aim)).to_track_quat("Z", "Y").to_euler()
    return thing


class Lamps:
    """The glowing shapes of the lamps, numbered from the doors when they are made."""

    def __init__(self):
        self.glows = []

    def add(self, part, brightness):
        self.glows.append((part, brightness))

    def make(self, hall):
        def middle(glow):
            points = glow[0].points
            return tuple(round(sum(p[axis] for p in points) / len(points), 3) for axis in (1, 0, 2))

        for number, (part, brightness) in enumerate(sorted(self.glows, key=middle), start=1):
            part.name = f"Light_{number:02d}"
            thing = part.make(hall, brightness=brightness)
            # Only a camera sees it. Its light is in the Blender lamp beside it.
            for ray in ("diffuse", "glossy", "transmission", "volume_scatter", "shadow"):
                setattr(thing, f"visible_{ray}", False)


# --- the parts of a factory -----------------------------------------------------------------------------------------


WINDOWS = ("arched", "straight", "high")


def side_windows(design, side):
    """The windows of one side wall, as edges on the wall (along it, up). Low windows leave out every stretch
    where a light wall will stand; a row under the ceiling runs above them."""
    windows = design["windows"]
    width, rise = windows["width_m"], windows.get("rise_m", 0.0)
    found = []
    for start, end in sections()[1:]:
        length = end - start
        if windows["kind"] == "high":
            count = max(1, round(length / windows["every_m"]))
        elif covered(side, start, end):
            continue
        else:
            count = 2 if length > 8 else 1
        for step in range(count):
            at = start + length * (step + 0.5) / count
            found.append(opening(at, width, windows["bottom_m"], windows["spring_m"], rise))
    return found


def front_openings(front):
    """The openings of the front wall, as edges on the wall (x, up): the doors first, then its windows."""
    door = front["door"]
    found = [opening(0.0, door["width_m"], 0.0, door["height_m"], door.get("rise_m", 0.0), 12)]
    for window in front.get("windows", []):
        for at in window["at_m"]:
            found.append(opening(at, window["width_m"], window["bottom_m"], window["spring_m"], window.get("rise_m", 0.0)))
    return found


def build_walls(design, materials, steel, panes, rng):
    """The brick walls inside: both side walls with their windows, the end wall, and the inside of the front."""
    height = design["height_m"]
    shell = Part("Hall_Shell")
    brick, sill = materials["brick"], materials["sill"]
    windows = design["windows"]

    for side in (1, -1):
        wall = Wall((side * HALF, 0.0, 0.0), (0.0, 1.0, 0.0), (-side, 0.0, 0.0))
        holes = side_windows(design, side)
        # Each stretch between two columns shows the bricks from another place of the photo. The column hides
        # where one ends and the next begins.
        for number, (start, end) in enumerate(sections()):
            inside = [hole for hole in holes if start < hole[0][0] < end]
            edge = [(start, 0.0), (end, 0.0), (end, height), (start, height)]
            group = ("wall", side, number)
            flat_wall(shell, brick, wall, edge, inside, (rng.random(), rng.random()), group)
            for hole in inside:
                reveal(shell, wall, hole, 0.0, WINDOW_IN, brick, sill, group)
        for hole in holes:
            bars = glazing(hole, windows["bars_across"], windows["pane_m"])
            frame(steel, materials["steel"], wall, hole, WINDOW_IN, bars)
            pane(panes, materials["glass"], wall, hole, WINDOW_IN + 0.01)

    strip = design.get("strip")

    def stepped():
        """The edge of the end wall or of the front's inside: higher where the raised strip of the roof meets it."""
        if strip is None:
            return [(-HALF, 0.0), (HALF, 0.0), (HALF, height), (-HALF, height)]
        half, top = strip["width_m"] / 2, height + strip["raise_m"]
        return [(-HALF, 0.0), (HALF, 0.0), (HALF, height), (half, height), (half, top), (-half, top), (-half, height), (-HALF, height)]

    end = Wall((0.0, LENGTH, 0.0), (1.0, 0.0, 0.0), (0.0, -1.0, 0.0))
    flat_wall(shell, brick, end, stepped(), [], (rng.random(), rng.random()))
    inside = Wall((0.0, 0.0, 0.0), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0))
    flat_wall(shell, brick, inside, stepped(), front_openings(design["front"]), (rng.random(), rng.random()))
    return shell


def build_steel(design, steel, material):
    """The steel columns along both walls and the beams across the hall, each an I-section. Only what can be seen
    is made: nothing against a wall, the floor or the ceiling."""
    height, beam = design["height_m"], design["beams"]
    top = height - beam.get("below_ceiling_m", 0.0)
    bottom = top - beam["depth_m"]
    flange = 0.13  # half the width of a beam's flange
    for y in COLUMNS:
        for side in (1, -1):
            face, back, wall = side * (HALF - 0.3), side * (HALF - 0.27), side * HALF
            # The flange that faces the hall, and the web between it and the wall.
            steel.box(material, sorted((face, back)), (y - 0.15, y + 0.15), (0.0, bottom), skip=("-z", "+z"))
            steel.box(material, sorted((back, wall)), (y - 0.012, y + 0.012), (0.0, bottom), skip=("-x", "+x", "-z", "+z"))
        steel.box(material, (-HALF, HALF), (y - flange, y + flange), (bottom, bottom + 0.03), skip=("-x", "+x", "+z"))
        steel.box(material, (-HALF, HALF), (y - 0.012, y + 0.012), (bottom + 0.03, top - 0.03), skip=("-x", "+x", "-z", "+z"))
        steel.box(material, (-HALF, HALF), (y - flange, y + flange), (top - 0.03, top), skip=("-x", "+x", "+z"))


def build_ceiling(design, materials, steel, panes):
    height = design["height_m"]
    part = Part("Hall_Ceiling")
    look = materials["ceiling"]
    strip = design.get("strip")
    # The ceiling between two beams is one piece, and the beam below hides where the next begins.
    for number, (y0, y1) in enumerate(sections()):
        group = ("ceiling", number)
        if strip is None:
            part.face([(-HALF, y0, height), (HALF, y0, height), (HALF, y1, height), (-HALF, y1, height)], (0, 0, -1), look, group=group)
        else:
            half, top = strip["width_m"] / 2, height + strip["raise_m"]
            for x0, x1 in ((-HALF, -half), (half, HALF)):
                part.face([(x0, y0, height), (x1, y0, height), (x1, y1, height), (x0, y1, height)], (0, 0, -1), look, group=group)
            part.face([(-half, y0, top), (half, y0, top), (half, y1, top), (-half, y1, top)], (0, 0, -1), look, group=group)
    if strip is not None:
        # Each side of the raised strip: a band of wall, a row of windows along the whole hall, and a band of wall.
        half, top = strip["width_m"] / 2, height + strip["raise_m"]
        low, high = height + strip["glass_from_m"], height + strip["glass_to_m"]
        for side in (1, -1):
            wall = Wall((side * half, 0.0, 0.0), (0.0, 1.0, 0.0), (-side, 0.0, 0.0))
            row = [(0.3, low), (LENGTH - 0.3, low), (LENGTH - 0.3, high), (0.3, high)]
            flat_wall(part, look, wall, [(0.0, height), (LENGTH, height), (LENGTH, top), (0.0, top)], [row])
            reveal(part, wall, row, 0.0, 0.15, look, look)
            count = round((LENGTH - 0.6) / strip["mullions_every_m"])
            bars = [((0.3 + (LENGTH - 0.6) * k / count, low), (0.3 + (LENGTH - 0.6) * k / count, high)) for k in range(1, count)]
            frame(steel, materials["steel"], wall, row, 0.15, bars)
            pane(panes, materials["glass"], wall, row, 0.16)
    joists = design["ceiling"].get("joists")
    if joists:
        # Wooden joists along the hall, under the boards of the ceiling and on the steel beams.
        count = round(WIDTH / joists["every_m"])
        for k in range(1, count):
            x = -HALF + WIDTH * k / count
            for number, (y0, y1) in enumerate(sections()):
                part.box(look, (x - 0.06, x + 0.06), (y0, y1), (height - joists["depth_m"], height), skip=("-y", "+y", "+z"), group=("joist", k, number))
    return part


def build_floor(design, materials, rng):
    """The concrete floor of the room and of the doorway, in slabs. Each slab shows the photo of concrete from
    another place and turned another way, so that no pattern repeats. The joints hide where a slab ends."""
    floor = Part("Floor", joints=True)
    look = materials["floor"]
    front = design["front"]
    xs = [-HALF + SLAB[0] * k for k in range(round(WIDTH / SLAB[0]) + 1)]
    ys = [0.0, *[COLUMNS[0] + SLAB[1] * k for k in range(round((LENGTH - COLUMNS[0]) / SLAB[1]) + 1)]]
    for row, (y0, y1) in enumerate(zip(ys, ys[1:])):
        for x0, x1 in zip(xs, xs[1:]):
            corners = [(x0, y0, 0.0), (x1, y0, 0.0), (x1, y1, 0.0), (x0, y1, 0.0)]
            floor.face(corners, (0, 0, 1), look, (rng.random(), rng.random()), rng.randrange(4), group=row // 3)
    half, depth = front["door"]["width_m"] / 2, front["depth_m"]
    corners = [(-half, -depth, 0.0), (half, -depth, 0.0), (half, 0.0, 0.0), (-half, 0.0, 0.0)]
    floor.face(corners, (0, 0, 1), look, (rng.random(), rng.random()), group=0)
    return floor


def build_ground(design, materials):
    """The asphalt around the hall: near the front, whose light is baked finely, and the rest."""
    look = materials["ground"]
    front = design["front"]
    half, depth = front["width_m"] / 2, front["depth_m"]
    side, before, behind = GROUND
    near_side, near_before = NEAR
    outer = HALF + SIDE_WALL
    up = (0, 0, 1)

    def flat(part, x0, x1, y0, y1):
        part.face([(x0, y0, 0.0), (x1, y0, 0.0), (x1, y1, 0.0), (x0, y1, 0.0)], up, look)

    near = Part("Ground")
    flat(near, -near_side, near_side, -near_before, -depth)
    flat(near, -near_side, -half, -depth, 0.0)
    flat(near, half, near_side, -depth, 0.0)
    far = Part("Ground_Far")
    flat(far, -side, side, -before, -near_before)
    flat(far, -side, -near_side, -near_before, behind)
    flat(far, near_side, side, -near_before, behind)
    flat(far, -near_side, -outer, 0.0, behind)
    flat(far, outer, near_side, 0.0, behind)
    flat(far, -outer, outer, LENGTH + SIDE_WALL, behind)
    return near, far


def build_front(hall, design, materials, steel, shades, panes, lamps, rng):
    """The front outside: the brick wall with its openings, what stands out of it, its top, the doors, the windows
    of the front, and the lamps that light it at night."""
    front = design["front"]
    depth, half, top = front["depth_m"], front["width_m"] / 2, front["height_m"]
    outside = Part("Hall_Outside")
    brick, sill = materials["brick"], materials["sill"]
    face = Wall((0.0, -depth, 0.0), (1.0, 0.0, 0.0), (0.0, -1.0, 0.0))
    inside = Wall((0.0, 0.0, 0.0), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0))
    holes = front_openings(front)
    flat_wall(outside, brick, face, [(-half, 0.0), (half, 0.0), (half, top), (-half, top)], holes, (rng.random(), rng.random()))
    crown = build_relief(outside, front, brick, sill)
    for x, normal in ((-half, (-1, 0, 0)), (half, (1, 0, 0))):
        outside.face([(x, -depth, 0.0), (x, 0.0, 0.0), (x, 0.0, top), (x, -depth, top)], normal, brick)
    strip = design.get("strip")
    if strip:
        # The end of the raised strip of the roof, which shows above the front.
        width = strip["width_m"] / 2 + 0.3
        rise = design["height_m"] + strip["raise_m"] + 0.5
        if "cornice" in front:
            # Only its outside, with a stone top: from the hall, the front wall behind it shows.
            outside.box(brick, (-width, width), (-0.3, 0.0), (crown, rise), skip=("+y", "-z"))
            outside.box(sill, (-width - 0.08, width + 0.08), (-0.38, 0.0), (rise, rise + 0.15), skip=("+y",))
        else:
            outside.box(brick, (-width, width), (-0.3, 0.3), (crown, rise))

    # Each opening goes through the wall, with brick on its sides, inside and out. Doors and windows stand in
    # the middle of the wall.
    middle = depth / 2
    windows = [window for window in front.get("windows", []) for _ in window["at_m"]]
    for hole, window in zip(holes, [None, *windows]):
        reveal(outside, face, hole, 0.0, middle, brick, sill)
        reveal(outside, inside, hole, 0.0, middle, brick, sill)
        if window is not None:
            bars = glazing(hole, window["bars_across"], window["pane_m"])
            frame(steel, materials["steel"], face, hole, middle, bars, both=True)
            # Seen from outside, a lit window glows, or its clear glass shows the lit hall; seen from inside, it is
            # clear glass.
            pane(panes, materials["lit" if "lit" in front else "glass"], face, hole, middle - 0.005)
            pane(panes, materials["glass"], inside, hole, middle - 0.005)

    build_doors(hall, design, materials, steel, panes, holes[0])
    build_front_lamps(hall, design, materials, steel, shades, lamps)
    return outside


def build_relief(outside, front, brick, sill):
    """What stands out of the front: a band of brick below its top and, if the design asks for them, piers of brick
    on stone bases, a stone base along its foot, a stone lintel over the doors, stone sills and lintels at its
    windows and a stone cornice on top. Without a cornice, the top is a plain course of brick. Gives back how high
    the front reaches."""
    depth, half, top = front["depth_m"], front["width_m"] / 2, front["height_m"]
    piers, plinth, cornice, door = front.get("piers"), front.get("plinth"), front.get("cornice"), front["door"]
    base, spread = (plinth["height_m"], plinth["out_m"]) if plinth else (0.0, 0.0)
    # Between piers the band runs from corner to corner, and its ends lie in the corner piers. Without them, it
    # stands out of the corners too.
    reach, ends = (half, ("-x", "+x")) if piers else (half + 0.1, ())
    band = front["band_m"]
    outside.box(brick, (-reach, reach), (-depth - 0.1, -depth), (band, band + 0.35), skip=("+y", *ends))

    # What the base along the foot runs between: the doors, and the stone base of each pier.
    blocks = [(-door["width_m"] / 2, door["width_m"] / 2, False)]
    if piers:
        width, out = piers["width_m"], piers["out_m"]
        for at in piers["at_m"]:
            left, right = at - width / 2, at + width / 2
            outside.box(brick, (left, right), (-depth - out, -depth), (base, top), skip=("+y", "-z", "+z"))
            if plinth:
                outside.box(sill, (left - spread, right + spread), (-depth - out - spread, -depth), (0.0, base), skip=("+y", "-z"))
            blocks.append((left - spread, right + spread, True))
    if plinth:
        start, against_pier = -half, False
        for left, right, pier in sorted(blocks) + [(half, half, False)]:
            if left - start > 0.01:
                # Its end hides in the base of a pier, and shows at a corner and beside the doors.
                hidden = ("-x",) * against_pier + ("+x",) * pier
                outside.box(sill, (start, left), (-depth - spread, -depth), (0.0, base), skip=("+y", "-z", *hidden))
            if right > start:
                start, against_pier = right, pier

    if "lintel_m" in door:
        reach = door["width_m"] / 2 + 0.25
        outside.box(sill, (-reach, reach), (-depth - 0.05, -depth), (door["height_m"], door["height_m"] + door["lintel_m"]), skip=("+y",))
    for window in front.get("windows", []):
        for at in window["at_m"]:
            left, right = at - window["width_m"] / 2, at + window["width_m"] / 2
            if "sill_m" in window:
                bottom = window["bottom_m"]
                outside.box(sill, (left - 0.08, right + 0.08), (-depth - 0.07, -depth), (bottom - window["sill_m"], bottom), skip=("+y",))
            if "lintel_m" in window:
                spring = window["spring_m"] + window.get("rise_m", 0.0)
                outside.box(sill, (left - 0.15, right + 0.15), (-depth - 0.03, -depth), (spring, spring + window["lintel_m"]), skip=("+y",))

    if not cornice:
        outside.box(brick, (-half - 0.05, half + 0.05), (-depth - 0.05, 0.0), (top, top + 0.2))
        return top + 0.2
    # Courses of stone, each standing further out than the one below it, which hides the top of that one. From the
    # hall nothing of them shows.
    crown = top
    for index, (height, out) in enumerate(cornice["courses"]):
        under_next = ("+z",) if index < len(cornice["courses"]) - 1 else ()
        outside.box(sill, (-half - out, half + out), (-depth - out, 0.0), (crown, crown + height), skip=("+y", *under_next))
        crown += height
    return crown


def build_doors(hall, design, materials, steel, panes, hole):
    """The doors: leaves of steel and glass, each with its point at its outer edge, where milestone 9 turns it
    open. Above them, glass fills the top of the opening."""
    front = design["front"]
    door, depth = front["door"], front["depth_m"]
    count, width, tall = door["leaves"], door["width_m"], door["height_m"]
    leaf, rail = width / count, 0.08
    for number in range(1, count + 1):
        left = -width / 2 + (number - 1) * leaf
        hinge = left if number <= count / 2 else left + leaf
        part = Part(f"Door_{number:02d}", baked=False)
        x0, x1 = left - hinge + 0.005, left + leaf - hinge - 0.005
        for x, z in (((x0, x0 + rail), (0.0, tall)), ((x1 - rail, x1), (0.0, tall)), ((x0, x1), (0.0, rail * 1.5)), ((x0, x1), (tall - rail, tall))):
            part.box(materials["steel"], x, (-0.03, 0.03), z, skip=("-z",))
        for k in range(1, door.get("rails", 0) + 1):
            z = tall * k / (door["rails"] + 1)
            part.box(materials["steel"], (x0 + rail, x1 - rail), (-0.025, 0.025), (z - rail / 3, z + rail / 3))
        corners = [(x0 + rail, 0.0, rail * 1.5), (x1 - rail, 0.0, rail * 1.5), (x1 - rail, 0.0, tall - rail), (x0 + rail, 0.0, tall - rail)]
        part.face(corners, (0, -1, 0), materials["glass"])
        part.face(corners, (0, 1, 0), materials["glass"], group="inside")
        part.make(hall).location = (hinge, -depth / 2, 0.0)
    if door.get("rise_m", 0.0) > 0:
        # The fixed glass in the arch above the doors, with bars that fan out from the middle.
        face = Wall((0.0, -depth, 0.0), (1.0, 0.0, 0.0), (0.0, -1.0, 0.0))
        inside = Wall((0.0, 0.0, 0.0), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0))
        above = [point for point in hole if point[1] > tall + 1e-6]
        above = counter_clockwise([(-width / 2, tall), (width / 2, tall), *above])
        above = sorted(above, key=lambda point: math.atan2(point[1] - tall, point[0]))
        rays = [((0.0, tall), (at, top_of(hole, at) - 0.05)) for at in (-width / 4, 0.0, width / 4)]
        frame(steel, materials["steel"], face, above, depth / 2, rays, both=True)
        pane(panes, materials["glass"], face, above, depth / 2 - 0.005)
        pane(panes, materials["glass"], inside, above, depth / 2 - 0.005)


def build_front_lamps(hall, design, materials, wires, shades, lamps):
    """The lamps on the front, which light it and the ground before it at night: one kind, or a list of kinds."""
    front = design["front"]
    depth = front["depth_m"]
    specs = front["lamps"] if isinstance(front["lamps"], list) else [front["lamps"]]
    glow = materials["lamp"]
    places = [(spec, at) for spec in specs for at in spec["at_m"]]
    for index, (spec, at) in enumerate(places, start=1):
        kind = spec["kind"]
        name = f"Front_Lamp_{index:02d}"
        if kind == "gooseneck":
            z, out = spec["height_m"], spec["out_m"]
            # An arm from the wall that bends forwards and down to the shade.
            arm = [(at, -depth, z + 0.6), (at, -depth - out * 0.6, z + 0.6), (at, -depth - out, z + 0.4), (at, -depth - out, z + 0.25)]
            for a, b in zip(arm, arm[1:]):
                wires.tube(materials["steel"], a, b, 0.025, 6)
            shade(shades, materials["shade"], materials["shade_inside"], (at, -depth - out, z), 0.24, 0.05, 0.25)
            lamps.add(disc(glow, (at, -depth - out, z + 0.03), 0.21, (0, 0, -1)), spec["brightness"])
            lamp(hall, name, "SPOT", (at, -depth - out, z + 0.12), spec["light"], spec["watts"], cone_deg=spec["cone_deg"], size=0.05)
        elif kind == "uplight":
            y = -depth - spec["out_m"]
            shades.box(materials["shade"], (at - 0.12, at + 0.12), (y - 0.12, y + 0.12), (0.0, 0.08), skip=("-z",))
            corners = [(at - 0.08, y - 0.08, 0.081), (at + 0.08, y - 0.08, 0.081), (at + 0.08, y + 0.08, 0.081), (at - 0.08, y + 0.08, 0.081)]
            lamps.add(plate(glow, corners, (0, 0, 1)), spec["brightness"])
            aim = tuple(spec.get("aim", (0.0, 0.3, 1.0)))  # up, and a little towards the wall
            lamp(hall, name, "SPOT", (at, y, 0.1), spec["light"], spec["watts"], aim=aim, cone_deg=spec["cone_deg"], size=0.05)
        elif kind == "flood":
            # A floodlight on the ground before the front, aimed across the middle at a point of the front: two of
            # them light all of it crosswise, and each pier casts a shadow to the side. Its beam is tilted up by half
            # its width, so that its lower edge runs along the ground: a lamp on the ground must not light a streak
            # of asphalt beside it.
            y = -depth - spec["out_m"]
            mouth = Vector((at, y + 0.16, 0.2))
            across = (Vector((-math.copysign(spec["across_m"], at), -depth, mouth.z)) - mouth).normalized()
            tilt = math.radians(spec["cone_deg"] / 2)
            aim = (across * math.cos(tilt) + Vector((0.0, 0.0, math.sin(tilt)))).normalized()
            shades.box(materials["shade"], (at - 0.2, at + 0.2), (y - 0.15, y + 0.15), (0.0, 0.32), skip=("-z",))
            face = [(at - 0.16, y + 0.151, 0.04), (at + 0.16, y + 0.151, 0.04), (at + 0.16, y + 0.151, 0.28), (at - 0.16, y + 0.151, 0.28)]
            lamps.add(plate(glow, face, (0, 1, 0)), spec["brightness"])
            lamp(hall, name, "SPOT", tuple(mouth + aim * 0.05), spec["light"], spec["watts"], aim=tuple(aim), cone_deg=spec["cone_deg"], size=0.15, blend=spec.get("blend", 0.6))
        elif kind == "downlights":
            z, out = spec["height_m"], spec["out_m"]
            wires.box(materials["steel"], (at - 0.02, at + 0.02), (-depth - out, -depth), (z + 0.1, z + 0.14), skip=("+y",))
            shades.tube(materials["shade"], (at, -depth - out, z + 0.16), (at, -depth - out, z - 0.1), 0.09, 10, caps=(True, False))
            lamps.add(disc(glow, (at, -depth - out, z - 0.09), 0.08, (0, 0, -1), 10), spec["brightness"])
            lamp(hall, name, "SPOT", (at, -depth - out, z - 0.12), spec["light"], spec["watts"], aim=(0.0, -0.15, -1.0), cone_deg=spec["cone_deg"], size=0.04)
        else:
            raise ValueError(f'The front asks for lamps of the kind "{kind}", and hall.py knows only gooseneck, uplight, flood and downlights.')


def pendants(hall, design, materials, wires, shades, lamps):
    """Enamel lamps that hang from the ceiling in rows above the cars, higher than the camera ever rises."""
    spec, height, beam = design["lamps"], design["height_m"], design["beams"]
    under = height - beam.get("below_ceiling_m", 0.0) - beam["depth_m"]
    count = int((LENGTH - spec["first_m"] - 1) // spec["every_m"]) + 1
    bottom, radius = spec["bottom_m"], spec["radius_m"]
    for row in spec["rows_m"]:
        for k in range(count):
            y = spec["first_m"] + spec["every_m"] * k
            shade(shades, materials["shade"], materials["shade_inside"], (row, y, bottom), radius, 0.07, 0.3)
            wires.tube(materials["steel"], (row, y, bottom + 0.3), (row, y, bottom + 0.45), 0.035, 6)
            top = under if any(abs(y - column) < 0.2 for column in COLUMNS) else height
            wires.tube(materials["steel"], (row, y, bottom + 0.45), (row, y, top), 0.008, 4, caps=(False, False))
            lamps.add(disc(materials["lamp"], (row, y, bottom + 0.05), radius - 0.03, (0, 0, -1)), spec["brightness"])
            lamp(hall, f"Lamp_{row:+.1f}_{y:04.1f}", "SPOT", (row, y, bottom + 0.15), spec["light"], spec["watts"], cone_deg=spec["cone_deg"], size=0.06)


def lines(hall, design, materials, wires, shades, lamps):
    """Long lamps in two lines along the hall, hanging below the edges of the raised strip."""
    spec, height = design["lamps"], design["height_m"]
    length, gap, z = spec["length_m"], spec["gap_m"], spec["bottom_m"]
    count = int((LENGTH - 2 * spec["first_m"] + gap) // (length + gap))
    first = (LENGTH - count * length - (count - 1) * gap) / 2
    for row in spec["rows_m"]:
        for k in range(count):
            y0 = first + k * (length + gap)
            y1 = y0 + length
            shades.box(materials["shade"], (row - 0.09, row + 0.09), (y0, y1), (z, z + 0.1))
            for y in (y0 + 0.3, y1 - 0.3):
                wires.tube(materials["steel"], (row, y, z + 0.1), (row, y, height), 0.006, 4, caps=(False, False))
            corners = [(row - 0.07, y0 + 0.03, z - 0.002), (row + 0.07, y0 + 0.03, z - 0.002), (row + 0.07, y1 - 0.03, z - 0.002), (row - 0.07, y1 - 0.03, z - 0.002)]
            lamps.add(plate(materials["lamp"], corners, (0, 0, -1)), spec["brightness"])
            lamp(hall, f"Lamp_{row:+.1f}_{y0:04.1f}", "AREA", (row, (y0 + y1) / 2, z - 0.01), spec["light"], spec["watts"], area=(0.14, length - 0.06))


def spots(hall, design, materials, wires, shades, lamps):
    """Two spotlights on the beams for each car, aimed at it, and a small lamp on every column along the walk."""
    spec, height, beam = design["lamps"], design["height_m"], design["beams"]
    under = height - beam.get("below_ceiling_m", 0.0) - beam["depth_m"]
    for x, y, side in bays():
        for beam_y in (y - 5.0, y + 5.0):
            at = Vector((x - side * spec["inwards_m"], beam_y, under - 0.15))
            aim = (Vector((x, y, spec["aim_height_m"])) - at).normalized()
            end = at + aim * 0.32
            wires.box(materials["steel"], (at.x - 0.02, at.x + 0.02), (beam_y - 0.02, beam_y + 0.02), (under - 0.15, under))
            shades.tube(materials["shade"], at, end, 0.11, 10, caps=(True, False))
            lamps.add(disc(materials["lamp"], end - aim * 0.02, 0.09, tuple(aim), 10), spec["brightness"])
            lamp(hall, f"Spot_{beam_y:04.1f}_{x:+.1f}", "SPOT", tuple(end + aim * 0.02), spec["light"], spec["watts"], aim=tuple(aim), cone_deg=spec["cone_deg"], size=0.08, blend=spec.get("blend", 0.3))
    wall = spec["wall"]
    for y in COLUMNS:
        for side in (1, -1):
            x, z = side * (HALF - 0.42), wall["height_m"]
            shades.box(materials["shade"], (x - 0.12, x + 0.12), (y - 0.16, y + 0.16), (z - 0.11, z + 0.11))
            face = x - side * 0.121
            corners = [(face, y - 0.12, z - 0.07), (face, y + 0.12, z - 0.07), (face, y + 0.12, z + 0.07), (face, y - 0.12, z + 0.07)]
            lamps.add(plate(materials["lamp"], corners, (-side, 0, 0)), wall["brightness"])
            lamp(hall, f"Wall_Lamp_{y:04.1f}_{side:+d}", "POINT", (x - side * 0.25, y, z), wall["light"], wall["watts"], size=0.05)


LAMPS = {"pendants": pendants, "lines": lines, "spots": spots}


def build_crane(design, materials):
    """An overhead crane across the hall, on rails along both walls."""
    spec = design["crane"]
    crane = Part("Crane", baked=False)
    yellow, steel = materials["crane"], materials["steel"]
    z, y = spec["height_m"], spec["at_m"]
    for side in (1, -1):
        x = side * (HALF - 0.5)
        crane.box(steel, (x - 0.15, x + 0.15), (0.3, LENGTH - 0.3), (z - 0.5, z - 0.05), skip=("-y", "+y"))
        for column in COLUMNS:
            crane.box(steel, (x - 0.15, x + 0.15), (column - 0.1, column + 0.1), (z - 1.1, z - 0.5), skip=("+z",))
        crane.box(yellow, (x - 0.35, x + 0.35), (y - 1.6, y + 1.6), (z - 0.05, z + 0.55))
    for offset in (-0.55, 0.55):
        crane.box(yellow, (-HALF + 0.85, HALF - 0.85), (y + offset - 0.3, y + offset + 0.3), (z + 0.05, z + 0.95))
    trolley, hook = spec["trolley_m"], spec["hook_m"]
    crane.box(yellow, (trolley - 0.8, trolley + 0.8), (y - 1.0, y + 1.0), (z + 0.95, z + 1.5))
    crane.box(steel, (trolley - 0.02, trolley + 0.02), (y - 0.02, y + 0.02), (hook + 0.4, z + 0.95))
    crane.box(yellow, (trolley - 0.2, trolley + 0.2), (y - 0.12, y + 0.12), (hook, hook + 0.4))
    return crane


def sky_colour(stops, elevation):
    """The colour of the sky at an elevation in degrees, between the two stops around it, mixed as light mixes."""
    below = max((stop for stop in stops if stop[0] <= elevation), key=lambda stop: stop[0], default=stops[0])
    above = min((stop for stop in stops if stop[0] >= elevation), key=lambda stop: stop[0], default=stops[-1])
    share = 0.0 if above[0] == below[0] else (elevation - below[0]) / (above[0] - below[0])
    return [a + (b - a) * share for a, b in zip(linear(below[1]), linear(above[1]))]


def build_sky(hall, sky):
    """The night sky that the website shows: a dome around the hall and its ground, with the colours of the design
    from below the horizon up to the top, one at each of its corners. Between them the colours change smoothly,
    without the steps that a picture of 8 bits shows in a sky this dark. The camera alone sees it, so the light that
    is baked comes from the world behind it, as before. It glows by itself, and the export marks it as such
    (KHR_materials_unlit): on the website no light falls on it."""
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

    # A ring of corners at the foot of the dome, at each colour of the design and at 60°, where the dome would grow
    # too flat without one; between two rings the colours of the design change evenly, as on the dome.
    stops = [elevation for elevation, _ in sky["colours"] if lowest < elevation < 90.0]
    rings = sorted({lowest, *stops, 60.0, 90.0})
    sides = 48
    points, shades, faces = [], [], []

    def point(elevation, step):
        a, b = math.radians(elevation), 2 * math.pi * step / sides
        points.append((radius * math.cos(a) * math.cos(b), middle + radius * math.cos(a) * math.sin(b), radius * math.sin(a)))
        shades.append((*sky_colour(sky["colours"], elevation), 1.0))
        return len(points) - 1

    grid = [[point(elevation, step) for step in range(sides)] for elevation in rings[:-1]]
    top = point(90.0, 0)
    for k in range(len(rings) - 1):
        for step in range(sides):
            # Seen from inside: the corners run anticlockwise for somebody in the middle of the dome.
            if k == len(rings) - 2:
                faces.append((grid[k][step], top, grid[k][(step + 1) % sides]))
            else:
                faces.append((grid[k][step], grid[k + 1][step], grid[k + 1][(step + 1) % sides], grid[k][(step + 1) % sides]))
    mesh = bpy.data.meshes.new("Sky")
    mesh.from_pydata(points, [], faces)
    layer = mesh.color_attributes.new("Sky", "FLOAT_COLOR", "POINT")
    layer.data.foreach_set("color", [value for shade in shades for value in shade])
    mesh.materials.append(made)
    mesh.update()
    thing = place(hall, "Sky", mesh, (0.0, 0.0, 0.0))
    for ray in ("diffuse", "glossy", "transmission", "volume_scatter", "shadow"):
        setattr(thing, f"visible_{ray}", False)


def build_night(hall, design):
    """The night: a sky, and faint cool moonlight through the windows. A sky with colours from the horizon up is a
    dome that the website shows; a sky of one colour only lights the hall while its light is baked."""
    sky = design["sky"]
    world = bpy.data.worlds.get("Night") or bpy.data.worlds.new("Night")
    lighting = sky if isinstance(sky, str) else sky["light"]
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (*linear(lighting), 1.0)
    bpy.context.scene.world = world
    if not isinstance(sky, str):
        build_sky(hall, sky)
    moon = design["moon"]
    elevation, heading = math.radians(moon["elevation_deg"]), math.radians(moon["from_deg"])
    towards = Vector((math.cos(elevation) * math.sin(heading), math.cos(elevation) * math.cos(heading), math.sin(elevation)))
    lamp(hall, "Moon", "SUN", (0.0, 0.0, 30.0), moon["colour"], moon["strength"], aim=tuple(-towards), size=1.0)


def build(design, folder):
    """Builds the hall of a design. Its pictures are saved into `folder`, next to its Blender file."""
    for name, kinds in (("lamps", LAMPS), ("windows", WINDOWS)):
        if design[name]["kind"] not in kinds:
            raise ValueError(
                f'The design asks for {name} of the kind "{design[name]["kind"]}", and hall.py knows only '
                f"{', '.join(kinds)}."
            )
    remove_old_hall()
    hall = bpy.data.collections.new(COLLECTION)
    bpy.context.scene.collection.children.link(hall)
    rng = random.Random(SEED)
    os.makedirs(folder, exist_ok=True)

    walls, floor, ground = design["walls"], design["floor"], design["ground"]
    lit = design["front"].get("lit", {"colour": "#FFFFFF", "strength": 0.0})  # the glow of the front's windows
    materials = {
        "brick": textured("Hall_Brick", surface_picture("brick", folder, walls), walls["width_m"]),
        "floor": with_joints(
            textured("Hall_Floor", surface_picture("floor", folder, floor), floor["width_m"]),
            joints_picture("joints", folder),
        ),
        "ground": textured("Hall_Ground", surface_picture("ground", folder, ground), ground["width_m"]),
        "sill": plain("Hall_Sill", design["sills"]["colour"]),
        "steel": plain("Hall_Steel", design["steel"]["colour"], 0.5),
        "ceiling": plain("Hall_Ceiling", design["ceiling"]["colour"]),
        "shade": plain("Hall_Shade", design["lamps"]["shade"], 0.35),
        "shade_inside": plain("Hall_Shade_Inside", design["lamps"]["inside"], 0.35),
        "glass": glass("Hall_Glass", design["glass"]),
        "lit": glowing("Hall_Lit_Window", lit["colour"], lit["strength"]),
        "lamp": glowing("Hall_Lamp", "#FFFFFF", 3.0),
    }
    if "crane" in design:
        materials["crane"] = plain("Hall_Crane", design["crane"]["colour"], 0.5)

    steel = Part("Hall_Steelwork", baked=False)
    wires = steel  # cables and arms are steel too
    shades = Part("Hall_Lamps", baked=False)
    panes = Part("Hall_Windows", baked=False)
    lamps = Lamps()

    build_walls(design, materials, steel, panes, rng).make(hall)
    build_steel(design, steel, materials["steel"])
    build_ceiling(design, materials, steel, panes).make(hall)
    build_floor(design, materials, rng).make(hall)
    for part in build_ground(design, materials):
        part.make(hall)
    build_front(hall, design, materials, steel, shades, panes, lamps, rng).make(hall)
    LAMPS[design["lamps"]["kind"]](hall, design, materials, wires, shades, lamps)
    if "crane" in design:
        build_crane(design, materials).make(hall)
    for part in (steel, shades, panes):
        part.make(hall)
    lamps.make(hall)
    build_night(hall, design)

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
    return hall


if __name__ == "__main__":
    arguments = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    if len(arguments) != 2:
        raise RuntimeError(
            "Give a design file and the Blender file to make, for example: -- "
            "assets/blender/halls/red-brick.json assets/source/hall/designs/red-brick/work.blend"
        )
    # A new file comes with a cube, a camera and a lamp. The hall's file starts empty.
    bpy.ops.wm.read_factory_settings(use_empty=True)
    target = os.path.abspath(arguments[1])
    build(read_design(arguments[0]), os.path.dirname(target))
    bpy.ops.wm.save_as_mainfile(filepath=target)
    print(f"Saved {target}")
