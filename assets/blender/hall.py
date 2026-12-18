"""Builds a hall from a design file in assets/blender/halls/ (milestone 4 of PLAN.md and docs/hall-brief.md).

From a terminal it makes the hall's Blender file from nothing:

    blender --background --python-exit-code 1 --python assets/blender/hall.py -- assets/blender/halls/grey.json assets/source/hall/designs/grey/work.blend

assets/pipeline/build-designs.mjs does that for every design, and makes their files for the website too. The
script replaces the collection "Hall", so running it twice gives the same hall, not two halls.

Every design keeps what section 3.3 fixes, and that is written here: a room of 16 by 68 m, five places for
cars, a point behind each car and the points of the camera. The design file says the rest: the height, the
colours, the lamps and the front. The website lights the hall with one picture of its lamps, and that light is
the same everywhere. So a pool of light under a lamp is a shape of its own on the floor, which the website
paints.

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
import sys

import bpy

COLLECTION = "Hall"

# What every design keeps (section 3.3 of PLAN.md). All measures in metres.
WIDTH, LENGTH = 16.0, 68.0
HALF = WIDTH / 2
THICK = 0.3  # of the walls and the roof, which only the outside of the hall shows

BAY_COUNT, BAY_FIRST, BAY_EVERY, BAY_FROM_MIDDLE = 5, 18.0, 10.0, 3.5
LIGHT_WALL = (8.8, 4.7)  # width, height
LIGHT_WALL_BEFORE_WALL = 0.35

EYE = 1.9  # the camera in the hall
BEFORE_CAR = 12.0

# Two faces at the same place flicker, so a lamp hangs a little below the ceiling and a pool of light lies a
# little above the floor.
BELOW_CEILING = 0.02
ABOVE_FLOOR = 0.01
GLASS = 0.04  # how thick a glass door is
FRAME_DEPTH = 0.24  # how deep a door frame is
GROUND = (80.0, 80.0, 160.0)  # how far the ground reaches: to each side, before the doors, behind them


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


def field(lamps, height):
    """The whole ceiling is one glowing field, `in_from_walls_m` in from the walls, in pieces along the hall."""
    inset, piece, gap = lamps["in_from_walls_m"], lamps["piece_m"], lamps["gap_m"]
    run = LENGTH - 2 * inset
    count = int((run + gap) // (piece + gap))
    first = inset + (run - count * piece - (count - 1) * gap) / 2
    pieces = []
    for index in range(count):
        start = first + index * (piece + gap)
        pieces.append((-HALF + inset, HALF - inset, start, start + piece))
    return pieces, [], 0.0


def skylights(lamps, height):
    """A skylight above each car, and small ones every few metres along the middle. Each is a well in the
    ceiling whose top glows."""
    along, across = lamps["over_cars_m"]
    small, every = lamps["small_m"], lamps["small_every_m"]
    wells = [(x - across / 2, x + across / 2, y - along / 2, y + along / 2) for x, y, _ in bays()]
    for index in range(1, int(round(LENGTH / every))):
        y = index * every
        wells.append((-small / 2, small / 2, y - small / 2, y + small / 2))
    return wells, wells, lamps["depth_m"]


def panels(lamps, height):
    """A glowing panel above each car, and none above the walk between them."""
    along, across = lamps["over_cars_m"]
    return [(x - across / 2, x + across / 2, y - along / 2, y + along / 2) for x, y, _ in bays()], [], 0.0


# Each kind of lamp gives its lamps (x from, x to, y from, y to), the holes they need in the ceiling, and how
# deep those holes are.
LAMPS = {"field": field, "skylights": skylights, "panels": panels}


def linear(colour):
    """A colour like "#F2F1EE", as Blender wants it: without the brightening that a screen adds (sRGB)."""

    def channel(text):
        value = int(text, 16) / 255
        return value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4

    return tuple(channel(colour[index : index + 2]) for index in (1, 3, 5))


class Shape:
    """The flat faces of one part, gathered before the part is made. Each face has corners of its own."""

    def __init__(self):
        self.points, self.faces, self.uvs = [], [], []

    def face(self, corners, normal, uv=None):
        """Adds a face, its corners in the order that shows it from the side its `normal` points to. Blender,
        and later the website, draw a face only from the side on which its corners run anticlockwise."""
        a, b, c = corners[:3]
        u = [b[axis] - a[axis] for axis in range(3)]
        v = [c[axis] - a[axis] for axis in range(3)]
        own = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
        order = list(range(len(corners)))
        if sum(own[axis] * normal[axis] for axis in range(3)) < 0:
            order.reverse()
        first = len(self.points)
        self.points += [corners[index] for index in order]
        self.faces.append(tuple(range(first, first + len(corners))))
        if uv is not None:
            self.uvs.append([uv[index] for index in order])

    def rectangle(self, axis, at, first, second, facing, uv=False):
        """A rectangle where the coordinate `axis` (0 is X, 1 is Y, 2 is Z) is `at`. It reaches from `first[0]`
        to `first[1]` on the next of the other two axes in the order X, Y, Z, and over `second` on the last.
        It is seen from the side `facing` (1 or -1) of `axis`. With `uv`, a picture covers it once."""
        a, b = [other for other in range(3) if other != axis]
        corners = []
        for u, v in ((first[0], second[0]), (first[1], second[0]), (first[1], second[1]), (first[0], second[1])):
            point = [0.0, 0.0, 0.0]
            point[axis], point[a], point[b] = at, u, v
            corners.append(tuple(point))
        normal = [0.0, 0.0, 0.0]
        normal[axis] = facing
        self.face(corners, normal, [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)] if uv else None)

    def holed(self, axis, at, first, second, holes, facing):
        """A rectangle with rectangular holes, made of the pieces of a grid. Each hole is ((from, to), (from,
        to)) on the same two axes as `first` and `second`."""
        cuts = [sorted({*first, *(edge for hole in holes for edge in hole[0])})]
        cuts.append(sorted({*second, *(edge for hole in holes for edge in hole[1])}))
        for a0, a1 in zip(cuts[0], cuts[0][1:]):
            for b0, b1 in zip(cuts[1], cuts[1][1:]):
                middle = ((a0 + a1) / 2, (b0 + b1) / 2)
                if not any(h[0][0] < middle[0] < h[0][1] and h[1][0] < middle[1] < h[1][1] for h in holes):
                    self.rectangle(axis, at, (a0, a1), (b0, b1), facing)

    def box(self, x, y, z, bottom=True):
        """The sides of a box, seen from outside. A box that stands on the floor needs no bottom."""
        self.rectangle(0, x[0], y, z, -1)
        self.rectangle(0, x[1], y, z, 1)
        self.rectangle(1, y[0], x, z, -1)
        self.rectangle(1, y[1], x, z, 1)
        self.rectangle(2, z[1], x, y, 1)
        if bottom:
            self.rectangle(2, z[0], x, y, -1)


def reveal(shape, half, top, along):
    """The sides and the top of the opening in the front, from Y = `along[0]` to `along[1]`, seen from the
    opening."""
    shape.rectangle(0, -half, along, (0.0, top), 1)
    shape.rectangle(0, half, along, (0.0, top), -1)
    shape.rectangle(2, top, (-half, half), along, -1)


def door_frame(shape, doors, half_hole, hole_height, plane):
    """A frame that lines the opening where the doors stand, between the doors and the edge of the opening."""
    near, far = plane - FRAME_DEPTH / 2, plane + FRAME_DEPTH / 2
    half, tall = doors["width_m"] / 2, doors["height_m"]
    for y, facing in ((near, -1), (far, 1)):
        shape.holed(1, y, (-half_hole, half_hole), (0.0, hole_height), [((-half, half), (0.0, tall))], facing)
    shape.rectangle(0, -half, (near, far), (0.0, tall), 1)
    shape.rectangle(0, half, (near, far), (0.0, tall), -1)
    shape.rectangle(2, tall, (-half, half), (near, far), -1)


def remove_old_hall():
    old = bpy.data.collections.get(COLLECTION)
    if old is None:
        return
    for thing in list(old.objects):
        mesh = thing.data
        bpy.data.objects.remove(thing, do_unlink=True)
        if mesh is not None and mesh.users == 0:
            bpy.data.meshes.remove(mesh)
    bpy.data.collections.remove(old)


def surface(name, look, opacity=1.0):
    """A material with the colour and roughness of a look in the design file. The website takes both from the
    hall's file, so a new design needs no new code there."""
    made = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    shader = made.node_tree.nodes["Principled BSDF"]
    colour = (*linear(look["colour"]), 1.0)
    shader.inputs["Base Color"].default_value = colour
    shader.inputs["Roughness"].default_value = look["roughness"]
    shader.inputs["Metallic"].default_value = 0.0
    shader.inputs["Alpha"].default_value = opacity
    made.diffuse_color = colour  # the colour in Blender's own view
    # As on the website, a face seen from behind is not drawn.
    made.use_backface_culling = True
    made.surface_render_method = "BLENDED" if opacity < 1 else "DITHERED"
    return made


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


