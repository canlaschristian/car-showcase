"""Prepares a downloaded car for the website in Blender, one stage at a time (docs/models.md). What each
car needs, the names of its parts and the places of its lettering, is in its recipe, assets/blender/cars/<slug>.json.

Start from the car's glTF, imported into an empty file and saved as assets/source/<slug>/work.blend. Then, from
the repository's folder, open that file together with this script:

    & $blender assets/source/<slug>/work.blend --python assets/blender/prepare_car.py

Blender opens with a tab "Longhall" in the sidebar of the 3D view (press N). It has a button for each stage, in
order, and shows what the last stage did. Each stage is one step of Edit > Undo. Save with Ctrl+S when a stage looks
right. A stage that fails may have changed part of the file already: the tab then offers to go back to the saved
file. Without a window, the same stages run like this, and --save keeps the result:

    & $blender --background assets/source/<slug>/work.blend --python-exit-code 1 --python assets/blender/prepare_car.py -- --through check --save

The stages:

1. tidy: takes every part out of the import's hierarchy, applies its position, rotation and scale, joins the pieces
   of each part into one object and deletes what the recipe lists: parts nobody sees, badges and stickers, and loose
   pieces that share a part with others, such as mud flaps. Faces in a box of the recipe take another material, such
   as the black ground under a badge, which closes a hole in the paint. What shares one picture, such as a tyre and its rim, gets a material for each, and a part that holds the
   wheels of both sides becomes two. A hole that a deleted part leaves in a lid gets a skin of the same curve, and
   a floor that then sticks out is tucked in. A part with far more triangles than anyone can see gets fewer.
2. size: scales the car to its real wheelbase. The nose points to -Y, the tyres stand on Z = 0, and the origin lies
   midway between the axles.
3. wheels: straightens steered wheels, makes the empties Wheel_FL ... with rim and tyre as children, and adds a
   simple brake disc and caliper beside each wheel. Brakes that came with the car keep their shape and take the
   plain colours of those. A car on wheels that its maker never fitted gets the maker's: where the recipe gives the
   track and the size of the tyres, wheels that lean are made upright, and all four take that size and place.
4. materials: gives the materials this project's names (docs/models.md). Paint, glass and chrome get plain values;
   tyres, rims, lamps and trims keep their pictures. A car that came without number plates gets blank ones,
   and one that shows its paint inside the cabin gets a lining.
5. lamps: the faces of the lamps that glow get Headlight_Glow or Taillight_Glow and become the objects
   Headlight_L, Headlight_R, Taillight_L and Taillight_R. L and R are seen from the driver's seat: left is +X. The
   recipe finds them by their place in the picture of the lamps, or by a material that only they have.
6. cover: paints over brand lettering in copies of the pictures, which go into the folder textures/ beside
   work.blend. The downloaded pictures stay as they are.
7. check: looks for what the website needs and changes nothing.
8. export: writes export.glb beside work.blend, as export.py does.

Blender measures in metres, and Z points up. The website's Y points up: export.py turns the car round.
"""

import json
import math
import os
import re
import runpy
import sys
import textwrap

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.geometry import delaunay_2d_cdt

HERE = os.path.dirname(os.path.abspath(__file__))
WHEELS = ("FL", "FR", "RL", "RR")
GOOD_NAME = re.compile(r"^[A-Za-z0-9_]+$")
MAX_PICTURES = 12  # docs/performance.md: a car file holds at most 12 pictures
REPORT = "longhall_report"
DONE = "longhall_done"
FAILED = "longhall_failed"
CHECKED = "longhall_checked"  # the last stage was a Check that passed, or an Export, which checks first
PIVOT = "longhall_pivot"


class StageError(RuntimeError):
    """A stage cannot run, or found something wrong. It says why in words a person can act on."""


# --- small tools ------------------------------------------------------------------------------------------------------


def car_objects():
    return [ob for ob in bpy.context.scene.objects if ob.type == "MESH"]


def named(name):
    ob = bpy.data.objects.get(name)
    if ob is None:
        raise StageError(f'The recipe names "{name}", but the file has no such object.')
    return ob


def triangles(objects):
    return sum(sum(len(p.vertices) - 2 for p in ob.data.polygons) for ob in objects)


def points(ob):
    """The corners of an object's mesh where they are in the world, as rows of x, y, z."""
    found = np.empty(len(ob.data.vertices) * 3, dtype=np.float64)
    ob.data.vertices.foreach_get("co", found)
    found = found.reshape(-1, 3)
    m = np.array(ob.matrix_world)
    return found @ m[:3, :3].T + m[:3, 3]


def box(objects):
    """The smallest box around the corners of the objects, as two Vectors."""
    pts = np.vstack([points(ob) for ob in objects])
    return Vector(pts.min(axis=0)), Vector(pts.max(axis=0))


def select(objects, active=None):
    bpy.ops.object.select_all(action="DESELECT")
    for ob in objects:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = active or objects[0]


def apply_transforms(objects):
    """Writes position, rotation and scale into the corners, as Ctrl+A does. Shared meshes get their own copy first."""
    for ob in objects:
        if ob.data.users > 1:
            ob.data = ob.data.copy()
    select(objects)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def move(objects, matrix):
    """Moves objects by a matrix of the world, then applies it."""
    for ob in objects:
        ob.matrix_world = matrix @ ob.matrix_world
    apply_transforms(objects)


def delete_faces(ob, faces):
    """Deletes the faces with these numbers, and corners and edges that only they used."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in faces], context="FACES")
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()


def split_off(ob, groups):
    """Moves groups of faces, given by their numbers, into new objects beside `ob`: {name: faces}. Returns the new
    objects by name; a group without faces makes none."""
    made = {}
    for name, faces in groups.items():
        faces = set(faces)
        if not faces:
            continue
        new = ob.copy()
        new.data = ob.data.copy()
        for collection in ob.users_collection:
            collection.objects.link(new)
        delete_faces(new, [i for i in range(len(new.data.polygons)) if i not in faces])
        rename(new, name)
        made[name] = new
    delete_faces(ob, set().union(*map(set, groups.values())))
    return made


def take_faces(ob, faces, name):
    """Moves the faces with these numbers into a new object called `name`, beside `ob`. Returns the new object, or
    None when there are no such faces."""
    return split_off(ob, {name: faces}).get(name)


def rename(ob, name):
    """Gives an object and its mesh the same name. An object that already had the name gives it up first."""
    other = bpy.data.objects.get(name)
    if other is not None and other != ob:
        other.name = name + "_old"
    ob.name = name
    if ob.data is not None:
        ob.data.name = name


def material_of(ob, polygon):
    slots = ob.material_slots
    i = polygon.material_index
    return slots[i].material.name if i < len(slots) and slots[i].material else ""


def drop_unused_slots(ob):
    select([ob])
    bpy.ops.object.material_slot_remove_unused()


def linear(hex_colour):
    """A colour as #RRGGBB, as Blender's colour fields hold it: in linear light."""
    def channel(c):
        c = int(c, 16) / 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    h = hex_colour.lstrip("#")
    return channel(h[0:2]), channel(h[2:4]), channel(h[4:6])


def part_name(ob):
    """The name of the part a mesh belongs to: the name of its parent in the import, without the "_12" that
    Sketchfab adds. A mesh without a parent is its own part."""
    holder = ob.parent if ob.parent is not None and ob.parent.type == "EMPTY" else ob
    return re.sub(r"_\d+$", "", holder.name)


def m(value):
    return f"{value:.3f} m"


def boxed_faces(objects, item):
    """The faces of the item's material whose middle lies in its box, a corner with the least x, y and z and one with
    the most, where the import put them: {object: faces}. An item without a box means every face of the material, one
    without a material every face in the box. `objects` holds the part that each object belongs to: an item may name
    one part. Objects without such faces are left out."""
    lo, hi = map(Vector, item.get("box", ((-math.inf,) * 3, (math.inf,) * 3)))
    found = {}
    for ob, part in objects.items():
        if item.get("part", part) != part:
            continue
        world, faces = ob.matrix_world, []
        for polygon in ob.data.polygons:
            if item.get("material") in (None, material_of(ob, polygon)):
                middle = world @ polygon.center
                if all(lo[k] <= middle[k] <= hi[k] for k in range(3)):
                    faces.append(polygon)
        if faces:
            found[ob] = faces
    return found


def loose_pieces(ob):
    """The pieces of a mesh that do not touch each other, as lists of faces. Points at the same place count as one:
    the import splits them where the picture or the shading has an edge."""
    at = points(ob)
    grain = max(np.ptp(at, axis=0).max(), 1e-6) * 1e-5
    _, same = np.unique(np.round(at / grain), axis=0, return_inverse=True)
    same = same.reshape(-1)
    leader = list(range(int(same.max()) + 1))

    def find(i):
        while leader[i] != i:
            leader[i] = leader[leader[i]]
            i = leader[i]
        return i

    for polygon in ob.data.polygons:
        first = find(same[polygon.vertices[0]])
        for i in polygon.vertices[1:]:
            leader[find(same[i])] = first
    pieces = {}
    for polygon in ob.data.polygons:
        pieces.setdefault(find(same[polygon.vertices[0]]), []).append(polygon)
    return list(pieces.values())


