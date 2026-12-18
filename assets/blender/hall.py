"""Builds the hall from the numbers in section 3.3 of PLAN.md.

In Blender: open the Scripting tab, open this file and press Run. The script replaces the collection
"Hall", so running it twice gives the same hall, not two halls.

From a terminal it makes the hall's file from nothing:

    blender --background --python-exit-code 1 --python assets/blender/hall.py -- assets/source/hall/work.blend

Blender measures in metres, and Z points up. The doors are at Y = 0, and the hall runs towards +Y. X points
to the right of somebody who walks in. export.py turns that into the directions of the website, where Y
points up and the hall runs towards -Z.

An anchor is a named point without a shape. Three kinds have a direction, said here for Blender:
- a car at `Bay_…` stands as its own file has it, with the nose towards -Y, which is where the doors are;
- a wall at `Wall_…` is looked at from its -Y side, and its Z points up. The point is the middle of its foot;
- a camera at `Cam_…` looks along +Y, and its Z points up.
"""

import math
import os
import sys

import bpy

COLLECTION = "Hall"

# All measures in metres.
WIDTH, LENGTH, WALL, RIDGE = 16.0, 68.0, 5.0, 8.6
HALF = WIDTH / 2

RIB_EVERY = 4.0
RIB_COUNT = int(LENGTH / RIB_EVERY) + 1  # the first one stands at the doors
RIB_WIDTH = 0.20  # along the hall
RIB_DEPTH = 0.24  # into the hall
STRIP = 0.07  # A rib and its strip together must stay behind the light wall, 35 cm before the side wall.

BAY_COUNT, BAY_FIRST, BAY_EVERY, BAY_FROM_MIDDLE = 5, 18.0, 10.0, 3.5
LIGHT_WALL = (8.8, 4.7)  # width, height
LIGHT_WALL_BEFORE_WALL = 0.35

END_WALL = (16.0, 5.0)  # width, height. The front wall has the same size
END_WALL_BEHIND_RIB = 0.20  # Otherwise the folded blades of the wall hide the rib that frames it.

PANEL_COUNT, PANEL_FIRST, PANEL_EVERY, PANEL_FROM_MIDDLE = 6, 12.0, 10.0, 2.6
PANEL = (1.5, 2.6, 0.1)  # across the hall, along it, thickness
PANEL_HEIGHT = 5.2

EYE = 1.9  # the camera in the hall
BEFORE_CAR = 12.0
OUTSIDE = (18.0, 1.7, 5.0)  # before the doors, above the ground, degrees upwards

# How much the roof rises on one metre, and how high a layer on the roof is that is 1 m thick.
SLOPE = (RIDGE - WALL) / HALF
ALONG_ROOF = math.hypot(1.0, SLOPE)


def arch(depth):
    """The outline of the hall seen from the doors, moved inwards by `depth`: up the left wall, over the
    ridge and down the right wall. Each point is (x, z)."""
    x = HALF - depth
    corner = WALL - depth * (ALONG_ROOF - SLOPE)
    return [(-x, 0.0), (-x, corner), (0.0, RIDGE - depth * ALONG_ROOF), (x, corner), (x, 0.0)]


def roof(depth):
    """The same for a rib that spans only the roof, from wall to wall."""
    low = WALL - depth * ALONG_ROOF
    return [(-HALF, low), (0.0, RIDGE - depth * ALONG_ROOF), (HALF, low)]


def seen_from(points, face, eye):
    """The corners of a face in the order that shows it to somebody at `eye`. Blender, and later the
    website, draw a face only from the side on which its corners run anticlockwise."""
    a, b, c = (points[index] for index in face[:3])
    u = [b[i] - a[i] for i in range(3)]
    v = [c[i] - a[i] for i in range(3)]
    normal = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
    towards_eye = sum(normal[i] * (eye[i] - a[i]) for i in range(3))
    return tuple(face) if towards_eye > 0 else tuple(reversed(face))


def bar(outline, outer, inner, y, width):
    """A bar that follows an outline: what lies between two depths, `width` long along the hall.

    The side towards the wall and the two ends are left out. They lie on a wall or on the floor, where
    nobody sees them, and two faces at the same place would flicker.
    """
    front, back = y - width / 2, y + width / 2
    points, faces = [], []
    for (outer_x, outer_z), (inner_x, inner_z) in zip(outline(outer), outline(inner)):
        points += [
            (outer_x, front, outer_z),
            (inner_x, front, inner_z),
            (inner_x, back, inner_z),
            (outer_x, back, outer_z),
        ]
    middle = (0.0, y, WALL / 2)
    for here in range(0, len(points) - 4, 4):
        there = here + 4
        faces += [
            seen_from(points, (here + 1, there + 1, there + 2, here + 2), middle),
            seen_from(points, (here, there, there + 1, here + 1), (0.0, y - 1000, WALL / 2)),
            seen_from(points, (here + 3, there + 3, there + 2, here + 2), (0.0, y + 1000, WALL / 2)),
        ]
    return points, faces


def shell():
    """Both side walls and both halves of the roof, seen from inside."""
    end = LENGTH + END_WALL_BEHIND_RIB
    points = [(x, y, z) for y in (0.0, end) for x, z in arch(0.0)]
    middle = (0.0, end / 2, WALL / 2)
    return points, [seen_from(points, (i, i + 1, i + 6, i + 5), middle) for i in range(4)]