def solid(hall, name, shape, colour, at=(0.0, 0.0, 0.0), **properties):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(shape.points, [], shape.faces)
    if shape.uvs:
        layer = mesh.uv_layers.new(name="UVMap")
        for polygon, corners in zip(mesh.polygons, shape.uvs):
            for loop, uv in zip(polygon.loop_indices, corners):
                layer.data[loop].uv = uv
    mesh.materials.append(colour)
    mesh.update()
    return place(hall, name, mesh, at, **properties)


def anchor(hall, name, at, turn=(0.0, 0.0, 0.0), **properties):
    point = place(hall, name, None, at, turn, **properties)
    point.empty_display_type = "ARROWS"
    point.empty_display_size = 0.5
    return point


def build(design):
    lamps_of = LAMPS.get(design["lamps"]["kind"])
    if lamps_of is None:
        raise ValueError(
            f'The design asks for lamps of the kind "{design["lamps"]["kind"]}", and hall.py knows only '
            f"{', '.join(LAMPS)}."
        )
    remove_old_hall()
    hall = bpy.data.collections.new(COLLECTION)
    bpy.context.scene.collection.children.link(hall)

    height, front = design["height_m"], design["front"]
    doors, depth = front["doors"], front["depth_m"]
    half_hole = doors["width_m"] / 2 + doors["frame_m"]
    hole_height = doors["height_m"] + doors["frame_m"]
    plane = -depth / 2  # the doors stand halfway into the front
    opening = [((-half_hole, half_hole), (0.0, hole_height))]

    # Inside: both side walls, the end wall, the front wall around the opening and the inner half of the opening.
    shell = Shape()
    shell.rectangle(0, -HALF, (0.0, LENGTH), (0.0, height), 1)
    shell.rectangle(0, HALF, (0.0, LENGTH), (0.0, height), -1)
    shell.rectangle(1, LENGTH, (-HALF, HALF), (0.0, height), -1)
    shell.holed(1, 0.0, (-HALF, HALF), (0.0, height), opening, 1)
    reveal(shell, half_hole, hole_height, (plane, 0.0))
    if doors["frame_m"] > 0:
        door_frame(shell, doors, half_hole, hole_height, plane)
    solid(hall, "Hall_Shell", shell, surface("Hall_Wall", design["walls"]))

    lamps, holes, well = lamps_of(design["lamps"], height)
    ceiling = Shape()
    ceiling.holed(2, height, (-HALF, HALF), (0.0, LENGTH), [((x0, x1), (y0, y1)) for x0, x1, y0, y1 in holes], -1)
    for x0, x1, y0, y1 in holes:  # the walls of each well, seen from inside it
        ceiling.rectangle(0, x0, (y0, y1), (height, height + well), 1)
        ceiling.rectangle(0, x1, (y0, y1), (height, height + well), -1)
        ceiling.rectangle(1, y0, (x0, x1), (height, height + well), 1)
        ceiling.rectangle(1, y1, (x0, x1), (height, height + well), -1)
    solid(hall, "Hall_Ceiling", ceiling, surface("Hall_Ceiling", design["ceiling"]))

    # The lamps, numbered from the doors. A lamp in a well glows at its top, any other just below the ceiling.
    white = {"colour": "#FFFFFF", "roughness": 1.0}
    glowing = height + well if holes else height - BELOW_CEILING
    lamps.sort(key=lambda lamp: ((lamp[2] + lamp[3]) / 2, (lamp[0] + lamp[1]) / 2))
    for number, (x0, x1, y0, y1) in enumerate(lamps, start=1):
        lamp = Shape()
        lamp.rectangle(2, glowing, (x0, x1), (y0, y1), -1)
        solid(hall, f"Light_{number:02d}", lamp, surface("Lamp", white), brightness=design["lamps"]["brightness"])

    if "pools" in design:
        pools, spread = Shape(), design["pools"]["spread"]
        for x0, x1, y0, y1 in lamps:
            x, y = (x0 + x1) / 2, (y0 + y1) / 2
            reach = ((x1 - x0) * spread / 2, (y1 - y0) * spread / 2)
            across = (max(-HALF, x - reach[0]), min(HALF, x + reach[0]))
            along = (max(0.0, y - reach[1]), min(LENGTH, y + reach[1]))
            pools.rectangle(2, ABOVE_FLOOR, across, along, 1, uv=True)
        solid(hall, "Pools", pools, surface("Pool", white), brightness=design["pools"]["brightness"])

    plinths = design.get("plinths")
    lift = plinths["height_m"] if plinths else 0.0
    if plinths:
        shape, half_width, half_length = Shape(), plinths["width_m"] / 2, plinths["length_m"] / 2
        for x, y, _ in bays():
            shape.box((x - half_width, x + half_width), (y - half_length, y + half_length), (0.0, lift), bottom=False)
        solid(hall, "Plinths", shape, surface("Hall_Plinth", plinths))

    # Each door has its point at its outer edge, where milestone 9 turns or slides it open.
    glass = surface("Hall_Glass", design["glass"], opacity=design["glass"]["opacity"])
    width = doors["width_m"] / doors["count"]
    for number in range(1, doors["count"] + 1):
        left = -doors["width_m"] / 2 + (number - 1) * width
        hinge = left if number == 1 else left + width
        leaf = Shape()
        leaf.box((left - hinge, left + width - hinge), (-GLASS / 2, GLASS / 2), (0.0, doors["height_m"]))
        solid(hall, f"Door_{number:02d}", leaf, glass, at=(hinge, plane, 0.0))

    # Outside: the front with its opening, and the rest of the hall, which the front hides from the street.
    outside, half_front, top = Shape(), front["width_m"] / 2, front["height_m"]
    outside.holed(1, -depth, (-half_front, half_front), (0.0, top), opening, -1)
    outside.rectangle(0, -half_front, (-depth, 0.0), (0.0, top), -1)
    outside.rectangle(0, half_front, (-depth, 0.0), (0.0, top), 1)
    outside.rectangle(2, top, (-half_front, half_front), (-depth, 0.0), 1)
    reveal(outside, half_hole, hole_height, (-depth, plane))
    side, roof, end = HALF + THICK, height + THICK, LENGTH + THICK
    outside.rectangle(0, -side, (0.0, end), (0.0, roof), -1)
    outside.rectangle(0, side, (0.0, end), (0.0, roof), 1)
    outside.rectangle(1, end, (-side, side), (0.0, roof), 1)
    outside.rectangle(2, roof, (-side, side), (0.0, end), 1)
    solid(hall, "Hall_Outside", outside, surface("Hall_Front", front), light=front["light"])

    # The ground around the hall, with a hole where the hall stands.
    ground, (reach, before, behind) = Shape(), GROUND
    ground.rectangle(2, 0.0, (-reach, reach), (-before, -depth), 1)
    ground.rectangle(2, 0.0, (-reach, -half_front), (-depth, 0.0), 1)
    ground.rectangle(2, 0.0, (half_front, reach), (-depth, 0.0), 1)
    ground.rectangle(2, 0.0, (-reach, -side), (0.0, end), 1)
    ground.rectangle(2, 0.0, (side, reach), (0.0, end), 1)
    ground.rectangle(2, 0.0, (-reach, reach), (end, behind), 1)
    solid(hall, "Ground", ground, surface("Hall_Ground", design["ground"]), light=design["ground"]["light"])

    # The floor of the room and of the doorway. The website lays its own floor here, in this colour.
    floor = Shape()
    floor.rectangle(2, 0.0, (-HALF, HALF), (-depth, LENGTH), 1)
    solid(hall, "Floor", floor, surface("Hall_Floor", design["floor"]))

    quarter = math.pi / 2
    width, tall = LIGHT_WALL
    for number, (x, y, side) in enumerate(bays(), start=1):
        anchor(hall, f"Bay_{number:02d}", (x, y, lift))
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
            "assets/blender/halls/grey.json assets/source/hall/designs/grey/work.blend"
        )
    # A new file comes with a cube, a camera and a lamp. The hall's file starts empty.
    bpy.ops.wm.read_factory_settings(use_empty=True)
    build(read_design(arguments[0]))
    target = os.path.abspath(arguments[1])
    os.makedirs(os.path.dirname(target), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=target)
    print(f"Saved {target}")