def pieces_within(ob, box_):
    """The faces of all loose pieces of a mesh that lie wholly in a box, and how many pieces those are."""
    lo, hi = (np.array(corner) for corner in box_)
    at = points(ob)
    found, count = [], 0
    for piece in loose_pieces(ob):
        corners = at[[i for polygon in piece for i in polygon.vertices]]
        if (corners >= lo).all() and (corners <= hi).all():
            found += piece
            count += 1
    return found, count


def split_material(objects, item):
    """Gives the faces of one material that lie in a part of its picture a material of their own: a copy, with the
    same pictures. Returns how many triangles it moved."""
    old = bpy.data.materials[item["material"]]
    pixels = picture_pixels(picture_node(principled(old).inputs["Base Color"]).image)
    new = bpy.data.materials.get(item["to"])
    count = 0
    for ob in objects:
        if ob.data.materials.find(old.name) < 0:
            continue
        faces = faces_where(ob, pixels, item["where"], old.name)
        if not faces:
            continue
        if new is None:
            new = old.copy()
            new.name = item["to"]
        if ob.data.materials.find(new.name) < 0:
            ob.data.materials.append(new)
        slot = ob.data.materials.find(new.name)
        for i in faces:
            polygon = ob.data.polygons[i]
            polygon.material_index = slot
            count += len(polygon.vertices) - 2
    return count


def split_sides(ob):
    """Splits a part into its left and its right half, <part>_L and <part>_R. Left is +X. A steered wheel in it then
    turns about its own middle: the point that the import gave the part belongs to neither side."""
    name = ob.name
    middles = [(ob.matrix_world @ polygon.center).x for polygon in ob.data.polygons]
    halves = split_off(ob, {
        f"{name}_L": [i for i, x in enumerate(middles) if x > 0],
        f"{name}_R": [i for i, x in enumerate(middles) if x <= 0],
    })
    if len(halves) < 2:
        raise StageError(f"{name} lies on one side only, so it cannot be split by side.")
    bpy.data.objects.remove(ob)
    for half in halves.values():
        if PIVOT in half:
            del half[PIVOT]


def thin_plate(at, height):
    """A sheet of springy metal that lies on all the given points (x, y) at their heights. Returns a function that
    gives the height and the normal at other points. The points should lie around 0 and not far from 1."""
    def bend(points):
        way = points[:, None, :] - at[None, :, :]
        square = np.maximum((way ** 2).sum(axis=2), 1e-18)
        return way, square

    n = len(at)
    _, square = bend(at)
    side = np.hstack([np.ones((n, 1)), at])
    matrix = np.block([[square * np.log(square) / 2, side], [side.T, np.zeros((3, 3))]])
    weight = np.linalg.solve(matrix, np.concatenate([height, np.zeros(3)]))

    def sheet(points):
        way, square = bend(points)
        high = (square * np.log(square) / 2) @ weight[:n] + weight[n] + points @ weight[n + 1:]
        slope = ((np.log(square) + 1)[:, :, None] * way * weight[None, :n, None]).sum(axis=1) + weight[n + 1:]
        normal = np.hstack([-slope, np.ones((len(points), 1))])
        return high, normal / np.linalg.norm(normal, axis=1)[:, None]

    return sheet


CLOSE_RINGS = 5  # how many rings of points around a hole say how the metal curves there


def close_hole(ob, item):
    """Closes a hole in a lid that looks up, such as a bonnet whose vents went. The walls that hang down into the
    hole go too, and a skin spans it that goes on with the curve of the metal around it. Returns its triangles."""
    lo, hi = map(Vector, item["box"])
    mesh = ob.data
    # The light on the lid must stay as it is, so every corner keeps the normal that it has now.
    kept = mesh.attributes.new("longhall_normal", "FLOAT_VECTOR", "CORNER")
    normals = np.empty(len(mesh.loops) * 3, dtype=np.float32)
    mesh.corner_normals.foreach_get("vector", normals)
    kept.data.foreach_set("vector", normals)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.normal_update()
    layer = bm.loops.layers.float_vector["longhall_normal"]
    inside = [f for f in bm.faces if all(lo[k] <= f.calc_center_median()[k] <= hi[k] for k in range(3))]
    bmesh.ops.delete(bm, geom=[f for f in inside if f.normal.z < 0.5], context="FACES")
    edges = [e for e in bm.edges if e.is_boundary and all(lo[k] <= v.co[k] <= hi[k] for v in e.verts for k in range(3))]
    ring = {v for e in edges for v in e.verts}
    if len(edges) < 3 or any(sum(e in edges for e in v.link_edges) != 2 for v in ring):
        raise StageError(f"The box for {item['why']} does not hold one whole hole of {ob.name}.")
    around, last = set(ring), set(ring)
    for _ in range(CLOSE_RINGS):
        last = {w for v in last for e in v.link_edges for w in e.verts} - around
        around |= last
    rim, metal = list(ring), list(around)
    flat = np.array([v.co[:] for v in metal])
    middle, size = flat[:, :2].mean(axis=0), np.ptp(flat[:, :2], axis=0).max() / 2
    sheet = thin_plate((flat[:, :2] - middle) / size, flat[:, 2] / size)

    # Points inside the hole, as far apart as those on its rim, and triangles between all of them.
    place = {v: i for i, v in enumerate(rim)}
    corners = np.array([v.co[:2] for v in rim])
    pairs = [(place[e.verts[0]], place[e.verts[1]]) for e in edges]
    a, b = corners[[p[0] for p in pairs]], corners[[p[1] for p in pairs]]
    step = float(np.median(np.linalg.norm(b - a, axis=1)))
    points = [Vector(c) for c in corners]
    for x in np.arange(corners[:, 0].min() + step / 2, corners[:, 0].max(), step):
        for y in np.arange(corners[:, 1].min() + step / 2, corners[:, 1].max(), step):
            here = np.array([x, y])
            along = np.clip(((here - a) * (b - a)).sum(axis=1) / ((b - a) ** 2).sum(axis=1), 0, 1)
            near = np.linalg.norm(a + along[:, None] * (b - a) - here, axis=1).min()
            crosses = ((a[:, 1] > y) != (b[:, 1] > y)) & (x < (b - a)[:, 0] * (y - a[:, 1]) / np.where(
                b[:, 1] == a[:, 1], 1, b[:, 1] - a[:, 1]) + a[:, 0])
            if crosses.sum() % 2 and near > step / 2:
                points.append(Vector((x, y)))
    placed, _, faces, origin, _, _ = delaunay_2d_cdt(points, pairs, [], 1, 1e-7 * size)
    high, looks = sheet((np.array([p[:] for p in placed]) - middle) / size)
    verts = [
        rim[origin[i][0]] if origin[i] and origin[i][0] < len(rim) else bm.verts.new((*p, high[i] * size))
        for i, p in enumerate(placed)
    ]
    slot = edges[0].link_faces[0].material_index
    for face in faces:
        made = bm.faces.new([verts[i] for i in face])
        made.material_index, made.smooth = slot, True
        made.normal_update()
        if made.normal.z < 0:
            made.normal_flip()
    for vert, look in zip(verts, looks):
        for loop in vert.link_loops:
            loop[layer] = look
    bm.to_mesh(mesh)
    bm.free()
    kept = mesh.attributes["longhall_normal"]
    normals = np.empty(len(mesh.loops) * 3, dtype=np.float32)
    kept.data.foreach_get("vector", normals)
    mesh.normals_split_custom_set(normals.reshape(-1, 3).tolist())
    mesh.attributes.remove(mesh.attributes["longhall_normal"])
    return len(faces)


def tuck_in(ob, item):
    """Moves the points of a part that lie below a height into the recipe's box, by the shortest way: the floor of a
    car, which reached down to a lip and skirts that went. Returns how many points moved."""
    lo, hi = map(Vector, item["box"])
    moved = 0
    for vertex in ob.data.vertices:
        at = vertex.co
        if at.z >= item["below"]:
            continue
        to = Vector(min(max(at[k], lo[k]), hi[k]) for k in range(3))
        if to != at:
            vertex.co = to
            moved += 1
    ob.data.update()
    return moved


def wheel_parts(recipe):
    """Every part that the recipe names for a wheel: its tyre, its rim, what joins the rim, its disc and caliper."""
    names = set()
    for key in WHEELS:
        wheel = recipe["wheels"][key]
        names |= {wheel["part"], *wheel.get("with", [])}
        names |= {wheel[k] for k in ("rim", "disc", "caliper") if k in wheel}
    return names


# --- 1. tidy ----------------------------------------------------------------------------------------------------------