def gable(y, also_from_inside):
    """The triangle between the top of an end wall and the ridge."""
    corners = [(-HALF, y, WALL), (HALF, y, WALL), (0.0, y, RIDGE)]
    points, faces = list(corners), [seen_from(corners, (0, 1, 2), (0.0, y - 1000, 0.0))]
    if also_from_inside:
        # A second face with corners of its own, because Blender removes a face that uses the same corners.
        points += corners
        faces.append(seen_from(points, (3, 4, 5), (0.0, y + 1000, 0.0)))
    return points, faces


def box(size):
    """A box around its own middle."""
    x, y, z = (side / 2 for side in size)
    points = [(i, j, k) for i in (-x, x) for j in (-y, y) for k in (-z, z)]
    sides = [(0, 1, 3, 2), (4, 5, 7, 6), (0, 1, 5, 4), (2, 3, 7, 6), (0, 2, 6, 4), (1, 3, 7, 5)]
    faces = []
    for side in sides:
        centre = [sum(points[index][axis] for index in side) / 4 for axis in range(3)]
        faces.append(seen_from(points, side, [value * 1000 for value in centre]))
    return points, faces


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


def material(name, colour):
    """The website sets every material of the hall itself. These only give the parts a colour in Blender."""
    made = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    made.diffuse_color = (*colour, 1.0)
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


def solid(hall, name, shape, colour, at=(0.0, 0.0, 0.0)):
    points, faces = shape
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    mesh.materials.append(colour)
    mesh.update()
    return place(hall, name, mesh, at)


def anchor(hall, name, at, turn=(0.0, 0.0, 0.0), **properties):
    point = place(hall, name, None, at, turn, **properties)
    point.empty_display_type = "ARROWS"
    point.empty_display_size = 0.5
    return point


def build():
    remove_old_hall()
    hall = bpy.data.collections.new(COLLECTION)
    bpy.context.scene.collection.children.link(hall)

    grey = material("Hall_Wall", (0.42, 0.44, 0.47))
    dark = material("Hall_Dark", (0.05, 0.05, 0.06))
    glow = material("Light", (1.0, 1.0, 1.0))

    solid(hall, "Hall_Shell", shell(), grey)
    solid(hall, "Gable_Front", gable(END_WALL_BEHIND_RIB, also_from_inside=True), dark)
    solid(hall, "Gable_End", gable(LENGTH + END_WALL_BEHIND_RIB, also_from_inside=False), dark)

    rib_points, rib_faces = [], []
    for number in range(1, RIB_COUNT + 1):
        y = (number - 1) * RIB_EVERY
        outline = arch if number % 2 else roof  # full arches and roof-only ribs take turns
        points, faces = bar(outline, 0.0, RIB_DEPTH, y, RIB_WIDTH)
        rib_faces += [tuple(index + len(rib_points) for index in face) for face in faces]
        rib_points += points
        strip = bar(outline, RIB_DEPTH, RIB_DEPTH + STRIP, 0.0, STRIP)
        solid(hall, f"Strip_{number:02d}", strip, glow, at=(0.0, y, 0.0))
    solid(hall, "Hall_Ribs", (rib_points, rib_faces), grey)

    for number in range(1, PANEL_COUNT + 1):
        side = 1 if number % 2 else -1  # right first
        y = PANEL_FIRST + (number - 1) * PANEL_EVERY
        at = (side * PANEL_FROM_MIDDLE, y, PANEL_HEIGHT)
        solid(hall, f"Softbox_{number:02d}", box(PANEL), glow, at=at)

    quarter = math.pi / 2
    width, height = LIGHT_WALL
    for number in range(1, BAY_COUNT + 1):
        side = 1 if number % 2 else -1  # right first
        y = BAY_FIRST + (number - 1) * BAY_EVERY
        anchor(hall, f"Bay_{number:02d}", (side * BAY_FROM_MIDDLE, y, 0.0))
        anchor(
            hall,
            f"Wall_Bay_{number:02d}",
            (side * (HALF - LIGHT_WALL_BEFORE_WALL), y, 0.0),
            turn=(0.0, 0.0, -side * quarter),  # so that its -Y looks at the car
            width_m=width,
            height_m=height,
        )

    width, height = END_WALL
    anchor(hall, "Wall_Front", (0.0, END_WALL_BEHIND_RIB, 0.0), width_m=width, height_m=height)
    anchor(
        hall, "Wall_End", (0.0, LENGTH + END_WALL_BEHIND_RIB, 0.0), width_m=width, height_m=height
    )

    before_doors, above_ground, upwards = OUTSIDE
    anchor(hall, "Cam_Outside", (0.0, -before_doors, above_ground), turn=(math.radians(upwards), 0.0, 0.0))
    anchor(hall, "Cam_Doors", (0.0, 0.0, EYE))
    anchor(hall, "Cam_Hall_Start", (0.0, BAY_FIRST - BEFORE_CAR, EYE))
    last_bay = BAY_FIRST + (BAY_COUNT - 1) * BAY_EVERY
    anchor(hall, "Cam_Hall_End", (0.0, last_bay - BEFORE_CAR, EYE))
    return hall


if __name__ == "__main__":
    arguments = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    if arguments:
        # A new file comes with a cube, a camera and a lamp. The hall's file starts empty.
        bpy.ops.wm.read_factory_settings(use_empty=True)
    build()
    if arguments:
        target = os.path.abspath(arguments[0])
        os.makedirs(os.path.dirname(target), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=target)
        print(f"Saved {target}")
