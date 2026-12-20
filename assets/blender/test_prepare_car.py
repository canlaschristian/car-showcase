"""Checks the picture work of prepare_car.py on pictures that it makes up. Blender runs it, because the script
needs bpy:

    blender --background --factory-startup --python-exit-code 1 --python assets/blender/test_prepare_car.py

It runs only on a computer with Blender, so not on GitHub. Loaded without "--", prepare_car.py runs no stage.
"""

import importlib.util
import os

import numpy as np

here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("prepare_car", os.path.join(here, "prepare_car.py"))
prepare_car = importlib.util.module_from_spec(spec)
spec.loader.exec_module(prepare_car)


def check(condition, message):
    if not condition:
        raise AssertionError(message)


def fading_ground(width, height):
    """A dark red ground that is lighter in the middle than at both ends, as the reflector between the tail lights
    of the Porsche is: 46 of 255 in the middle and 38 at the ends."""
    across = np.linspace(-1, 1, width, dtype=np.float32)
    pixels = np.zeros((height, width, 4), dtype=np.float32)
    pixels[..., 0] = (46 - 8 * across**2)[None, :] / 255
    pixels[..., 3] = 1
    return pixels


# Lettering on a ground that fades: each covered letter must take the ground beside it, near an end as in the
# middle. A letter that takes the middle value of its whole row stays visible as a lighter shape near the ends.
ground = fading_ground(400, 40)
pixels = ground.copy()
for start in (180, 350):  # one letter in the middle, one near the end
    pixels[15:21, start : start + 30, 0] = 10 / 255
count = prepare_car.cover_rows(pixels, (0, 0, 400, 40), 0.55)
check(count > 2 * 6 * 30, f"cover_rows covered {count} pixels, fewer than the two letters have.")
worst = float(np.abs(pixels[..., :3] - ground[..., :3]).max() * 255)
check(worst <= 1, f"The covered letters differ from the ground beside them by up to {worst:.1f} of 255.")

print("prepare_car.py: all checks passed")