def stage_tidy(recipe):
    meshes = car_objects()
    if not meshes:
        raise StageError("This file has no car. Import its glTF first (File > Import > glTF 2.0).")
    if any(re.fullmatch(r"Wheel_(FL|FR|RL|RR)", ob.name) for ob in bpy.context.scene.objects):
        raise StageError("This file was tidied already.")
    # Every part of an imported car hangs below an empty of the import. A mesh without one, a camera or a light came
    # from somewhere else, such as the cube, camera and light that File > New > General starts with. A cube would
    # be joined with the car's own part "Cube".
    strangers = sorted(
        ob.name
        for ob in bpy.context.scene.objects
        if ob.type in {"CAMERA", "LIGHT"} or (ob.type == "MESH" and ob.parent is None)
    )
    if strangers:
        raise StageError(
            f"These objects did not come with the car: {', '.join(strangers)}. Delete them in the Outliner "
            "(right-click > Delete), then run this stage again."
        )
    before = triangles(meshes)
    lines = []
    part_of = {ob.name: part_name(ob) for ob in meshes}
    # The recipe's names first, so that a wrong one stops the stage before it has changed anything.
    for item in [*recipe["delete"]["parts"], *recipe.get("thin", [])]:
        if item["part"] not in part_of.values():
            raise StageError(f'The recipe names the part "{item["part"]}", but the import has no such part.')
    for part in recipe.get("sides", []):
        if part not in part_of.values():
            raise StageError(f'The recipe splits the part "{part}" by side, but the import has no such part.')
    for item in recipe.get("split", []):
        made = {other["to"] for other in recipe["split"]}
        if item["material"] not in bpy.data.materials and item["material"] not in made:
            raise StageError(f'The recipe splits the material "{item["material"]}", but the import has no such material.')
    for item in recipe.get("repaint", []):
        if item["to"] not in bpy.data.materials:
            raise StageError(f'The recipe paints faces in "{item["to"]}", but the import has no such material.')
        if not boxed_faces({ob: part_of[ob.name] for ob in meshes}, item):
            raise StageError(f'No face of {item["material"]} lies in the box for {item["why"]}: check the recipe.')
    # Where the empty above each part stood. A steered wheel was turned about that point, so the stage "wheels"
    # turns it back about the same point.
    pivots = {ob.name: list((ob.parent or ob).matrix_world.translation) for ob in meshes}

    # Take every mesh out of the hierarchy where it stands, then delete the empties that held them.
    for ob in meshes:
        world = ob.matrix_world.copy()
        ob.parent = None
        ob.matrix_world = world
    empties = [ob for ob in bpy.context.scene.objects if ob.type == "EMPTY"]
    for ob in empties:
        bpy.data.objects.remove(ob)
    lines.append(f"Took {len(meshes)} meshes out of the import and deleted the {len(empties)} empties above them.")

    # Delete the parts that the recipe lists, and faces with the materials it lists.
    wanted = {item["part"]: item["why"] for item in recipe["delete"]["parts"]}
    gone = {}
    for name, part in list(part_of.items()):
        if part in wanted:
            ob = bpy.data.objects[name]
            gone[part] = gone.get(part, 0) + triangles([ob])
            bpy.data.objects.remove(ob)
            del part_of[name]
    for part, why in wanted.items():
        lines.append(f"Deleted {part}, {why}: {gone[part]:,} triangles.")
    for material, why in recipe["delete"]["materials"].items():
        count = 0
        for name in list(part_of):
            ob = bpy.data.objects[name]
            faces = [p.index for p in ob.data.polygons if material_of(ob, p) == material]
            if not faces:
                continue
            count += sum(len(ob.data.polygons[i].vertices) - 2 for i in faces)
            if len(faces) == len(ob.data.polygons):
                bpy.data.objects.remove(ob)
                del part_of[name]
            else:
                delete_faces(ob, faces)
        lines.append(f"Deleted the faces in {material}, {why}: {count:,} triangles.")
    # Loose pieces of a part that lie wholly in a box, such as mud flaps that share a part with the door handles.
    for item in recipe["delete"].get("pieces", []):
        count = gone_pieces = 0
        for name, part in list(part_of.items()):
            if part not in item["parts"]:
                continue
            ob = bpy.data.objects[name]
            faces, found = pieces_within(ob, item["box"])
            gone_pieces += found
            count += sum(len(polygon.vertices) - 2 for polygon in faces)
            if len(faces) == len(ob.data.polygons):
                bpy.data.objects.remove(ob)
                del part_of[name]
            elif faces:
                delete_faces(ob, [polygon.index for polygon in faces])
        if not count:
            raise StageError(f"No loose piece lies wholly in the box for {item['why']}: check the recipe.")
        lines.append(f"Deleted {gone_pieces} pieces, {item['why']}: {count:,} triangles.")
    # Some faces of a part, such as a corner that pokes through the paint.
    for item in recipe["delete"].get("faces", []):
        count = 0
        for ob, faces in boxed_faces({bpy.data.objects[name]: part for name, part in part_of.items()}, item).items():
            count += sum(len(polygon.vertices) - 2 for polygon in faces)
            delete_faces(ob, [polygon.index for polygon in faces])
        if not count:
            raise StageError(f'No face of {item["part"]} lies in the box for {item["why"]}: check the recipe.')
        lines.append(f"Deleted {count:,} triangles of {item['part']}: {item['why']}.")
    # Faces of one material inside a box of the import that take another, such as the black ground that a badge sat
    # on: it closes a hole in the paint, so it stays and takes the paint.
    for item in recipe.get("repaint", []):
        to = bpy.data.materials[item["to"]]
        count = 0
        for ob, faces in boxed_faces({bpy.data.objects[name]: part for name, part in part_of.items()}, item).items():
            if ob.data.materials.find(to.name) < 0:
                ob.data.materials.append(to)
            slot = ob.data.materials.find(to.name)
            for polygon in faces:
                polygon.material_index = slot
            count += sum(len(polygon.vertices) - 2 for polygon in faces)
        if not count:
            raise StageError(f'No face of {item["material"]} lies in the box for {item["why"]}: check the recipe.')
        lines.append(f"Painted {count:,} triangles of {item['material']} in {to.name}: {item['why']}.")

    # Apply what remains, then join the pieces of each part into one object named after the part.
    left = [bpy.data.objects[name] for name in part_of]
    apply_transforms(left)
    parts = {}
    for name, part in part_of.items():
        parts.setdefault(part, []).append(bpy.data.objects[name])
    for part, pieces in sorted(parts.items()):
        pivot = pivots[pieces[0].name]
        if len(pieces) > 1:
            select(pieces)
            bpy.ops.object.join()
        joined = bpy.context.view_layer.objects.active if len(pieces) > 1 else pieces[0]
        rename(joined, part)
        joined[PIVOT] = pivot
    # One picture shared by several things, such as a wheel's tyre, rim, disc and caliper: each gets a material.
    for item in recipe.get("split", []):
        count = split_material(car_objects(), item)
        if not count:
            raise StageError(f'No face of {item["material"]} lies where the recipe looks for {item["why"]}.')
        lines.append(f"Gave {count:,} triangles of {item['material']} the material {item['to']}: {item['why']}.")
    # Fewer triangles for parts with more detail than anyone sees. Collapsing keeps the shape best, where merging
    # flat faces would flatten round slats.
    for item in recipe.get("thin", []):
        ob = named(item["part"])
        was = triangles([ob])
        modifier = ob.modifiers.new("thin", "DECIMATE")
        modifier.decimate_type = "COLLAPSE"
        modifier.ratio = item["ratio"]
        select([ob])
        bpy.ops.object.modifier_apply(modifier=modifier.name)
        lines.append(f"Thinned {item['part']}, {item['why']}: {was:,} triangles to {triangles([ob]):,}.")
    # A part that holds the wheels of both sides becomes two.
    for part in recipe.get("sides", []):
        split_sides(named(part))
        lines.append(f"Split {part} into {part}_L and {part}_R.")
    for item in recipe.get("close", []):
        count = close_hole(named(item["part"]), item)
        lines.append(f"Closed a hole in {item['part']} with {count:,} triangles: {item['why']}.")
    for item in recipe.get("tuck", []):
        count = tuck_in(named(item["part"]), item)
        if not count:
            raise StageError(f"No point of {item['part']} lies outside the box for {item['why']}: check the recipe.")
        lines.append(f"Tucked in {count:,} points of {item['part']}: {item['why']}.")
    bpy.data.orphans_purge(do_recursive=True)
    after = triangles(car_objects())
    lines.append(f"Joined the pieces of each part: {len(parts)} parts, {after:,} triangles (before: {before:,}).")
    return lines


# --- 2. size ----------------------------------------------------------------------------------------------------------


def hubs_of(recipe):
    """The middle of each wheel: the middle of the box around its corners. A steered wheel turns about that point."""
    return {key: (lambda lo, hi: (lo + hi) / 2)(*box([named(recipe["wheels"][key]["part"])])) for key in WHEELS}


