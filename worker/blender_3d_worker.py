"""Blender 4.4 / 5.x version-safe headless 3D RGBA overlay & GLB importer script.

Invocation:
  blender -b --factory-startup --disable-autoexec --python-exit-code 1 \
    --python worker/blender_3d_worker.py -- blueprint.json output_dir
"""

from __future__ import annotations

import json
import sys
from pathlib import Path


def _get_fcurves(action):
    import bpy  # type: ignore

    if bpy.app.version >= (4, 4, 0) and hasattr(action, "slots") and len(action.slots) > 0:
        from bpy_extras.anim_utils import action_get_channelbag_for_slot  # type: ignore

        channelbag = action_get_channelbag_for_slot(action, action.slots[0])
        if channelbag is not None:
            return channelbag.fcurves
    return action.fcurves


def render_3d_overlay(blueprint_path: str, out_dir: str) -> None:
    import bpy  # type: ignore

    blueprint = json.loads(Path(blueprint_path).read_text(encoding="utf-8"))
    out_path = Path(out_dir)
    out_path.mkdir(parents=True, exist_ok=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene

    canvas = blueprint["canvas"]
    fps = int(canvas.get("fps", 60))
    scene.render.resolution_x = int(canvas.get("width", 1080))
    scene.render.resolution_y = int(canvas.get("height", 1920))
    scene.render.fps = fps

    # Version-safe EEVEE engine identifier for Blender 4.4 vs 5.x
    scene.render.engine = "BLENDER_EEVEE" if bpy.app.version >= (5, 0, 0) else "BLENDER_EEVEE_NEXT"
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Standard"

    # Motion blur shutter conversion from degrees -> Blender 0..1 factor
    rig = blueprint.get("camera3DRig", {})
    shutter_deg = float(rig.get("shutterAngleDeg", 180.0))
    scene.render.use_motion_blur = shutter_deg > 0
    scene.render.motion_blur_shutter = max(0.0, min(2.0, shutter_deg / 360.0))

    img = scene.render.image_settings
    if hasattr(img, "media_type"):
        img.media_type = "IMAGE"
    img.file_format = "PNG"
    img.color_mode = "RGBA"

    # Build camera
    cam_data = bpy.data.cameras.new("VeloxCam")
    cam_data.lens = float(rig.get("lensMm", 50.0))
    cam_data.sensor_width = float(rig.get("sensorWidthMm", 36.0))
    cam_data.sensor_fit = str(rig.get("sensorFit", "HORIZONTAL"))
    cam_obj = bpy.data.objects.new("Camera_3D", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    cam_obj.location = (0.0, -6.0, 0.2)
    cam_obj.rotation_euler = (1.55, 0.0, 0.0)

    # Key lighting
    light_data = bpy.data.lights.new("KeyLight", type="AREA")
    light_data.energy = 180.0
    light_obj = bpy.data.objects.new("KeyLight", light_data)
    scene.collection.objects.link(light_obj)
    light_obj.location = (2.5, -3.5, 3.0)

    # Build 3D extruded hero text from first text clip or import GLB asset
    hero_text = blueprint.get("title", "VELOX").upper()[:16]
    for track in blueprint.get("tracks", []):
        if track.get("type") == "text" and track.get("clips"):
            t_data = track["clips"][0].get("text")
            if t_data and t_data.get("content"):
                hero_text = str(t_data["content"])[:20]
                break

    glb_assets = [a for a in blueprint.get("mediaRegistry", []) if a.get("type") == "model_3d_glb" and a.get("localPath")]
    if glb_assets:
        bpy.ops.import_scene.gltf(filepath=glb_assets[0]["localPath"])
        target_obj = bpy.context.selected_objects[0]
    else:
        font_curve = bpy.data.curves.new(name="HeroTextCurve", type="FONT")
        font_curve.body = hero_text
        font_curve.extrude = 0.08
        font_curve.bevel_depth = 0.015
        font_curve.align_x = "CENTER"
        font_curve.align_y = "CENTER"
        target_obj = bpy.data.objects.new("Hero3DText", font_curve)
        scene.collection.objects.link(target_obj)

    target_obj.location = (0.0, 0.0, 0.0)
    scene.frame_start = 1
    scene.frame_end = min(fps * 2, 120)

    cam_obj.keyframe_insert(data_path="location", frame=1)
    cam_obj.location = (0.0, -4.6, 0.2)
    cam_obj.keyframe_insert(data_path="location", frame=scene.frame_end)

    if cam_obj.animation_data and cam_obj.animation_data.action:
        for fc in _get_fcurves(cam_obj.animation_data.action):
            for kp in fc.keyframe_points:
                kp.interpolation = "BEZIER"

    scene.render.filepath = str(out_path / "frame_")
    bpy.ops.render.render(animation=True)


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    if len(argv) < 2:
        raise SystemExit("Usage: blender ... --python blender_3d_worker.py -- blueprint.json out_dir")
    render_3d_overlay(argv[0], argv[1])
