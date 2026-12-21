"""Puts the rim of a prepared car into a file of its own, which other cars can wear (section 3.4 of PLAN.md). From the
repository's folder, with the car's Blender file and the rim's name, such as mesh or turbo:

    & $blender --background assets/source/<slug>/work.blend --python-exit-code 1 --python assets/blender/export_rim.py -- <name>

It takes the car's front left rim, Rim_FL. The stage "wheels" of prepare_car.py left it inside Wheel_FL, around the
middle of the hub, with its outer face along +X, the car's left side: just as the website wants a rim. Only the rim
stays, as the object Rim, and is saved as assets/source/rims/<name>/work.blend, with export.glb beside it, written
as export.py writes every model. The car's own file stays as it was: nothing is saved there. Then:

    node assets/pipeline/build-car.mjs rims/<name> v1

The website measures the rim of the car that puts it on, gives this one the same diameter and width, and turns it
round on the right-hand side.
"""

import os
import re
import runpy
import sys

import bpy
from mathutils import Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
SOURCES = os.path.normpath(os.path.join(HERE, "..", "source"))
NAME = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")


class RimError(RuntimeError):
    """The rim cannot be taken from this file. It says why in words a person can act on."""


def take_rim():
    """Leaves only Rim_FL in the file, as the object Rim around the origin. Returns it."""
    wheel, rim = bpy.data.objects.get("Wheel_FL"), bpy.data.objects.get("Rim_FL")
    if wheel is None or rim is None or rim.parent != wheel or rim.type != "MESH":
        raise RimError(
            "This file is no prepared car: it needs the mesh Rim_FL inside Wheel_FL. "
            "Run the stages of prepare_car.py on it first."
        )
    local = rim.matrix_local
    if any(abs(local[i][j] - (1 if i == j else 0)) > 1e-6 for i in range(4) for j in range(4)):
        raise RimError(
            "Rim_FL has a position, rotation or scale of its own inside Wheel_FL, so it does not lie around the hub. "
            "The stage Check of prepare_car.py finds out why."
        )
    worn = [slot.material.name for slot in rim.material_slots if slot.material]
    foreign = [name for name in worn if not name.startswith("Rim_")]
    if not worn or foreign:
        raise RimError(
            f"Rim_FL wears {', '.join(foreign) or 'no material'}. The materials of a rim start with Rim_, so that "
            "the website can hide a car's own rims when it puts on another."
        )
    rim.parent = None
    rim.matrix_world = Matrix.Identity(4)
    for other in [ob for ob in bpy.data.objects if ob != rim]:
        bpy.data.objects.remove(other, do_unlink=True)
    rim.name = rim.data.name = "Rim"
    bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
    return rim


def cut(name, sources=SOURCES):
    """Saves the front left rim of the open car as <sources>/rims/<name>/work.blend and export.glb. Returns what it
    did, line by line."""
    if not NAME.match(name):
        raise RimError(f'"{name}" cannot be a folder of the website: use small letters, digits and hyphens.')
    car = os.path.basename(os.path.dirname(bpy.data.filepath)) or "the open file"
    rim = take_rim()
    corners = [vertex.co for vertex in rim.data.vertices]
    low = [min(corner[k] for corner in corners) for k in range(3)]
    high = [max(corner[k] for corner in corners) for k in range(3)]
    across = max(high[1] - low[1], high[2] - low[2])
    triangles = sum(len(polygon.vertices) - 2 for polygon in rim.data.polygons)
    materials = [slot.material for slot in rim.material_slots if slot.material]
    pictures = sorted(
        {node.image.name for m in materials if m.node_tree for node in m.node_tree.nodes
         if node.type == "TEX_IMAGE" and node.image}
    )

    folder = os.path.join(sources, "rims", name)
    os.makedirs(folder, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(folder, "work.blend"))
    runpy.run_path(os.path.join(HERE, "export.py"))
    target = os.path.join(folder, "export.glb")
    lines = [
        f"The rim of {car}: {triangles:,} triangles, {across * 1000:.0f} mm across, "
        f"{(high[0] - low[0]) * 1000:.0f} mm wide, from x {low[0] * 1000:+.0f} to {high[0] * 1000:+.0f} mm.",
        f"Materials: {', '.join(m.name for m in materials)}. Pictures: {', '.join(pictures) or 'none'}.",
        f"Wrote {target} ({os.path.getsize(target) / 1e6:.2f} MB). "
        f"Next: node assets/pipeline/build-car.mjs rims/{name} v1",
    ]
    for line in lines:
        print(line)
    return lines


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if len(args) != 1:
        print("export_rim.py: give the rim's name after --, such as -- mesh", file=sys.stderr)
        sys.exit(1)
    try:
        cut(args[0])
    except RimError as error:
        print(f"export_rim.py: {error}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
