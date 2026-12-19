"""Writes the file that is open in Blender as export.glb into the same folder (section 3.5 of PLAN.md).

    blender --background assets/source/hall/work.blend --python-exit-code 1 --python assets/blender/export.py

The result is not compressed. assets/pipeline/build-car.mjs does that, in one place for all models.
"""

import os

import bpy

if not bpy.data.filepath:
    raise RuntimeError("Save the file first: export.glb goes into the folder of the .blend file.")

target = os.path.join(os.path.dirname(bpy.data.filepath), "export.glb")
bpy.ops.export_scene.gltf(
    filepath=target,
    export_format="GLB",
    export_yup=True,  # Blender's Z-up becomes the website's Y-up
    export_apply=True,  # with modifiers applied
    export_extras=True,  # custom properties, for example width_m of a wall
    # Attributes whose names start with "_", such as the share of light around that reaches each face of the steel
    export_attributes=True,
    export_image_format="AUTO",
    export_cameras=False,
    export_lights=False,
    export_animations=False,
    export_draco_mesh_compression_enable=False,
)
print(f"Saved {target}")