def stage_size(recipe):
    hubs = hubs_of(recipe)
    front = (hubs["FL"].y + hubs["FR"].y) / 2
    rear = (hubs["RL"].y + hubs["RR"].y) / 2
    if front > rear:
        raise StageError("The nose points to +Y. Turn the car round first: R Z 180 in the 3D view, then Ctrl+A.")
    if hubs["FL"].x < hubs["FR"].x:
        raise StageError("Wheel FL lies right of FR. Left is +X, seen from the driver's seat: check the recipe.")
    scale = recipe["size"]["wheelbase_m"] / (rear - front)
    tyres = [named(recipe["wheels"][key]["part"]) for key in WHEELS]
    ground = box(tyres)[0].z
    # The rear wheels are not steered. A file may hold its steered front wheels a little to one side.
    centre = Vector(((hubs["RL"].x + hubs["RR"].x) / 2, (front + rear) / 2, ground))
    objects = car_objects()
    matrix = Matrix.Scale(scale, 4) @ Matrix.Translation(-centre)
    move(objects, matrix)
    for ob in objects:
        if PIVOT in ob:
            ob[PIVOT] = list(matrix @ Vector(ob[PIVOT]))

    reference = recipe["size"]
    left_out = reference["not_in_size"]
    wheels = wheel_parts(recipe)
    lo, hi = box([ob for ob in objects if ob.name not in left_out and ob.name not in wheels])
    without = "the wheels" + (f" and {', '.join(left_out)}" if left_out else "")
    lines = [
        f"Scaled by {scale:.4f} to a wheelbase of {m(reference['wheelbase_m'])}. The tyres stand on Z = 0, and the "
        "origin lies midway between the axles.",
        f"Length {m(hi.y - lo.y)}: the maker says {m(reference['length_m'])}. Width {m(hi.x - lo.x)}, "
        f"height {m(hi.z)}, without {without}.",
    ]
    off = abs((hi.y - lo.y) - reference["length_m"]) / reference["length_m"]
    if off > 0.02:
        raise StageError(lines[1] + f" That is {off:.1%} off: check the recipe's numbers.")
    return lines


# --- 3. wheels and brakes ---------------------------------------------------------------------------------------------


def axle_of(pts):
    """The direction of a wheel's axle: the direction in which its tyre is thinnest."""
    values, vectors = np.linalg.eigh(np.cov((pts - pts.mean(axis=0)).T))
    axle = Vector(vectors[:, np.argmin(values)])
    return axle if axle.x >= 0 else -axle


