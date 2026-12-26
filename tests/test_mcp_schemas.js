import {
  fastFlatArraySchema,
  MAX_FLAT_PIXEL_ELEMENTS,
  layerHandleSchema,
  framesArraySchema,
  coerceInt,
  coerceFloat,
} from '../mcp-server/dist/utils/schema_helpers.js';
import { createServer } from '../mcp-server/dist/server.js';

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✅ PASS: ${message}`);
    passed++;
  } else {
    console.error(`  ❌ FAIL: ${message}`);
    failed++;
  }
}

console.log('\n=== Testing MCP Server Schema Protections ===\n');

// 1. Safe array under limit passes
const normalArray = [1, 2, '#ffffff', 3, 4, '#000000'];
const res1 = fastFlatArraySchema.safeParse(normalArray);
assert(res1.success === true, 'fastFlatArraySchema accepts valid array');

// 2. Giant array above 300k limit is rejected cleanly without crashing or allocating AST
console.log('Testing 300,001 elements rejection...');
const oversizedArray = new Array(MAX_FLAT_PIXEL_ELEMENTS + 1).fill(0);
const res2 = fastFlatArraySchema.safeParse(oversizedArray);
assert(res2.success === false, 'fastFlatArraySchema cleanly rejected oversized array');
assert(
  res2.error?.issues[0]?.message.includes('exceeds the maximum safe batch limit'),
  `Rejected with descriptive error message: "${res2.error?.issues[0]?.message}"`
);

// 3. layerHandleSchema accepts numbers, names, and UUIDs — and rejects empty/whitespace strings
assert(layerHandleSchema.safeParse(0).success === true, 'layerHandleSchema accepts 0');
assert(layerHandleSchema.safeParse('Sky').success === true, 'layerHandleSchema accepts "Sky"');
assert(layerHandleSchema.safeParse('layer_abc_123').success === true, 'layerHandleSchema accepts "layer_abc_123"');
assert(layerHandleSchema.safeParse('2').success === true && layerHandleSchema.parse('2') === '2', 'layerHandleSchema preserves numeric string layer name "2"');
assert(layerHandleSchema.safeParse('').success === false, 'layerHandleSchema rejects empty string ""');
assert(layerHandleSchema.safeParse('   ').success === false, 'layerHandleSchema rejects whitespace string "   "');

// 3B. coerceInt & coerceFloat reject empty/whitespace strings and booleans instead of coercing to 0
const intSchema = coerceInt(0);
const floatSchema = coerceFloat(0);
assert(intSchema.safeParse('').success === false, 'coerceInt rejects empty string ""');
assert(intSchema.safeParse('   ').success === false, 'coerceInt rejects whitespace "   "');
assert(intSchema.safeParse(true).success === false, 'coerceInt rejects boolean true');
assert(intSchema.safeParse('42').success === true && intSchema.parse('42') === 42, 'coerceInt parses "42" -> 42');
assert(floatSchema.safeParse('').success === false, 'coerceFloat rejects empty string ""');
assert(floatSchema.safeParse('3.5').success === true && floatSchema.parse('3.5') === 3.5, 'coerceFloat parses "3.5" -> 3.5');

// 4. framesArraySchema accepts arrays and JSON-stringified arrays
assert(framesArraySchema.safeParse([0, 1, 2]).success === true, 'framesArraySchema accepts [0, 1, 2]');
const parsedStrFrames = framesArraySchema.safeParse('[1, 3, 5]');
assert(
  parsedStrFrames.success === true && JSON.stringify(parsedStrFrames.data) === '[1,3,5]',
  'framesArraySchema parses JSON-stringified "[1, 3, 5]"'
);
assert(framesArraySchema.safeParse([]).success === false, 'framesArraySchema rejects empty array');

// 5. Verify unified layerHandleSchema across all tools that previously required integer indices
const server = createServer();
const toolsMap = server._registeredTools || {};
const unifiedLayerTools = [
  'apply_outline',
  'apply_dithering',
  'mirror_layer',
  'apply_drop_shadow',
  'validate_sprite',
  'import_spritesheet',
  'clean_isolated_pixels',
  'remap_to_palette',
  'get_layer_markers',
];
for (const toolName of unifiedLayerTools) {
  const t = toolsMap[toolName];
  assert(Boolean(t), `Tool '${toolName}' is registered`);
  if (t && t.inputSchema) {
    const layerField = t.inputSchema.shape?.layer;
    assert(
      layerField && layerField.safeParse('anchors').success === true && layerField.safeParse(0).success === true,
      `Tool '${toolName}' accepts both string layer name and integer index`
    );
  }
}
assert(Boolean(toolsMap['batch_commands']), `Tool 'batch_commands' is registered`);
const grpAbove = toolsMap['create_layer_group']?.inputSchema?.shape?.above_layer;
assert(
  grpAbove && grpAbove.safeParse('Foreground').success === true && grpAbove.safeParse(0).success === true,
  `Tool 'create_layer_group' accepts string above_layer name and integer index`
);

// 6. Verify v0.3.0/v0.3.1 tools are registered and parse valid args
const v3Tools = [
  'audit_pixel_art',
  'capture_contact_sheet',
  'capture_canvas_image',
  'resize_canvas',
  'align_cel',
  'set_layer_clipping_mask',
  'set_layer_locked',
  'set_layer_parent',
  'export_godot_spriteframes',
  'export_godot_tileset',
  'export_aseprite_json',
];
for (const toolName of v3Tools) {
  assert(Boolean(toolsMap[toolName]), `v0.3.x tool '${toolName}' is registered`);
}
assert(
  toolsMap['audit_pixel_art'].inputSchema.safeParse({ all_frames: true, is_loop: false }).success === true,
  'audit_pixel_art schema accepts is_loop=false'
);
assert(
  toolsMap['tween_cel'].inputSchema.safeParse({ src_frame: 0, dst_frame: 3, dx: 4, easing: 'ease_in_out' }).success === true,
  'tween_cel schema accepts easing="ease_in_out"'
);
assert(
  toolsMap['export_godot_spriteframes'].inputSchema.safeParse({ target_dir: '/tmp', sprite_name: 'hero', extrude: 1 }).success === true,
  'export_godot_spriteframes schema accepts extrude=1'
);

// 7. Verify v0.4.0 high-value tools are registered and parse valid args
const v4Tools = [
  'get_selection',
  'fill_selection',
  'erase_selection',
  'copy_selection',
  'paste_selection',
  'crop_to_selection',
  'flip_canvas',
  'rotate_canvas',
  'set_grid',
  'add_guide',
  'get_guides',
  'clear_guides',
  'set_color_mode',
  'get_cel',
  'set_cel_opacity',
  'set_cel_z_index',
  'link_cels',
  'unlink_cels',
  'move_frame',
  'play_animation',
  'stop_animation',
  'set_layer_new_cels_linked',
];
for (const toolName of v4Tools) {
  assert(Boolean(toolsMap[toolName]), `v0.4.0 tool '${toolName}' is registered`);
}
assert(
  toolsMap['fill_selection'].inputSchema.safeParse({ color: '#ff0000', blend: false }).success === true,
  'fill_selection schema accepts hex color'
);
assert(
  toolsMap['rotate_canvas'].inputSchema.safeParse({ degrees: 90, clockwise: true }).success === true,
  'rotate_canvas schema accepts 90 degrees'
);
assert(
  toolsMap['link_cels'].inputSchema.safeParse({ frames: [0, 1, 2], layer: 'Body' }).success === true,
  'link_cels schema accepts frames list and layer name'
);
assert(
  toolsMap['add_guide'].inputSchema.safeParse({ type: 'vertical', position: 16 }).success === true,
  'add_guide schema accepts vertical guide'
);

// 8. Verify tilemap layer tools are registered and parse valid args
const tilemapTools = [
  'create_tilemap_layer',
  'set_tilemap_mode',
  'place_tile',
  'set_autotiling_bits',
  'enable_autotiling',
  'get_tilemap_info',
];
for (const toolName of tilemapTools) {
  assert(Boolean(toolsMap[toolName]), `tilemap tool '${toolName}' is registered`);
}
assert(
  toolsMap['create_tilemap_layer'].inputSchema.safeParse({
    name: 'Dungeon',
    tile_size: [16, 16],
    shape: 'rectangular',
    place_only: false,
  }).success === true,
  'create_tilemap_layer schema accepts Vector2i tile_size and rectangular shape'
);
assert(
  toolsMap['create_tilemap_layer'].inputSchema.safeParse({ shape: 'isometric', tile_size: 32 }).success === true,
  'create_tilemap_layer schema accepts isometric shape'
);
assert(
  toolsMap['set_tilemap_mode'].inputSchema.safeParse({ mode: 'draw_tiles' }).success === true,
  'set_tilemap_mode schema accepts draw_tiles'
);
assert(
  toolsMap['place_tile'].inputSchema.safeParse({
    layer_id: 'layer_1',
    x: 2,
    y: 3,
    tile_index: 1,
    rotation: 90,
    flip_h: false,
    flip_v: true,
  }).success === true,
  'place_tile schema accepts tile coordinates, rotation, and flips'
);
assert(
  toolsMap['set_autotiling_bits'].inputSchema.safeParse({
    layer_id: 'layer_1',
    tile_index: 1,
    bits: [1, 0, 1, 0, 1, 0, 1, 0],
  }).success === true,
  'set_autotiling_bits schema accepts an 8-flag array'
);
assert(
  toolsMap['set_autotiling_bits'].inputSchema.safeParse({ tile_index: 2, bits: 0b00010001 }).success === true,
  'set_autotiling_bits schema accepts a bitmask'
);
assert(
  toolsMap['enable_autotiling'].inputSchema.safeParse({ layer_id: 1, enabled: true }).success === true,
  'enable_autotiling schema accepts enabled=true'
);
assert(
  toolsMap['get_tilemap_info'].inputSchema.safeParse({}).success === true,
  'get_tilemap_info schema accepts empty args'
);

// 9. Feature-suite tools (0.7.0)
const suiteTools = [
  'select_polygon', 'select_ellipse', 'select_lasso', 'get_selection_bounds',
  'expand_selection', 'contract_selection', 'move_selection', 'border_selection',
  'get_cel_offset', 'set_cel_offset',
  'get_cel_image_size', 'enable_indexed_mode', 'set_indexed_palette', 'get_indexed_info',
  'add_audio_layer', 'set_audio_start_frame', 'get_audio_info',
  'replace_audio', 'set_audio_visible',
  'list_layer_effects', 'add_layer_effect', 'remove_layer_effect',
  'set_layer_effect_parameter', 'reorder_layer_effects', 'list_custom_effects',
  'set_layer_effects_enabled', 'apply_layer_effect',
  'add_keyframe', 'remove_keyframe', 'list_keyframes', 'set_keyframe_interpolation',
  'add_3d_layer', 'add_3d_object', 'import_gltf', 'import_obj', 'set_3d_transform',
  'set_3d_material', 'animate_3d_property', 'list_3d_objects', 'draw_on_3d',
  'get_3d_object', 'remove_3d_object', 'add_3d_light', 'get_3d_camera', 'set_3d_camera',
  'bake_3d_frame',
  'set_reference_image', 'list_reference_images', 'update_reference_image',
  'remove_reference_image', 'draw_brush_stroke',
];
for (const toolName of suiteTools) {
  assert(Boolean(toolsMap[toolName]), `suite tool '${toolName}' is registered`);
}
assert(
  toolsMap['select_polygon'].inputSchema.safeParse({
    points: [{ x: 1, y: 1 }, { x: 8, y: 2 }, { x: 4, y: 9 }],
    mode: 'replace',
  }).success === true,
  'select_polygon schema accepts points and replace mode'
);
assert(
  toolsMap['select_polygon'].inputSchema.safeParse({
    points: [[1, 1], [8, 2], [4, 9]],
    mode: 'replace',
  }).success === true,
  'select_polygon schema accepts [x, y] points'
);
assert(
  toolsMap['select_ellipse'].inputSchema.safeParse({ x: 2, y: 2, width: 10, height: 6, mode: 'add' }).success === true,
  'select_ellipse schema accepts bounds and add mode'
);
assert(
  toolsMap['add_3d_object'].inputSchema.safeParse({
    type: 'box',
    position: [0, 0, 0],
    rotation: [0, 45, 0],
    scale: [1, 1, 1],
  }).success === true,
  'add_3d_object schema accepts box transform'
);
assert(
  toolsMap['add_keyframe'].inputSchema.safeParse({
    property: 'opacity',
    frame: 0,
    value: 0.5,
    transition: 'linear',
    easing: 'in',
  }).success === true,
  'add_keyframe schema accepts opacity keys'
);
assert(
  toolsMap['add_layer_effect'].inputSchema.safeParse({ effect_type: 'drop_shadow' }).success === true,
  'add_layer_effect schema accepts drop_shadow'
);
assert(
  toolsMap['draw_brush_stroke'].inputSchema.safeParse({
    points: [{ x: 1, y: 1 }, { x: 4, y: 5 }],
    color: '#ffffff',
    size: 3,
  }).success === true,
  'draw_brush_stroke schema accepts a polyline'
);
assert(
  toolsMap['set_cel_offset'].inputSchema.safeParse({ x: -4, y: 2 }).success === true,
  'set_cel_offset schema accepts signed offsets'
);
assert(
  toolsMap['set_cel_offset'].inputSchema.safeParse({ x: -4 }).success === true,
  'set_cel_offset schema accepts a partial coordinate object; the handler still requires x and y or offset'
);
assert(
  toolsMap['add_3d_light'].inputSchema.safeParse({ type: 'omni_light', energy: 1.5 }).success === true,
  'add_3d_light schema accepts omni_light'
);
assert(
  toolsMap['set_3d_camera'].inputSchema.safeParse({ fov: 50, position: [0, 1, 4] }).success === true,
  'set_3d_camera schema accepts fov and position'
);
assert(
  toolsMap['apply_layer_effect'].inputSchema.safeParse({ index: 0 }).success === true,
  'apply_layer_effect schema accepts index'
);

console.log(`\n========================================`);
console.log(`Schema Test Results: ${passed} PASSED, ${failed} FAILED`);
console.log(`========================================\n`);

if (failed > 0) process.exit(1);
