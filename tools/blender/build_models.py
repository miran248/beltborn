"""Build beltborn's custom Blender hero assets.

Run headless from the repository root:

    blender -b -P tools/blender/build_models.py

Outputs (Z-up GLB, world units matching src/config.ts sector coordinates):
    assets/models/hero/ship.glb
    assets/models/hero/station.glb
    assets/models/hero/nine.glb
    assets/models/hero/marrow.glb
    assets/models/hero/vess.glb
and renders the dialogue portraits:
    assets/portraits/nine.png
    assets/portraits/marrow.png
    assets/portraits/vess.png

Blender is a build-time art tool only; it is not a runtime dependency of the
game. The script is deterministic so the committed assets can be rebuilt.
"""

import math
import os
import bpy
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
MODELS_DIR = os.path.join(ROOT, 'assets', 'models', 'hero')
PORTRAITS_DIR = os.path.join(ROOT, 'assets', 'portraits')


def srgb_channel(value):
    if value <= 0.04045:
        return value / 12.92
    return ((value + 0.055) / 1.055) ** 2.4


def hex_to_linear(hex_color):
    hex_color = hex_color.lstrip('#')
    r = int(hex_color[0:2], 16) / 255.0
    g = int(hex_color[2:4], 16) / 255.0
    b = int(hex_color[4:6], 16) / 255.0
    return (srgb_channel(r), srgb_channel(g), srgb_channel(b), 1.0)


MATERIALS = {}


def get_material(name, hex_color, emission_strength=0.0):
    key = (name, hex_color, emission_strength)
    if key in MATERIALS:
        return MATERIALS[key]
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    bsdf = material.node_tree.nodes.get('Principled BSDF')
    if bsdf is not None:
        color = hex_to_linear(hex_color)
        bsdf.inputs['Base Color'].default_value = color
        bsdf.inputs['Roughness'].default_value = 0.85
        if 'Metallic' in bsdf.inputs:
            bsdf.inputs['Metallic'].default_value = 0.0
        if emission_strength > 0 and 'Emission Color' in bsdf.inputs:
            bsdf.inputs['Emission Color'].default_value = color
            bsdf.inputs['Emission Strength'].default_value = emission_strength
    # Workbench portrait renderer colours from the viewport display colour.
    material.diffuse_color = hex_to_linear(hex_color)
    MATERIALS[key] = material
    return material


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATERIALS.clear()


def assign(obj, material):
    obj.data.materials.clear()
    obj.data.materials.append(material)
    return obj


def apply_transform(obj, location=False, rotation=True, scale=True):
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.transform_apply(location=location, rotation=rotation, scale=scale)
    obj.select_set(False)


def shade_flat(obj):
    for polygon in obj.data.polygons:
        polygon.use_smooth = False