def ring_mesh(name, inner, outer, width, start_deg, span_deg, segments):
    """A ring, or a piece of one, around the X axis: inner and outer radius, width along X, angles from +Y towards
    +Z. A full ring with inner radius 0 is a disc."""
    bm = bmesh.new()
    full = span_deg >= 360
    steps = segments if full else segments + 1
    rings = []
    for x in (-width / 2, width / 2):
        outer_ring, inner_ring = [], []
        for i in range(steps):
            a = math.radians(start_deg + span_deg * i / segments)
            outer_ring.append(bm.verts.new((x, outer * math.cos(a), outer * math.sin(a))))
            inner_ring.append(bm.verts.new((x, inner * math.cos(a), inner * math.sin(a))) if inner > 0 else None)
        rings.append((outer_ring, inner_ring))
    (o0, i0), (o1, i1) = rings
    count = steps if full else steps - 1
    for i in range(count):
        j = (i + 1) % steps
        bm.faces.new((o0[i], o0[j], o1[j], o1[i]))  # outer side
        if inner > 0:
            bm.faces.new((i0[j], i0[i], i1[i], i1[j]))  # inner side
            bm.faces.new((o0[j], o0[i], i0[i], i0[j]))  # face towards -X
            bm.faces.new((o1[i], o1[j], i1[j], i1[i]))  # face towards +X
    if inner <= 0:
        bm.faces.new(list(reversed(o0)))
        bm.faces.new(o1)
    if not full:
        bm.faces.new((o0[0], o1[0], i1[0], i0[0]))
        bm.faces.new((o0[-1], i0[-1], i1[-1], o1[-1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    return mesh


def plain_material(name, values):
    """A material without pictures: colour, metal, roughness and how much light passes."""
    material = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    if material.node_tree is None:
        material.use_nodes = True
    nodes = material.node_tree.nodes
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    material.node_tree.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    colour = linear(values["color"])
    bsdf.inputs["Base Color"].default_value = (*colour, 1)
    bsdf.inputs["Metallic"].default_value = values.get("metallic", 0.0)
    bsdf.inputs["Roughness"].default_value = values.get("roughness", 0.5)
    alpha = values.get("alpha", 1.0)
    bsdf.inputs["Alpha"].default_value = alpha
    material.surface_render_method = "BLENDED" if alpha < 1 else "DITHERED"
    material.diffuse_color = (*colour, alpha)
    material.metallic = bsdf.inputs["Metallic"].default_value
    material.roughness = bsdf.inputs["Roughness"].default_value
    return material


def wear(ob, material):
    """Gives every face of an object one material, and the object no other."""
    ob.data.materials.clear()
    ob.data.materials.append(material)
    for polygon in ob.data.polygons:
        polygon.material_index = 0


def add_object(name, mesh, location, material):
    ob = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = location
    mesh.materials.append(material)
    return ob


def steering_point(tyre):
    """The point that a wheel was steered about: where the import put the part, when that lies in the wheel. Some
    authors leave that point somewhere else, and then the middle of the wheel is nearer to the truth."""
    lo, hi = box([tyre])
    if PIVOT in tyre:
        point = Vector(tyre[PIVOT])
        if all(lo[k] <= point[k] <= hi[k] for k in range(3)):
            return point
    return (lo + hi) / 2


def check_lean(key, lean, recipe):
    """A wheel that leans was modelled that way, or the recipe names the wrong part. Only a recipe that gives the
    maker's track and tyres says that it is meant."""
    if abs(lean) > 1.7 and "factory" not in recipe["wheels"]:
        raise StageError(f"The wheel {key} leans: its axle points {abs(lean):.1f}° up.")


def to_factory(key, parts, tyre, recipe):
    """Makes a wheel whose axle lies across the car upright, and gives it the maker's size and place: the tyre's
    diameter and width, half the track beside the middle of the car, on the ground, and above the axle's place.
    Returns what it was before, and by how much its hub came down."""
    axle = axle_of(points(tyre))
    lo, hi = box([tyre])
    about = Matrix.Translation((lo + hi) / 2)
    lean = math.atan2(axle.z, axle.x)
    move(parts, about @ Matrix.Rotation(lean, 4, "Y") @ about.inverted())
    lo, hi = box([tyre])
    was = hi.z - lo.z, hi.x - lo.x
    front = key[0] == "F"
    size = recipe["wheels"]["factory"]["front" if front else "rear"]
    diameter, width = size["tyre_m"]
    left = 1 if key[1] == "L" else -1
    place = Vector((
        left * size["track_m"] / 2,
        (-1 if front else 1) * recipe["size"]["wheelbase_m"] / 2,
        diameter / 2,
    ))
    stretch = Matrix.Diagonal((width / was[1], diameter / was[0], diameter / was[0], 1))
    move(parts, Matrix.Translation(place) @ stretch @ Matrix.Translation(-(lo + hi) / 2))
    said = (f"It leaned by {abs(math.degrees(lean)):.1f}° on a tyre of {was[0] * 1000:.0f} × {was[1] * 1000:.0f} mm, "
            "and has the maker's size and place now. ")
    return said, (lo.z + hi.z) / 2 - place.z


def stage_wheels(recipe):
    spec = recipe["wheels"]
    rim_material, tyre_material = spec["materials"]["rim"], spec["materials"]["tyre"]
    brakes = recipe["brakes"]
    disc_paint = plain_material(brakes["disc_material"], brakes["disc"])
    caliper_paint = plain_material("Caliper_Paint", brakes["caliper"])
    lines, drops = [], []
    for key in WHEELS:
        wheel = spec[key]
        part = named(wheel["part"])
        # A car whose rim is a part of its own names it, and one whose wheels come with brakes names those.
        own = {k: named(wheel[k]) for k in ("disc", "caliper") if k in wheel}
        if "rim" in wheel:
            rim = named(wheel["rim"])
            if not any(material_of(rim, p) == rim_material for p in rim.data.polygons):
                raise StageError(f'{wheel["rim"]} has no faces in {rim_material}, so it is not the rim {key}.')
            rename(rim, f"Rim_{key}")
        else:
            faces = [p.index for p in part.data.polygons if material_of(part, p) == rim_material]
            rim = take_faces(part, faces, f"Rim_{key}")
        if rim is None:
            raise StageError(f'{wheel["part"]} has no faces in {rim_material}, so it is not the wheel {key}.')
        # A wheel of one piece with its brakes holds them by their materials.
        for kind in ("disc", "caliper"):
            material = spec["materials"].get(kind)
            if material and kind not in own:
                faces = [p.index for p in part.data.polygons if material_of(part, p) == material]
                own[kind] = take_faces(part, faces, f"{kind.capitalize()}_{key}")
                if own[kind] is None:
                    raise StageError(f'{wheel["part"]} has no faces in {material}, so the {kind} of {key} is missing.')
        tyre = part
        rename(tyre, f"Tyre_{key}")
        if any(material_of(tyre, p) != tyre_material for p in tyre.data.polygons):
            raise StageError(f"{tyre.name} still has faces that are neither {rim_material} nor {tyre_material}.")
        extras = [named(name) for name in wheel.get("with", [])]
        if extras:
            select([rim, *extras], active=rim)
            bpy.ops.object.join()
        for ob in (rim, tyre):
            drop_unused_slots(ob)

        # Straighten a steered wheel: turn it about the point it was steered about until its axle lies along X.
        pivot = steering_point(tyre)
        axle = axle_of(points(tyre))
        check_lean(key, math.degrees(math.asin(axle.z)), recipe)
        steer = math.atan2(axle.y, axle.x)
        if abs(steer) > math.radians(0.2):
            # Brakes that came with the wheel were steered with it.
            turn = Matrix.Translation(pivot) @ Matrix.Rotation(-steer, 4, "Z") @ Matrix.Translation(-pivot)
            move([rim, tyre, *own.values()], turn)
        resized = ""
        if "factory" in spec:
            resized, drop = to_factory(key, [rim, tyre, *own.values()], tyre, recipe)
            drops.append(drop)
        lo, hi = box([tyre])
        hub = (lo + hi) / 2
        diameter, width = hi.z - lo.z, hi.x - lo.x

        local = points(rim) - np.array(hub)  # measured now: under the empty, matrix_world updates later

        # The wheel: an empty in the middle of the hub, holding rim and tyre without moving them.
        empty = bpy.data.objects.new(f"Wheel_{key}", None)
        bpy.context.scene.collection.objects.link(empty)
        empty.empty_display_type = "PLAIN_AXES"
        empty.empty_display_size = diameter / 2
        empty.location = hub
        for ob in (rim, tyre):
            ob.data.transform(Matrix.Translation(-hub))
            ob.parent = empty
            ob.matrix_parent_inverse = Matrix()
            ob.location = (0, 0, 0)

        straightened = (
            f"{key}: straightened by {math.degrees(steer):.1f}°. {resized}"
            f"Hub at x {hub.x:+.3f}, y {hub.y:+.3f}, z {hub.z:.3f}. "
        )
        if own:
            # Brakes that came with the car keep their shape and take the plain colours of the app's brakes.
            if set(own) != {"disc", "caliper"}:
                raise StageError(f"The recipe names only the {', '.join(own)} of the wheel {key}: name disc and caliper.")
            wear(own["disc"], disc_paint)
            wear(own["caliper"], caliper_paint)
            rename(own["disc"], f"Disc_{key}")
            rename(own["caliper"], f"Caliper_{key}")
            lines.append(
                straightened + f"Tyre {diameter * 1000:.0f} × {width * 1000:.0f} mm. Its own disc and caliper are "
                f"Disc_{key} and Caliper_{key} now, in {disc_paint.name} and {caliper_paint.name}."
            )
            continue

        # The brakes: a disc inside the rim, behind its spokes, and a caliper over the disc's edge towards the rear.
        radial = np.hypot(local[:, 1], local[:, 2])
        across = local[:, 0] * (1 if hub.x > 0 else -1)  # along the axle, outwards
        disc_radius = brakes["disc_diameter_m"] / 2
        thickness, reach = brakes["disc_thickness_m"], brakes["caliper_reach_m"]
        deep, lip = disc_radius - brakes["caliper_depth_m"], disc_radius + brakes["caliper_lip_m"]
        level = (radial >= deep) & (radial <= lip + 0.01)  # the rim at the height of the caliper: its spokes
        if not level.any():
            raise StageError(f"The rim of {key} has nothing between the radii {deep:.3f} and {lip:.3f} m.")
        back_of_spokes = across[level].min()
        barrel = radial[(across < back_of_spokes - 0.01) & (radial > lip)]
        disc_middle = back_of_spokes - brakes["gap_m"] - reach - thickness / 2
        if not barrel.size or barrel.min() < lip + 0.008 or disc_middle - thickness / 2 - reach < across.min() + 0.005:
            raise StageError(f"The rim of {key} has no room for a brake of {brakes['disc_diameter_m']} m behind its spokes.")
        outward = 1 if hub.x > 0 else -1
        place = hub + Vector((outward * disc_middle, 0, 0))
        disc = add_object(f"Disc_{key}", ring_mesh(f"Disc_{key}", 0, disc_radius, thickness, 0, 360, 48), place, disc_paint)
        caliper = add_object(
            f"Caliper_{key}",
            ring_mesh(
                f"Caliper_{key}", disc_radius - brakes["caliper_depth_m"], disc_radius + brakes["caliper_lip_m"],
                thickness + 2 * reach, brakes["caliper_deg"] - brakes["caliper_span_deg"] / 2,
                brakes["caliper_span_deg"], 10,
            ),
            place,
            caliper_paint,
        )
        lines.append(
            straightened + f"Tyre {diameter * 1000:.0f} × {width * 1000:.0f} mm. {disc.name} {2 * disc_radius * 1000:.0f} mm, "
            f"{(barrel.min() - lip) * 1000:.0f} mm inside the rim, and {caliper.name} added."
        )
    if drops:
        # Smaller wheels carry the car lower: the hubs stay where they were in the arches.
        drop = sum(drops) / len(drops)
        ours = re.compile(r"^(Rim|Tyre|Disc|Caliper)_(FL|FR|RL|RR)$")
        body = [ob for ob in car_objects() if not ours.match(ob.name)]
        if body:
            move(body, Matrix.Translation((0, 0, -drop)))
        lines.append(f"The body came down by {drop * 1000:.0f} mm with the hubs. The car is {m(box(car_objects())[1].z)} high now.")
    for ob in bpy.context.scene.objects:
        if PIVOT in ob:
            del ob[PIVOT]
    hubs = {key: bpy.data.objects[f"Wheel_{key}"].location for key in WHEELS}
    for a, b in (("FL", "FR"), ("RL", "RR")):
        if abs(hubs[a].y - hubs[b].y) > 0.003 or abs(hubs[a].x + hubs[b].x) > 0.003 or abs(hubs[a].z - hubs[b].z) > 0.003:
            raise StageError(f"The wheels {a} and {b} do not mirror each other: " + "; ".join(lines))
    return lines


# --- 4. materials -----------------------------------------------------------------------------------------------------

# Blender's own values, which the glTF exporter writes as nothing. A coat of strength 0 whose roughness is not
# Blender's 0.03 still exports a clear coat, and the website then draws that part with a dearer material.
NEUTRAL = {"Coat Weight": 0.0, "Coat Roughness": 0.03, "Specular IOR Level": 0.5, "Specular Tint": (1, 1, 1, 1),
           "Emission Strength": 0.0, "Transmission Weight": 0.0, "IOR": 1.5}


def principled(material):
    for node in material.node_tree.nodes:
        if node.type == "BSDF_PRINCIPLED":
            return node
    raise StageError(f"The material {material.name} has no Principled BSDF.")


def gltf_output(material):
    """The node "glTF Material Output", which holds the ambient occlusion that the glTF importer found."""
    for node in material.node_tree.nodes:
        if node.type == "GROUP" and node.node_tree and node.node_tree.name in ("glTF Material Output", "glTF Settings"):
            return node
    return None


def unlink(material, socket_names):
    tree = material.node_tree
    nodes = [principled(material), gltf_output(material)]
    for node in nodes:
        if node is None:
            continue
        for name in socket_names:
            socket = node.inputs.get(name)
            if socket is not None:
                for link in list(socket.links):
                    tree.links.remove(link)


def drop_loose_nodes(material):
    """Deletes nodes whose results nobody uses any more, such as a picture that no longer feeds the material."""
    tree = material.node_tree
    changed = True
    while changed:
        changed = False
        for node in list(tree.nodes):
            if node.type in ("OUTPUT_MATERIAL", "GROUP") or node.type == "BSDF_PRINCIPLED":
                continue
            if not any(link for output in node.outputs for link in output.links):
                tree.nodes.remove(node)
                changed = True


def pictures_of(material):
    return [node.image for node in material.node_tree.nodes if node.type == "TEX_IMAGE" and node.image]


PLATE_MM = 3  # how thick a plate is, and so how far its face stands before the car


def add_plate(item):
    """Lays a blank number plate on the front or the rear of the car, in the middle and at the recipe's height:
    flat on what a look from there meets first, and level."""
    towards = Vector((0, 1 if item["on"] == "front" else -1, 0))
    start = Vector((0, 0, item["height_m"])) - towards * 10
    hit, place, normal, _, _, _ = bpy.context.scene.ray_cast(bpy.context.evaluated_depsgraph_get(), start, towards)
    if not hit:
        raise StageError(f'Nothing lies {item["height_m"]} m above the ground at the {item["on"]} for a plate.')
    out = normal if normal.dot(towards) < 0 else -normal
    across = Vector((0, 0, 1)).cross(out).normalized()
    up = out.cross(across)
    width, height = item["size_m"]
    thick = PLATE_MM / 1000
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bm.transform(Matrix.Diagonal((width, height, thick, 1)))
    turn = Matrix((across, up, out)).transposed().to_4x4()
    bm.transform(Matrix.Translation(place + out * (thick / 2)) @ turn)
    name = f"Plate_{item['on'].capitalize()}"
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    material = bpy.data.materials.get("Plate") or bpy.data.materials.new("Plate")
    add_object(name, mesh, (0, 0, 0), material)
    return f"Laid a blank plate of {width * 1000:.0f} × {height * 1000:.0f} mm on the {item['on']}: {item['why']}."


LINING_MM = 4  # how far the lining hangs inside the outer shell


def add_lining(item):
    """Hangs a lining into a cabin that has no ceiling and no pillars of its own: there the back of the outer shell
    shows, in the car's paint. The lining is a copy of the shell's faces in the recipe's box, turned round."""
    lo, hi = map(Vector, item["box"])
    bm = bmesh.new()
    for name in item["parts"]:
        ob = bpy.data.objects.get(name)
        if ob is None:
            raise StageError(f'The recipe lines the cabin after "{name}", but there is no such part.')
        copy = ob.data.copy()
        copy.transform(ob.matrix_world)
        bm.from_mesh(copy)
        bpy.data.meshes.remove(copy)
    outside = []
    for face in bm.faces:
        at = face.calc_center_median()
        if not all(lo[i] <= at[i] <= hi[i] for i in range(3)):
            outside.append(face)
    bmesh.ops.delete(bm, geom=outside, context="FACES")
    if not bm.faces:
        raise StageError("Nothing lies in the box that the recipe gives the lining.")
    # The import splits the shell where its picture or its shading does. Closed again, no gap opens there.
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bm.normal_update()
    for vert, inwards in [(vert, vert.normal * -LINING_MM / 1000) for vert in bm.verts]:
        vert.co += inwards
    bmesh.ops.reverse_faces(bm, faces=bm.faces)
    for face in bm.faces:
        face.material_index = 0
        face.smooth = True
    mesh = bpy.data.meshes.new("Interior_Lining")
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.clear()
    add_object("Interior_Lining", mesh, (0, 0, 0), bpy.data.materials[item["material"]])
    return f"Hung a lining of {len(mesh.polygons):,} triangles into the cabin: {item['why']}."


def stage_materials(recipe):
    lines = [add_plate(item) for item in recipe.get("plates", [])]
    if "lining" in recipe:
        lines.append(add_lining(recipe["lining"]))
    # The far level leaves these out: its glass is opaque, so nobody sees the cabin, and nobody would see the lamps.
    for key, prefix in (("inside", "Interior"), ("lamp_glass", "LampGlass")):
        for name in recipe.get(key, []):
            ob = bpy.data.objects.get(name)
            if ob is None:
                raise StageError(f'The recipe names the part "{name}" under "{key}", but there is no such part.')
            ob.name = f"{prefix}_{name}"
    in_use = {slot.material.name for ob in car_objects() for slot in ob.material_slots if slot.material}
    for old, spec in recipe["materials"].items():
        if old not in in_use:
            raise StageError(f'The recipe names the material "{old}", but no part uses it.')
        material = bpy.data.materials[old]
        if "plain" in spec:
            new = plain_material(spec["name"], spec["plain"])
            for ob in car_objects():
                for slot in ob.material_slots:
                    if slot.material == material:
                        slot.material = new
            lines.append(f"{old} → {spec['name']}: plain, without pictures.")
            continue
        material.name = spec["name"]
        unlink(material, spec.get("unlink", []))
        bsdf = principled(material)
        for name, value in {**NEUTRAL, **{k: v for k, v in spec.items() if k in ("Metallic", "Roughness")}}.items():
            socket = bsdf.inputs.get(name)
            if socket is not None and not socket.links:
                socket.default_value = value
        if not bsdf.inputs["Alpha"].links:
            bsdf.inputs["Alpha"].default_value = 1.0
            material.surface_render_method = "DITHERED"
        drop_loose_nodes(material)
        kept = ", ".join(sorted({img.name for img in pictures_of(material)})) or "no pictures"
        lines.append(f"{old} → {spec['name']}: keeps {kept}.")
    for ob in car_objects():
        for slot in ob.material_slots:
            if slot.material and slot.material.name not in recipe["material_names"]:
                raise StageError(f"{ob.name} still uses {slot.material.name}, which the recipe does not name.")
    bpy.data.orphans_purge(do_recursive=True)
    pictures = {img.name for mat in bpy.data.materials if mat.users for img in pictures_of(mat)}
    lines.append(f"The car now uses {len(pictures)} pictures (at most {MAX_PICTURES}).")
    return lines


# --- 5. lamps ---------------------------------------------------------------------------------------------------------


def picture_pixels(image):
    """A picture's pixels with the top row first, as image programs and the recipe count them: [y, x, rgba]."""
    width, height = image.size
    found = np.empty(width * height * 4, dtype=np.float32)
    image.pixels.foreach_get(found)
    return found.reshape(height, width, 4)[::-1]


def picture_node(socket):
    """The picture node that feeds a socket, through nodes in between such as a colour factor."""
    nodes = [link.from_node for link in socket.links]
    while nodes:
        node = nodes.pop(0)
        if node.type == "TEX_IMAGE":
            return node
        nodes += [link.from_node for put in node.inputs for link in put.links]
    raise StageError(f"No picture feeds {socket.name}.")


def glow_material(lens, name):
    """A copy of the lamps' material that glows with its own picture, or in its own colour when it has none. The
    website sets its colour and strength."""
    material = lens.copy()
    material.name = name
    bsdf = principled(material)
    if bsdf.inputs["Base Color"].links:
        base = picture_node(bsdf.inputs["Base Color"])
        material.node_tree.links.new(base.outputs["Color"], bsdf.inputs["Emission Color"])
    else:
        bsdf.inputs["Emission Color"].default_value = bsdf.inputs["Base Color"].default_value
    bsdf.inputs["Emission Strength"].default_value = 1.0
    return material


def faces_where(ob, pixels, rule, lens):
    """The faces of a material, such as that of the lamps, whose middle, in its picture, lies where the rule says, and
    above the height it gives: a fog lamp or a reflector lower down does not light up with the tail lights. A part may
    hold other materials too, as a body that holds its lamps does. Without a rule, all faces of the material."""
    if not rule:
        return [polygon.index for polygon in ob.data.polygons if material_of(ob, polygon) == lens]
    height, width = pixels.shape[:2]
    uv = ob.data.uv_layers.active.data
    found = []
    for polygon in ob.data.polygons:
        if material_of(ob, polygon) != lens:
            continue
        u = sum(uv[i].uv.x for i in polygon.loop_indices) / polygon.loop_total
        v = sum(uv[i].uv.y for i in polygon.loop_indices) / polygon.loop_total
        x, y = (u % 1) * width, (1 - v % 1) * height
        r, g, b, _ = pixels[min(int(y), height - 1), min(int(x), width - 1)]
        inside = True
        if "circles" in rule or "boxes" in rule:
            inside = any(math.hypot(x - cx, y - cy) <= radius for cx, cy, radius in rule.get("circles", []))
            inside |= any(x0 <= x < x1 and y0 <= y < y1 for x0, y0, x1, y1 in rule.get("boxes", []))
        if "red" in rule:
            inside = r > rule["red"] * max(g, b, 1e-4)
        for x0, y0, x1, y1 in rule.get("not_in", []):
            if x0 <= x < x1 and y0 <= y < y1:
                inside = False
        if inside and (ob.matrix_world @ polygon.center).z >= rule.get("above_m", -1.0):
            found.append(polygon.index)
    return found


def stage_lamps(recipe):
    spec = recipe["lamps"]
    lines = []
    for glow in spec["glow"]:
        # Lamps whose lenses have a material of their own name it, and may leave out the rule.
        lens = bpy.data.materials[glow.get("lens", spec["material"])]
        rule = glow.get("where")
        pixels = picture_pixels(picture_node(principled(lens).inputs["Base Color"]).image) if rule else None
        material = glow_material(lens, glow["material"])
        sides = {"L": [], "R": []}
        for name in glow["parts"]:
            part = named(name)
            faces = set(faces_where(part, pixels, rule, lens.name))
            if not faces:
                raise StageError(f"No face of {name} lies where the recipe looks for {glow['name']}.")
            part.data.materials.append(material)
            slot = len(part.data.materials) - 1
            middle = {}
            for i in faces:
                polygon = part.data.polygons[i]
                polygon.material_index = slot
                middle[i] = (part.matrix_world @ polygon.center).x
            pieces = split_off(part, {
                f"{glow['name']}_L_{name}": [i for i in faces if middle[i] > 0],  # left, seen from the driver's seat
                f"{glow['name']}_R_{name}": [i for i in faces if middle[i] < 0],
            })
            for piece_name, piece in pieces.items():
                sides[piece_name.split("_")[1]].append(piece)
            drop_unused_slots(part)
        for side, pieces in sides.items():
            if not pieces:
                raise StageError(f"There is no {glow['name']}_{side}: no glowing face lies on that side.")
            if len(pieces) > 1:
                select(pieces)
                bpy.ops.object.join()
                pieces = [bpy.context.view_layer.objects.active]
            rename(pieces[0], f"{glow['name']}_{side}")
            drop_unused_slots(pieces[0])
            lines.append(f"{glow['name']}_{side}: {triangles(pieces):,} triangles that glow with {material.name}.")
        left, right = (triangles([bpy.data.objects[f"{glow['name']}_{side}"]]) for side in "LR")
        if abs(left - right) > 0.1 * max(left, right):
            raise StageError(f"{glow['name']}_L and _R differ: {left:,} and {right:,} triangles. " + " ".join(lines))

    # Names with letters, digits and underscores only: Three.js removes dots and some other signs while loading.
    renamed = 0
    for collection in (bpy.data.objects, bpy.data.meshes, bpy.data.materials):
        for item in collection:
            if not GOOD_NAME.match(item.name):
                item.name = re.sub(r"[^A-Za-z0-9_]", "_", item.name)
                renamed += 1
    lines.append(f"Renamed {renamed} objects, meshes and materials to letters, digits and underscores only.")
    return lines


# --- 6. cover ---------------------------------------------------------------------------------------------------------


def dilate(mask, steps):
    for _ in range(steps):
        grown = mask.copy()
        grown[1:] |= mask[:-1]
        grown[:-1] |= mask[1:]
        grown[:, 1:] |= mask[:, :-1]
        grown[:, :-1] |= mask[:, 1:]
        mask = grown
    return mask


def cover_rows(pixels, area, threshold):
    """Lettering that is darker than its ground. In each row, a stretch of dark pixels takes the line from the light
    pixels just before it to those just after it. So it follows a ground that grows darker towards the ends, as the
    reflector between the Porsche's tail lights does, where the middle value of the whole row left lighter letters."""
    x0, y0, x1, y1 = area
    patch = pixels[y0:y1, x0:x1]
    red = patch[..., 0]
    dark = dilate(red < threshold * np.percentile(red, 85), 3)
    for row in range(patch.shape[0]):
        light = np.flatnonzero(~dark[row])
        if light.size < 8:
            raise StageError(f"Row {y0 + row} of {area} is nearly all lettering: make the area taller.")
        edges = np.diff(np.concatenate(([0], dark[row].astype(np.int8), [0])))
        for start, end in zip(np.flatnonzero(edges == 1), np.flatnonzero(edges == -1)):
            before, after = light[light < start][-8:], light[light >= end][:8]
            left = np.median(patch[row, before, :3], axis=0) if before.size else None
            right = np.median(patch[row, after, :3], axis=0) if after.size else None
            left, right = (right if left is None else left), (left if right is None else right)
            share = ((np.arange(start, end) - start + 0.5) / (end - start))[:, None]
            patch[row, start:end, :3] = left * (1 - share) + right * share
    return int(dark.sum())


def cover_columns(pixels, area, band):
    """Lettering on vertical stripes, such as the ribs of a headlight lens: each column of the area runs from its
    value just above the area to its value just below."""
    x0, y0, x1, y1 = area
    above = np.median(pixels[y0 - band:y0 - 2, x0:x1, :3], axis=0)
    below = np.median(pixels[y1 + 2:y1 + band, x0:x1, :3], axis=0)
    share = ((np.arange(y0, y1) - y0 + 0.5) / (y1 - y0))[:, None, None]
    pixels[y0:y1, x0:x1, :3] = above[None] * (1 - share) + below[None] * share
    return (x1 - x0) * (y1 - y0)


def cover_ring(pixels, ring, fill, feather):
    """Lettering round a tyre's side wall, which lies as a ring in the picture. "median" gives each distance from the
    middle the middle colour of the ring there. Light letters that fill half of the ring would win there: "dark" takes
    the colour that nine tenths of the ring are lighter than. "flat" makes a normal map flat, so that nothing stands
    out."""
    cx, cy, inner, outer = ring
    height, width = pixels.shape[:2]
    ys, xs = np.mgrid[0:height, 0:width]
    distance = np.hypot(xs + 0.5 - cx, ys + 0.5 - cy)
    inside = (distance >= inner) & (distance <= outer)
    weight = np.clip(np.minimum(distance - inner, outer - distance) / feather, 0, 1)[..., None]
    if fill == "flat":
        target = np.broadcast_to(np.array([0.5, 0.5, 1.0], dtype=np.float32), pixels[..., :3].shape)
    else:
        target = pixels[..., :3].copy()
        rows, cols = np.nonzero(inside)
        whole = np.floor(distance[rows, cols]).astype(int)
        order = np.argsort(whole, kind="stable")
        rows, cols, whole = rows[order], cols[order], whole[order]
        starts = np.flatnonzero(np.diff(whole, prepend=-1))
        for start, end in zip(starts, [*starts[1:], len(whole)]):
            r, c = rows[start:end], cols[start:end]
            target[r, c] = np.percentile(pixels[r, c, :3], 10 if fill == "dark" else 50, axis=0)
    pixels[..., :3] = np.where(inside[..., None], pixels[..., :3] * (1 - weight) + target * weight, pixels[..., :3])
    return int(inside.sum())


def cover_disc(pixels, disc, fill, feather, band):
    """A badge in a circle, such as the maker's roundel on a wheel's centre cap: middle x and y, and radius. "outside"
    gives the circle the middle colour of a band just outside it; "flat" makes a normal map flat. The last pixels
    inside the edge blend into what lies outside, over the distance `feather`."""
    cx, cy, radius = disc
    height, width = pixels.shape[:2]
    reach = radius + band + 1
    x0, x1 = max(int(cx - reach), 0), min(int(cx + reach) + 1, width)
    y0, y1 = max(int(cy - reach), 0), min(int(cy + reach) + 1, height)
    patch = pixels[y0:y1, x0:x1]
    ys, xs = np.mgrid[y0:y1, x0:x1]
    distance = np.hypot(xs + 0.5 - cx, ys + 0.5 - cy)
    inside = distance <= radius
    if fill == "flat":
        target = np.array([0.5, 0.5, 1.0], dtype=np.float32)
    else:
        target = np.median(patch[(distance > radius) & (distance <= radius + band), :3], axis=0)
    weight = np.clip((radius - distance) / feather, 0, 1)[..., None]
    patch[..., :3] = np.where(inside[..., None], patch[..., :3] * (1 - weight) + target * weight, patch[..., :3])
    return int(inside.sum())


def find_picture(stem):
    for image in bpy.data.images:
        names = {image.name, os.path.splitext(image.name)[0], os.path.splitext(os.path.basename(image.filepath))[0]}
        if stem in names:
            return image
    raise StageError(f'The recipe covers lettering in the picture "{stem}", but the file has no such picture.')


def stage_cover(recipe):
    if not bpy.data.filepath:
        raise StageError("Save the file first: the covered pictures go into a folder beside it.")
    folder = os.path.join(os.path.dirname(bpy.data.filepath), "textures")
    os.makedirs(folder, exist_ok=True)
    by_picture = {}
    for item in recipe["cover"]:
        by_picture.setdefault(item["picture"], []).append(item)
    lines = []
    for stem, items in by_picture.items():
        image = find_picture(stem)
        width, height = image.size
        pixels = picture_pixels(image).copy()
        for item in items:
            if "rows" in item:
                count = cover_rows(pixels, item["rows"], item.get("dark", 0.55))
            elif "columns" in item:
                count = cover_columns(pixels, item["columns"], item.get("band", 14))
            elif "disc" in item:
                count = cover_disc(pixels, item["disc"], item["fill"], item.get("feather", 4), item.get("band", 30))
            else:
                count = cover_ring(pixels, item["ring"], item["fill"], item.get("feather", 10))
            lines.append(f"{stem}: covered {item['what']} ({count:,} pixels).")
        covered = bpy.data.images.new(f"{stem}_covered", width, height, alpha=True)
        covered.colorspace_settings.name = image.colorspace_settings.name
        covered.pixels.foreach_set(np.ascontiguousarray(pixels[::-1]).ravel())
        covered.filepath_raw = os.path.join(folder, f"{stem}_covered.png")
        covered.file_format = "PNG"
        covered.save()
        image.user_remap(covered)
    bpy.data.orphans_purge(do_recursive=True)
    lines.append(f"The covered pictures are in {folder}. The materials use them now.")
    return lines


# --- 7. check ---------------------------------------------------------------------------------------------------------


def paint_middle():
    """How far the middle of what wears the body paint lies to the left of the middle of the car, in metres."""
    across = []
    for ob in car_objects():
        painted = {i for p in ob.data.polygons if material_of(ob, p) == "Body_Paint" for i in p.vertices}
        across.extend(points(ob)[sorted(painted), 0] if painted else [])
    return (min(across) + max(across)) / 2


def stage_check(recipe):
    problems = []
    objects = {ob.name: ob for ob in bpy.context.scene.objects}
    for key in WHEELS:
        wheel = objects.get(f"Wheel_{key}")
        if wheel is None or wheel.type != "EMPTY":
            problems.append(f"Wheel_{key} is missing, or it is not an empty.")
            continue
        if any(abs(s - 1) > 1e-6 for s in wheel.scale) or any(abs(r) > 1e-6 for r in wheel.rotation_euler):
            problems.append(f"Wheel_{key} is turned or scaled.")
        children = {child.name for child in wheel.children}
        for name in (f"Rim_{key}", f"Tyre_{key}"):
            if name not in children:
                problems.append(f"{name} is not a child of Wheel_{key}.")
        for name in (f"Disc_{key}", f"Caliper_{key}"):
            if name not in objects:
                problems.append(f"{name} is missing.")
            elif objects[name].parent is not None:
                problems.append(f"{name} must stand beside the wheel, not inside it.")
    for name in ("Headlight_L", "Headlight_R", "Taillight_L", "Taillight_R"):
        if name not in objects:
            problems.append(f"{name} is missing.")
    used = {slot.material.name: slot.material for ob in car_objects() for slot in ob.material_slots if slot.material}
    for name in ("Body_Paint", "Glass", "Caliper_Paint", "Headlight_Glow", "Taillight_Glow", "Rim_Metal", "Tyre_Rubber"):
        if name not in used:
            problems.append(f"No part uses the material {name}.")
    for name in ("Body_Paint", "Glass"):
        if name in used and pictures_of(used[name]):
            problems.append(f"{name} has a picture: it would tint every paint.")
    for item in [*objects.values(), *used.values()]:
        if not GOOD_NAME.match(item.name):
            problems.append(f'"{item.name}" has signs other than letters, digits and underscores.')
    pictures = {img.name for mat in used.values() for img in pictures_of(mat)}
    if len(pictures) > MAX_PICTURES:
        problems.append(f"The car uses {len(pictures)} pictures, more than {MAX_PICTURES}.")
    for ob in car_objects():
        local = ob.matrix_local if ob.parent else ob.matrix_world
        if ob.name.split("_")[0] in ("Disc", "Caliper"):
            continue
        if any(abs(local[i][j] - (1 if i == j else 0)) > 1e-5 for i in range(4) for j in range(4)):
            problems.append(f"{ob.name} still has a position, rotation or scale of its own: apply it (Ctrl+A).")
    hubs = {key: objects[f"Wheel_{key}"].location for key in WHEELS if f"Wheel_{key}" in objects}
    lines = []
    if len(hubs) == 4:
        front = (hubs["FL"].y + hubs["FR"].y) / 2
        rear = (hubs["RL"].y + hubs["RR"].y) / 2
        if not front < 0 < rear or abs(front + rear) > 0.001:
            problems.append("The origin does not lie midway between the axles, or the nose does not point to -Y.")
        ground = box([objects[f"Tyre_{key}"] for key in WHEELS if f"Tyre_{key}" in objects])[0].z
        if abs(ground) > 0.001:
            problems.append(f"The tyres stand at Z = {ground:.4f}, not on 0.")
        lines.append(f"Wheelbase {m(rear - front)}, tyres on Z = {ground:+.4f}.")
        # The wheels stand on both sides alike since their own stage, so the middle of the car is X = 0.
        beside = paint_middle() if "Body_Paint" in used else 0
        if abs(beside) > 0.003:
            problems.append(f"The body stands {abs(beside) * 1000:.0f} mm beside the middle of the wheels.")
    lines.append(f"{len(car_objects())} parts, {triangles(car_objects()):,} triangles, {len(pictures)} pictures, "
                 f"materials: {', '.join(sorted(used))}.")
    if problems:
        raise StageError("\n".join(problems))
    lines.append("Everything the website looks for is there.")
    return lines


# --- 8. export --------------------------------------------------------------------------------------------------------


def stage_export(recipe):
    stage_check(recipe)
    runpy.run_path(os.path.join(HERE, "export.py"))
    target = os.path.join(os.path.dirname(bpy.data.filepath), "export.glb")
    return [f"Wrote {target} ({os.path.getsize(target) / 1e6:.1f} MB). Next: node assets/pipeline/build-car.mjs."]


STAGES = [
    ("tidy", "Tidy", stage_tidy),
    ("size", "Size", stage_size),
    ("wheels", "Wheels and brakes", stage_wheels),
    ("materials", "Materials", stage_materials),
    ("lamps", "Lamps", stage_lamps),
    ("cover", "Cover lettering", stage_cover),
    ("check", "Check", stage_check),
    ("export", "Export", stage_export),
]


# --- running the stages -----------------------------------------------------------------------------------------------


def recipe_path():
    slug = os.path.basename(os.path.dirname(bpy.data.filepath)) if bpy.data.filepath else ""
    return os.path.join(HERE, "cars", f"{slug}.json"), slug


def load_recipe():
    path, slug = recipe_path()
    if not slug:
        raise StageError("Save the file as assets/source/<slug>/work.blend first: the folder's name finds the recipe.")
    if not os.path.exists(path):
        raise StageError(f"There is no recipe for {slug}: {path} is missing.")
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def done(scene):
    return [key for key in scene.get(DONE, "").split(",") if key]


def panel_rows(scene):
    """What the panel shows for each stage, in order, as (number, key, title, state). "done" is a tick in place of the
    button, because the stage must not run twice. "ready" is a button, "waiting" one that cannot be clicked yet.
    Check changes nothing and keeps its button: "passed" puts a tick on it while the last Check passed."""
    finished = done(scene)
    rows, ready = [], True
    for number, (key, title, _) in enumerate(STAGES, 1):
        if key in finished and key != "check":
            state = "done"
        else:
            state = ("passed" if key == "check" and scene.get(CHECKED) else "ready") if ready else "waiting"
            if key != "check":
                ready = False
        rows.append((number, key, title, state))
    return rows


def run(key):
    """Runs one stage after the ones before it, and keeps what it said in the file."""
    scene = bpy.context.scene
    keys = [k for k, _, _ in STAGES]
    if key not in keys:
        raise StageError(f'There is no stage "{key}". The stages are: {", ".join(keys)}.')
    finished = done(scene)
    if key != "check" and key in finished:
        raise StageError(f"The stage {key} ran already. Edit > Undo goes back.")
    missing = [k for k in keys[: keys.index(key)] if k not in finished and k != "check"]
    if missing:
        raise StageError(f"Run {missing[0]} first.")
    if bpy.context.object is not None and bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    title = dict((k, t) for k, t, _ in STAGES)[key]
    try:
        lines = dict((k, f) for k, _, f in STAGES)[key](load_recipe())
    except StageError as error:
        scene[REPORT] = f"{title} failed:\n{error}"
        scene[FAILED] = True
        scene[CHECKED] = False
        raise
    scene[FAILED] = False
    scene[CHECKED] = key in ("check", "export")
    if key not in finished:
        scene[DONE] = ",".join([*finished, key])
    scene[REPORT] = f"{title}:\n" + "\n".join(lines)
    for line in [f"--- {title}", *lines]:
        print(line)
    return lines


class LONGHALL_OT_stage(bpy.types.Operator):
    """Runs the next stage of preparing the car"""

    bl_idname = "longhall.stage"
    bl_label = "Run a stage"
    bl_options = {"REGISTER", "UNDO"}
    stage: bpy.props.StringProperty()

    def execute(self, context):
        try:
            lines = run(self.stage)
        except StageError as error:
            self.report({"ERROR"}, str(error).splitlines()[0])
            return {"CANCELLED"}
        self.report({"INFO"}, lines[-1])
        return {"FINISHED"}


class LONGHALL_PT_car(bpy.types.Panel):
    bl_label = "Prepare a car"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Longhall"

    def draw(self, context):
        layout = self.layout
        path, slug = recipe_path()
        layout.label(text=f"Recipe: {slug}.json" if os.path.exists(path) else "No recipe: save as <slug>/work.blend")
        column = layout.column(align=True)
        for number, key, title, state in panel_rows(context.scene):
            row = column.row()
            if state == "done":
                row.label(text=f"{number}. {title}", icon="CHECKMARK")
                continue
            row.enabled = state != "waiting"
            icon = "CHECKMARK" if state == "passed" else "NONE"
            row.operator("longhall.stage", text=f"{number}. {title}", icon=icon).stage = key
        if context.scene.get(FAILED):
            layout.operator("wm.revert_mainfile", text="Go back to the saved file", icon="FILE_REFRESH")
        report = layout.box().column(align=True)
        for line in context.scene.get(REPORT, "Nothing has run yet.").splitlines():
            for part in textwrap.wrap(line, 60) or [""]:
                report.label(text=part)


def main():
    if not bpy.app.background:
        for cls in (LONGHALL_OT_stage, LONGHALL_PT_car):
            if hasattr(bpy.types, cls.__name__):
                bpy.utils.unregister_class(getattr(bpy.types, cls.__name__))
            bpy.utils.register_class(cls)
        return
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    keys = [k for k, _, _ in STAGES]
    if "--through" in args:
        last = args[args.index("--through") + 1]
        wanted = [k for k in keys[: keys.index(last) + 1] if k not in done(bpy.context.scene) or k == "check"]
    else:
        wanted = args[args.index("--stages") + 1].split(",") if "--stages" in args else []
    try:
        for key in wanted:
            run(key)
    except StageError as error:
        print(f"prepare_car.py: {error}", file=sys.stderr)
        sys.exit(1)
    if "--save-as" in args:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(args[args.index("--save-as") + 1]))
    elif "--save" in args:
        bpy.ops.wm.save_mainfile()


main()