def add_box(name, size, loc, material, rotation=(0, 0, 0), bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (size[0], size[1], size[2])
    obj.rotation_euler = rotation
    apply_transform(obj)
    if bevel > 0:
        mod = obj.modifiers.new('bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = 1
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
    shade_flat(obj)
    return assign(obj, material)


def add_cylinder(name, radius, depth, loc, material, rotation=(0, 0, 0), vertices=8):
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=vertices, radius=radius, depth=depth, location=loc
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.rotation_euler = rotation
    apply_transform(obj)
    shade_flat(obj)
    return assign(obj, material)


def add_cone(name, radius1, radius2, depth, loc, material, rotation=(0, 0, 0), vertices=8):
    bpy.ops.mesh.primitive_cone_add(
        vertices=vertices,
        radius1=radius1,
        radius2=radius2,
        depth=depth,
        location=loc,
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.rotation_euler = rotation
    apply_transform(obj)
    shade_flat(obj)
    return assign(obj, material)


def add_sphere(name, radius, loc, material, scale=(1, 1, 1), subdivisions=1):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdivisions, radius=radius, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    apply_transform(obj)
    shade_flat(obj)
    return assign(obj, material)


def add_ring(name, outer_radius, inner_radius, height, loc, material, segments=16):
    """Low-poly extruded ring (annulus) lying in the XY plane."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    verts = []
    for index in range(segments):
        angle = (index / segments) * math.pi * 2
        ca, sa = math.cos(angle), math.sin(angle)
        verts.append((ca * outer_radius, sa * outer_radius, 0.0))
        verts.append((ca * inner_radius, sa * inner_radius, 0.0))
    faces = []
    for index in range(segments):
        nxt = (index + 1) % segments
        o0, i0 = index * 2, index * 2 + 1
        o1, i1 = nxt * 2, nxt * 2 + 1
        faces.append((o0, o1, i1, i0))
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj.location = loc
    # Solidify for thickness.
    mod = obj.modifiers.new('solidify', 'SOLIDIFY')
    mod.thickness = height
    mod.offset = 0
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    apply_transform(obj)
    shade_flat(obj)
    return assign(obj, material)


def join(objects, name):
    """Join objects into one and put its origin at the world origin."""
    for obj in bpy.context.selected_objects:
        obj.select_set(False)
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = name
    # Move the object's origin to the world origin without moving geometry.
    bpy.context.scene.cursor.location = (0, 0, 0)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    joined.select_set(False)
    return joined


def export_glb(name):
    path = os.path.join(MODELS_DIR, name)
    os.makedirs(MODELS_DIR, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        export_yup=False,
        export_apply=True,
        export_cameras=False,
        export_lights=False,
        export_extras=False,
    )
    print('wrote', path)


# ---------------------------------------------------------------------------
# Hero models (all Z-up, ground at z=0, nose / front toward +X)
# ---------------------------------------------------------------------------


def build_ship():
    reset_scene()
    parts = []
    hull = get_material('hull_amber', '#f2a23a')
    hull_light = get_material('hull_cream', '#f7e2b4')
    accent = get_material('accent_teal', '#2fb6a8')
    dark = get_material('dark_metal', '#28324a')
    canopy = get_material('canopy_glass', '#8be9ff', emission_strength=0.6)
    glow = get_material('engine_glow', '#ff7a59', emission_strength=0.9)
    beacon = get_material('beacon_red', '#ff4d4d', emission_strength=1.0)

    # Fuselage: chunky low-poly body, nose pointing +X.
    parts.append(add_box('belly', (20, 11, 5), (-1, 0, 3.2), hull, bevel=1.2))
    parts.append(add_box('back', (14, 8, 4), (-3, 0, 6.4), hull_light, bevel=1.0))
    parts.append(add_cone('nose', 5.6, 2.4, 8, (13, 0, 3.4), accent, rotation=(0, math.pi / 2, 0), vertices=8))
    # Cockpit canopy.
    parts.append(add_sphere('canopy', 4.2, (6.5, 0, 7.6), canopy, scale=(1.5, 0.95, 0.7)))
    # Mining drill / laser barrel on the nose.
    parts.append(add_cylinder('barrel', 1.6, 9, (20, 0, 3.2), dark, rotation=(0, math.pi / 2, 0)))
    parts.append(add_cone('barrel_tip', 1.6, 0.3, 3.2, (25.5, 0, 3.2), glow, rotation=(0, math.pi / 2, 0), vertices=8))
    # Side cargo pods.
    for side in (-1, 1):
        parts.append(add_box(f'pod_{side}', (13, 4.5, 4.6), (-4, side * 8.4, 3.0), hull_light, bevel=1.0))
        parts.append(add_box(f'pod_strap_{side}', (2.2, 5.2, 5.2), (-3, side * 8.4, 3.0), accent))
    # Wings / fins.
    for side in (-1, 1):
        parts.append(
            add_box(
                f'wing_{side}',
                (10, 9, 1.2),
                (-10, side * 10.5, 4.2),
                hull,
                rotation=(0, 0, side * -0.22),
                bevel=0.4,
            )
        )
        parts.append(
            add_box(
                f'fin_{side}',
                (7, 1.2, 6.5),
                (-13.5, side * 5.5, 8.5),
                accent,
                rotation=(side * -0.28, 0, 0),
                bevel=0.3,
            )
        )
        # Engine pods with glowing nozzles.
        parts.append(add_cylinder(f'engine_{side}', 2.5, 7, (-13.5, side * 4.6, 3.2), dark, rotation=(0, math.pi / 2, 0)))
        parts.append(add_cone(f'nozzle_{side}', 2.6, 1.7, 2.4, (-17.6, side * 4.6, 3.2), glow, rotation=(0, math.pi / 2, 0), vertices=8))
    # Antenna + beacon.
    parts.append(add_cylinder('mast', 0.35, 6, (-4, 1.8, 10.5), dark, vertices=6))
    parts.append(add_sphere('mast_tip', 0.9, (-4, 1.8, 13.6), beacon, subdivisions=1))

    ship = join(parts, 'MinerShip')
    export_glb('ship.glb')
    return ship


def build_station():
    reset_scene()
    parts = []
    cream = get_material('station_cream', '#f7e7c6')
    rust = get_material('station_rust', '#d9623b')
    teal = get_material('station_teal', '#2fb6a8')
    dark = get_material('station_dark', '#28324a')
    window = get_material('station_window', '#ffd166', emission_strength=1.2)
    solar = get_material('station_solar', '#274b82')
    beacon = get_material('station_beacon', '#ff4d4d', emission_strength=1.0)

    # Core tower (hexagonal prism) with glowing window band.
    parts.append(add_cylinder('core_base', 20, 8, (0, 0, 4), dark, vertices=6))
    parts.append(add_cylinder('core_body', 16, 18, (0, 0, 16), cream, vertices=6))
    parts.append(add_cylinder('core_band', 16.6, 2.6, (0, 0, 13), window, vertices=6))
    parts.append(add_cone('core_roof', 17, 7, 6, (0, 0, 28), rust, vertices=6))

    # Ring station (low-poly annulus) with alternating accent panels.
    parts.append(add_ring('ring_body', 46, 36, 6, (0, 0, 5), cream, segments=12))
    parts.append(add_ring('ring_trim', 47, 45, 3.2, (0, 0, 5), rust, segments=12))
    for index in range(6):
        angle = (index / 6) * math.pi * 2
        ca, sa = math.cos(angle), math.sin(angle)
        parts.append(
            add_box(
                f'ring_panel_{index}',
                (7, 9, 6.6),
                (ca * 41, sa * 41, 5.2),
                teal if index % 2 == 0 else rust,
                rotation=(0, 0, angle),
                bevel=0.6,
            )
        )

    # Three radial spokes from core to ring.
    for index in range(3):
        angle = (index / 3) * math.pi * 2 + math.pi / 6
        ca, sa = math.cos(angle), math.sin(angle)
        parts.append(
            add_box(
                f'spoke_{index}',
                (18, 7, 4.4),
                (ca * 26, sa * 26, 5.4),
                teal if index == 1 else cream,
                rotation=(0, 0, angle),
                bevel=0.6,
            )
        )

    # Docking pads on the ring edge.
    for index in range(4):
        angle = (index / 4) * math.pi * 2 + math.pi / 4
        ca, sa = math.cos(angle), math.sin(angle)
        parts.append(
            add_box(
                f'dock_pad_{index}',
                (8, 12, 3),
                (ca * 49, sa * 49, 4.0),
                rust if index % 2 == 0 else teal,
                rotation=(0, 0, angle),
                bevel=0.4,
            )
        )

    # Solar wing arrays.
    for side in (-1, 1):
        parts.append(add_box(f'solar_arm_{side}', (5, 18, 2.4), (0, side * 24, 18), dark))
        parts.append(add_box(f'solar_panel_{side}', (26, 34, 1.6), (0, side * 46, 18), solar, bevel=0.4))
        parts.append(add_box(f'solar_spine_{side}', (2.4, 35, 2.2), (0, side * 46, 18.2), cream))
    # Top dish and beacon mast.
    parts.append(add_cone('dish', 9, 1.4, 5, (-6, 4, 31), cream, rotation=(0.5, 0, 0.3), vertices=8))
    parts.append(add_cylinder('antenna', 0.7, 14, (8, -4, 36), dark, vertices=6))
    parts.append(add_sphere('antenna_tip', 1.6, (8, -4, 43.4), beacon, subdivisions=1))

    station = join(parts, 'BeltStation9')
    export_glb('station.glb')
    return station


def build_character_nine():
    reset_scene()
    parts = []
    casing = get_material('nine_casing', '#2fa9b6')
    casing_dark = get_material('nine_casing_dark', '#28324a')
    screen = get_material('nine_screen', '#0f2536')
    face = get_material('nine_face', '#7df9ff', emission_strength=1.0)
    trim = get_material('nine_trim', '#f7e2b4')

    # Hovering terminal head: rounded casing, screen face, ear discs, antenna.
    parts.append(add_box('casing', (11, 8, 9), (0, 0, 0), casing, bevel=1.4))
    parts.append(add_box('face_plate', (8.6, 1.2, 6.4), (0, -4.1, 0), screen, bevel=0.5))
    for side in (-1, 1):
        parts.append(add_box(f'eye_{side}', (1.6, 0.7, 2.0), (side * 2.1, -4.8, 1.0), face, bevel=0.4))
        parts.append(add_box(f'eye_brow_{side}', (2.4, 0.7, 0.55), (side * 2.1, -4.85, 2.6), face))
        parts.append(add_cylinder(f'ear_{side}', 2.1, 1.6, (side * 6.2, 0, 0), trim, rotation=(0, math.pi / 2, 0), vertices=8))
    parts.append(add_box('smile', (3.4, 0.7, 0.7), (0, -4.8, -1.8), face, bevel=0.3))
    parts.append(add_box('smile_tip_l', (0.7, 0.7, 1.2), (-1.8, -4.8, -1.3), face))
    parts.append(add_box('smile_tip_r', (0.7, 0.7, 1.2), (1.8, -4.8, -1.3), face))
    parts.append(add_cylinder('antenna', 0.4, 5, (3.6, 0, 6), casing_dark, vertices=6))
    parts.append(add_sphere('antenna_tip', 1.0, (3.6, 0, 8.8), face, subdivisions=1))
    # Neck ring / hover base.
    parts.append(add_cylinder('neck', 3.4, 3.2, (0, 0, -6), casing_dark, vertices=8))
    parts.append(add_ring('hover_ring', 7.5, 5.6, 1.6, (0, 0, -8.6), trim, segments=10))
    parts.append(add_box('shoulder_l', (5.4, 5, 3.6), (-7.2, 0, -9.6), casing, bevel=0.8))
    parts.append(add_box('shoulder_r', (5.4, 5, 3.6), (7.2, 0, -9.6), casing, bevel=0.8))

    nine = join(parts, 'Nine')
    export_glb('nine.glb')
    return nine


def build_character_marrow():
    reset_scene()
    parts = []
    skin = get_material('marrow_skin', '#d9a066')
    skin_shadow = get_material('marrow_skin_shadow', '#b47c4a')
    hair = get_material('marrow_hair', '#2c2f3a')
    coat = get_material('marrow_coat', '#7a3040')
    coat_trim = get_material('marrow_coat_trim', '#f2c14e')
    shirt = get_material('marrow_shirt', '#f0e2c4')
    eye_white = get_material('marrow_eye_white', '#f7f4ea')
    eye_dark = get_material('marrow_eye_dark', '#1c2130')
    glass = get_material('marrow_glass', '#9be7ff', emission_strength=0.5)

    # Gaunt long face.
    parts.append(add_sphere('head', 5.6, (0, 0, 2), skin, scale=(0.9, 0.86, 1.16), subdivisions=1))
    parts.append(add_cone('jaw', 3.4, 1.6, 4.2, (0, -0.4, -4.6), skin, rotation=(math.pi, 0, 0), vertices=8))
    parts.append(add_sphere('nose', 1.3, (0, -5.2, 0.6), skin_shadow, scale=(0.8, 1.5, 0.9)))
    for side in (-1, 1):
        parts.append(add_sphere(f'ear_{side}', 1.3, (side * 5.1, 0, 1.4), skin_shadow, scale=(0.5, 0.9, 1.2)))
        parts.append(add_sphere(f'eye_{side}', 1.35, (side * 2.2, -4.7, 2.2), eye_white, scale=(1, 0.55, 1)))
        parts.append(add_sphere(f'pupil_{side}', 0.62, (side * 2.2, -5.3, 2.2), eye_dark, scale=(1, 0.55, 1)))
        parts.append(add_box(f'brow_{side}', (2.6, 0.7, 0.6), (side * 2.3, -4.9, 4.0), hair, rotation=(0, 0, side * -0.25)))
    # Monocle over one eye.
    parts.append(add_ring('monocle', 2.0, 1.55, 0.5, (2.2, -5.1, 2.2), glass, segments=10))
    parts.append(add_box('monocle_chain', (0.4, 0.4, 5.4), (4.4, -4.4, -0.4), coat_trim, rotation=(0, 0, 0.2)))
    # Moustache and slick-backed hair.
    parts.append(add_box('moustache', (4.6, 1.0, 0.9), (0, -5.0, -1.5), hair, bevel=0.3))
    parts.append(add_sphere('hair_top', 5.4, (0, 0.9, 6.2), hair, scale=(0.95, 0.9, 0.6), subdivisions=1))
    parts.append(add_box('hair_swoop', (8.6, 5.6, 2.6), (0.6, 0.6, 6.8), hair, rotation=(0, 0.15, 0), bevel=0.8))

    # Neck and high-collared broker coat.
    parts.append(add_cylinder('neck', 1.9, 4.2, (0, 0, -7.0), skin_shadow, vertices=8))
    parts.append(add_box('shoulders', (18, 8.5, 7), (0, 0, -12.5), coat, bevel=1.6))
    parts.append(add_box('shirt', (5, 1.2, 7), (0, -4.3, -12.2), shirt))
    for side in (-1, 1):
        parts.append(add_box(f'collar_{side}', (3.2, 2.4, 8.4), (side * 5.4, -2.6, -7.6), coat, rotation=(0, 0, side * 0.38), bevel=0.5))
        parts.append(add_box(f'lapel_{side}', (1.2, 1.2, 8), (side * 3.0, -4.4, -12), coat_trim, rotation=(0, 0, side * 0.2)))
    parts.append(add_box('brooch', (2.0, 0.8, 2.0), (0, -4.6, -9.4), coat_trim))

    marrow = join(parts, 'Marrow')
    export_glb('marrow.glb')
    return marrow


def build_character_vess():
    reset_scene()
    parts = []
    skin = get_material('vess_skin', '#b97848')
    skin_shadow = get_material('vess_skin_shadow', '#965a34')
    hair = get_material('vess_hair', '#d94f6b')
    hair_dark = get_material('vess_hair_dark', '#9b344c')
    jacket = get_material('vess_jacket', '#3d8a6e')
    jacket_patch = get_material('vess_jacket_patch', '#f2c14e')
    scarf = get_material('vess_scarf', '#e46d3a')
    goggle_frame = get_material('vess_goggle_frame', '#28324a')
    lens = get_material('vess_lens', '#ffd166', emission_strength=0.8)
    eye_white = get_material('vess_eye_white', '#f7f4ea')
    eye_dark = get_material('vess_eye_dark', '#1c2130')
    tooth = get_material('vess_tooth', '#fdf6e3')

    # Head with a confident tilt.
    head = add_sphere('head', 5.5, (0, 0, 2), skin, scale=(0.98, 0.9, 1.05), subdivisions=1)
    parts.append(head)
    parts.append(add_box('jaw', (6.6, 5.4, 4.2), (0.2, -0.6, -3.4), skin_shadow, bevel=1.4))
    parts.append(add_sphere('nose', 1.25, (0.2, -5.0, 1.2), skin_shadow, scale=(0.9, 1.4, 0.9)))
    # Eyes + smug grin.
    for side in (-1, 1):
        parts.append(add_sphere(f'eye_{side}', 1.3, (side * 2.2, -4.5, 2.4), eye_white, scale=(1, 0.5, 0.9)))
        parts.append(add_sphere(f'pupil_{side}', 0.6, (side * 2.1, -5.1, 2.3), eye_dark, scale=(1, 0.5, 0.9)))
        parts.append(add_box(f'brow_{side}', (2.8, 0.7, 0.7), (side * 2.3, -4.8, 4.2), hair_dark, rotation=(0, 0, side * 0.22)))
        parts.append(add_sphere(f'ear_{side}', 1.2, (side * 5.2, 0, 1.4), skin_shadow, scale=(0.5, 0.9, 1.2)))
    parts.append(add_box('grin', (3.6, 0.8, 0.9), (0.6, -4.8, -1.6), eye_dark, rotation=(0, 0, 0.12)))
    parts.append(add_box('grin_teeth', (2.6, 0.6, 0.5), (0.8, -4.95, -1.5), tooth, rotation=(0, 0, 0.12)))
    # Goggles pushed up on the forehead with glowing lenses.
    parts.append(add_box('goggle_strap', (11.2, 9.6, 1.6), (0, 0, 6.2), goggle_frame, bevel=0.4))
    for side in (-1, 1):
        parts.append(add_cylinder(f'goggle_rim_{side}', 2.6, 1.8, (side * 2.6, -4.2, 6.4), goggle_frame, rotation=(math.pi / 2, 0, 0), vertices=10))
        parts.append(add_cylinder(f'goggle_lens_{side}', 1.9, 2.0, (side * 2.6, -4.6, 6.4), lens, rotation=(math.pi / 2, 0, 0), vertices=10))
    # Wild spiky salvager hair.
    for index, (x, z, tilt) in enumerate([(-3.6, 8.2, -0.5), (0.4, 9.4, 0.1), (4.2, 8.0, 0.55), (-6.2, 5.0, -0.9), (6.4, 4.8, 0.9)]):
        parts.append(add_cone(f'spike_{index}', 2.4, 0.4, 7.5, (x, 1.2, z), hair, rotation=(0.25, tilt, 0), vertices=6))
    parts.append(add_sphere('hair_back', 5.3, (0, 1.6, 4.2), hair_dark, scale=(1.0, 0.85, 0.9), subdivisions=1))

    # Patched jacket, orange scarf.
    parts.append(add_cylinder('neck', 1.9, 4.4, (0, 0, -6.6), skin_shadow, vertices=8))
    parts.append(add_box('shoulders', (19, 9, 7.6), (0, 0, -12.4), jacket, bevel=1.6))
    parts.append(add_box('scarf', (11.5, 9.6, 3.2), (0, 0, -8.6), scarf, bevel=1.0))
    parts.append(add_box('scarf_tail', (3.2, 1.4, 8.4), (5.4, -4.4, -11.6), scarf, rotation=(0, 0.25, 0), bevel=0.4))
    parts.append(add_box('patch', (4.2, 1.2, 4.2), (-6.4, -4.4, -12.2), jacket_patch, bevel=0.4))
    parts.append(add_box('strap', (2.2, 1.2, 10.4), (-2.4, -4.5, -12.0), goggle_frame, rotation=(0, 0, -0.32)))

    vess = join(parts, 'Vess')
    export_glb('vess.glb')
    return vess


# ---------------------------------------------------------------------------
# Dialogue portraits rendered from the character busts (Workbench toon look)
# ---------------------------------------------------------------------------


def render_portrait(name, background_hex='#101a2e'):
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.render.resolution_x = 512
    scene.render.resolution_y = 512
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = 'PNG'
    scene.render.filepath = os.path.join(PORTRAITS_DIR, f'{name}.png')

    display = scene.display
    shading = display.shading
    shading.light = 'STUDIO'
    shading.color_type = 'MATERIAL'
    shading.show_object_outline = True
    shading.object_outline_color = (0.03, 0.05, 0.09)
    shading.show_cavity = True
    shading.cavity_type = 'BOTH'
    shading.curvature_ridge_factor = 1.6
    shading.curvature_valley_factor = 1.4
    shading.show_shadows = True
    shading.shadow_intensity = 0.35
    shading.background_type = 'WORLD'
    shading.show_specular_highlight = False
    scene.world = bpy.data.worlds.new(f'{name}_world')
    scene.world.color = hex_to_linear(background_hex)[:3]
    scene.view_settings.view_transform = 'Standard'

    # Orthographic 3/4 front camera framing the bust.
    cam_data = bpy.data.cameras.new(f'{name}_cam')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = 30
    cam = bpy.data.objects.new(f'{name}_cam', cam_data)
    scene.collection.objects.link(cam)
    cam.location = (10, -34, 14)
    direction = Vector((0, 0, -1.5)) - cam.location
    cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cam

    bpy.ops.render.render(write_still=True)
    print('wrote', scene.render.filepath)


def main():
    os.makedirs(MODELS_DIR, exist_ok=True)
    os.makedirs(PORTRAITS_DIR, exist_ok=True)

    build_ship()
    build_station()

    build_character_nine()
    render_portrait('nine')
    build_character_marrow()
    render_portrait('marrow', background_hex='#1c1626')
    build_character_vess()
    render_portrait('vess', background_hex='#10221f')


if __name__ == '__main__':
    main()
