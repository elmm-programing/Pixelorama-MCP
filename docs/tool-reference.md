# 🛠️ Pixelorama-MCP Tool Reference

All MCP tools exposed by Pixelorama-MCP. They communicate via HTTP REST on `localhost:7373` to control Pixelorama programmatically.

**Quick rule:** Use `draw_pixels` (batch) for all drawing — never `draw_pixel` in a loop.

---

## Categories
1. [Canvas & Project](#1-canvas--project)
2. [Drawing & Painting](#2-drawing--painting)
3. [Layers](#3-layers)
4. [Animation & Frames](#4-animation--frames)
5. [Color & Palettes](#5-color--palettes)
6. [Selections](#6-selections)
7. [AI Helpers](#7-ai-helpers)
8. [Vision & Inspection](#8-vision--inspection)
9. [Image Importer & Pixelizer](#9-image-importer--pixelizer)
10. [Procedural Game Art](#10-procedural-game-art)
11. [Tilemaps & Tilesets](#11-tilemaps--tilesets)
12. [Direct Godot 4 Resource Export](#12-direct-godot-4-resource-export)
18. [3D Layers](#18-3d-layers)
19. [Audio Layers](#19-audio-layers)
20. [Layer FX & Keyframes](#20-layer-fx--keyframes)
21. [Compact Cels, Indexed Mode & Polish](#21-compact-cels-indexed-mode--polish)

---

## 1. Canvas & Project

### `create_canvas`
Creates a new project tab in Pixelorama.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `width` | number | ✅ | Canvas width in pixels |
| `height` | number | ✅ | Canvas height in pixels |
| `name` | string | — | Project tab name |

```json
{ "success": true, "data": { "width": 64, "height": 64, "name": "Golden Coin" } }
```

---

### `get_canvas_info`
Returns dimensions, layers, and frame count of the active project.

```json
{
  "success": true,
  "data": {
    "width": 64, "height": 64,
    "layers": ["Layer 1"],
    "frames_count": 1,
    "current_frame": 0
  }
}
```

---

### `list_canvases` ⭐ Tab Management
Lists all open canvas/project tabs in Pixelorama with full metadata.

```json
{
  "success": true,
  "data": {
    "total_canvases": 2,
    "active_index": 0,
    "canvases": [
      {
        "index": 0,
        "name": "Knight_Sprite",
        "width": 32,
        "height": 32,
        "layers": 3,
        "frames": 4,
        "save_path": "/home/user/knight.pxo",
        "has_unsaved_changes": false,
        "is_active": true
      },
      {
        "index": 1,
        "name": "Dungeon_Tileset",
        "width": 64,
        "height": 64,
        "layers": 1,
        "frames": 1,
        "save_path": "",
        "has_unsaved_changes": true,
        "is_active": false
      }
    ]
  }
}
```

---

### `switch_canvas`
Switches active focus to a different open project tab by its name or 0-based index.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `canvas` | string \| number | — | Canvas name or 0-based index to switch to |
| `name` | string | — | Canvas name to switch to |
| `index` | number | — | 0-based index of the canvas tab to switch to |

```json
{ "success": true, "data": { "active_index": 1, "name": "Dungeon_Tileset", "width": 64, "height": 64, "message": "Switched to canvas [1] 'Dungeon_Tileset'" } }
```

---

### `close_canvas`
Closes an open canvas/project tab. When closing the last remaining tab, safely creates a fresh blank 64×64 `"untitled"` canvas first by default so Pixelorama stays open without errors.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `index` | number | — | Canvas index to close (defaults to active canvas) |
| `replace_with_blank` | boolean | — | If `true` (default) and closing the only open canvas, opens a fresh blank 64×64 `"untitled"` tab before closing; set `false` to block closing the last tab |

```json
{ "success": true, "data": { "closed_index": 1, "closed_name": "Dungeon_Tileset", "remaining_canvases": 1, "active_index": 0, "replaced_with_blank": false } }
```

---

### `save_project`
Saves the active project to Pixelorama's native `.pxo` file format (preserves all layers, animation frames, palettes, and cels).

| Parameter | Type | Required | Description |
|---|---|---|---|
| `path` | string | — | Absolute file path to save `.pxo` project (e.g. `/home/user/art.pxo`). For new untitled projects, specify `path` to save directly to disk. |

```json
{ "success": true, "data": { "path": "/home/user/project.pxo" } }
```

---

### `export_image`
Exports a specific frame of the canvas as a PNG image with optional non-destructive integer scaling (1 to 32x).

| Parameter | Type | Required | Description |
|---|---|---|---|
| `path` | string | ✅ | Absolute path for output PNG |
| `frame` | number | — | Frame index (default: `0`) |
| `scale` | number | — | Non-destructive integer upscale factor (`1` to `32`, default: `1`) |

```json
{ "success": true, "data": { "path": "/home/user/output.png", "width": 256, "height": 256, "scale": 4, "format": "png" } }
```

---

### `get_canvas_snapshot`
Returns pixel data for a region of the canvas as a compact color-indexed grid.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `x` | number | `0` | Top-left X coordinate |
| `y` | number | `0` | Top-left Y coordinate |
| `width` | number | `32` | Width of snapshot region (max 128) |
| `height` | number | `32` | Height of snapshot region (max 128) |

```json
{
  "success": true,
  "data": {
    "x": 0,
    "y": 0,
    "width": 32,
    "height": 32,
    "colors": ["00000000", "ffd700ff"],
    "grid": [[0, 0, 1, 0], [0, 1, 1, 1]]
  }
}
```

---

### `fit_viewport`
Centers and fits the canvas in the Pixelorama viewport. Always call this at the end of a drawing sequence.

```json
{ "success": true }
```

---

### `crop_to_content`
Automatically trims and crops the canvas to fit the bounding box of all non-transparent pixels. Essential for removing blank padding after drawing sprites.

```json
{ "success": true, "data": { "original_size": [64, 64], "new_size": [24, 32], "crop_rect": [20, 16, 24, 32] } }
```

---

### `crop_to_selection`
Crops the canvas to the current selection rectangle using Pixelorama's native undoable crop.

```json
{ "success": true, "data": { "original_size": [64, 64], "new_size": [16, 16] } }
```

---

### `flip_canvas`
Flips pixel content across the project (or selected layers/frames). Prefer this over per-layer mirroring when the whole sprite or tileset should reverse.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `axis` | string | `horizontal` | `horizontal`, `vertical`, or `both` |
| `all_frames` | boolean | `true` | Flip every frame |
| `all_layers` | boolean | `true` | Flip every pixel layer |
| `layer` | number \| string | — | Target layer when `all_layers` is false |
| `frame` / `frames` / `from_frame` / `to_frame` / `tag` | — | — | Frame selectors when `all_frames` is false |

---

### `rotate_canvas`
Rotates the entire project by 90-degree increments. 90° and 270° swap canvas width and height.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `degrees` | number | `90` | Multiple of 90; negative values reverse direction |
| `clockwise` | boolean | `true` | Clockwise when true |

---

### `set_grid`
Shows or hides the canvas grid and optional 1px pixel grid. Optionally sets grid cell size.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `enabled` | boolean | `true` | Rectangular grid overlay |
| `pixel_grid` | boolean | `false` | 1px pixel grid overlay |
| `width` / `height` | number | — | Optional grid cell size |

---

### `add_guide` / `get_guides` / `clear_guides`
Ruler guides for alignment. `add_guide` takes `type` (`horizontal` or `vertical`) and `position` in pixels. `clear_guides` preserves symmetry guides.

---

### `set_color_mode`
Switches the project between `rgba` and `indexed` color mode. Indexed mode snaps drawing to the active palette.

### `set_reference_image`
Loads a raster file as a Pixelorama reference image. Optional `opacity`, `x`, and `y`.

### `list_reference_images` / `update_reference_image` / `remove_reference_image`
Inspect, edit (`opacity`, `x`/`y`, `visible`), or remove a reference image by `index`.

---

### `scale_canvas`
Scales the canvas using pixel-perfect nearest-neighbor interpolation. Use integer factors (`2`, `3`, `4`) for crisp retro upscale.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `factor` | number | — | Integer scaling factor (`2` = 2x, `4` = 4x) |
| `width` | number | — | Target width in pixels (if not using factor) |
| `height` | number | — | Target height in pixels (if not using factor) |

```json
{ "success": true, "data": { "original_size": [16, 16], "new_size": [32, 32] } }
```

---

## 2. Drawing, Painting & Inspection

> 💡 **Stateless Targeting**: All drawing tools accept optional `layer` and `frame` parameters. This allows you to draw directly to background layers or specific animation frames in a single turn without needing `switch_cel` first!

### `undo` / `redo`
Undo or redo drawing actions, layer edits, or cel modifications in Pixelorama.

```json
// undo
{ "success": true, "data": { "message": "Undone: Draw Pixels" } }

// redo
{ "success": true, "data": { "message": "Redone action" } }
```

---

### `get_pixel` / `get_pixels` / `get_region` ⭐ Direct Inspection
Fast, lightweight tools for inspecting canvas colors without needing to decode color-indexed snapshot palettes.

* **`get_pixel`**: Inspect single coordinate.
  - `{ x: number, y: number, layer?: number, frame?: number }`
  - Response: `{ color: "#ffffff", r: 255, g: 255, b: 255, a: 255 }`
* **`get_pixels`**: Batch query multiple coordinates in one round-trip.
  - `{ coords: [{x: 10, y: 12}, {x: 15, y: 12}], layer?: number, frame?: number }`
* **`get_region`**: Direct 2D matrix of hex colors for a bounding box (great for tilemap seams).
  - `{ x: 0, y: 0, width: 16, height: 16, layer?: number, frame?: number }`

---

### `transform_cel` / `rotate_cel` ⭐ Cel Manipulation & Animation
Nudge or rotate pixels on a cel without erasing and redrawing.

* **`transform_cel`**: Shifts all pixels by `(dx, dy)`. Essential for walk cycles, breathing idle frames (`copy_cel` → `transform_cel(dy: -1)`), and composition corrections.
  - `{ dx: number, dy: number, wrap_around?: boolean, layer?: number, frame?: number }`
* **`rotate_cel`**: Rotates cel in 90-degree steps.
  - `{ angle: 90 | 180 | 270, layer?: number, frame?: number }`

---

### `draw_pixels_fast` ⚡ High-Throughput Flat Pixel Drawer
Draws pixels via a flat numeric/hex array with engine-speed rasterization (~0.02 ms/pixel, over 100× faster than object arrays). Recommended for scenes, backgrounds, large detail passes, and complex procedural artwork.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `data` | array | ✅ | Flat array: either `[x, y, color_hex, ...]` (stride 3) or `[x, y, r, g, b, a, ...]` (stride 6, values 0..255 or 0..1). Also accepts parameter alias `flat_pixels`. |
| `layer` | number \| string | — | Target layer index, layer name, or stable `layer_id` |
| `frame` | number | — | Target frame index (default: active frame) |
| `blend` | boolean | — | `true` = alpha blend over existing pixels, `false` = overwrite (default: `false`) |

```json
// Example: Stride 3 (hex string)
{ "data": [10, 20, "#ff0000", 11, 20, "#00ff00"] }

// Example: Stride 6 (RGBA values)
{ "data": [10, 20, 255, 0, 0, 255, 11, 20, 0, 255, 0, 255] }
```

---

### `draw_pixels` ⭐ Batch Drawing Tool
Draws multiple pixels in a single batch commit with atomic undo history.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `pixels` | array | — | Array of `{ x, y, color }` objects |
| `flat_pixels` | array | — | Flat alternative array `[x, y, color, ...]` for faster transmission |
| `layer` | number \| string | — | Optional target layer index, layer name, or `layer_id` |
| `frame` | number | — | Optional target frame index |
| `blend` | boolean | — | `true` = alpha blend into existing pixels (default: `false`) |

```json
{ "success": true, "data": { "drawn": 1500, "skipped": 0, "pixels_drawn": 1500, "pixels_clipped": 0 } }
```

---

### `draw_pixel`
Draws a single pixel.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `x` | number | ✅ | X coordinate |
| `y` | number | ✅ | Y coordinate |
| `color` | string | — | Hex color (default: `"#000000"`) |
| `alpha` | number | — | Optional explicit opacity (0..255 or 0.0..1.0) |
| `blend` | boolean | — | Alpha blend into cel (default: `false`) |
| `layer` | number \| string | — | Target layer index, name, or `layer_id` |
| `frame` | number | — | Target frame index |

---

### `draw_rect`
Draws a filled or outlined rectangle, with optional rounded or chamfered corners.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `x` | number | ✅ | Top-left X |
| `y` | number | ✅ | Top-left Y |
| `width` | number | ✅ | Width in pixels |
| `height` | number | ✅ | Height in pixels |
| `color` | string | — | Hex color (default: `"#000000"`) |
| `filled` | boolean | — | `true` = filled (default), `false` = outline only |
| `corner_radius` | number | — | Corner radius in pixels (`0` = sharp, clamped to `min(width/2, height/2)`) |
| `corner_style` | string | — | `"round"` (default, circular pixel arc) or `"chamfer"` (45° diagonal bevel) |
| `layer` | number \| string | — | Optional target layer index, stable ID, or name |
| `frame` | number | — | Optional target frame index |

---

### `draw_ellipse`
Draws a pixel-art filled or outlined ellipse/circle using Zingl's integer Bresenham midpoint algorithm (flat cardinal caps, zero 1px polar nubs, deduplicated outline plotting).

| Parameter | Type | Required | Description |
|---|---|---|---|
| `cx` | number | ✅ | Center X |
| `cy` | number | ✅ | Center Y |
| `rx` | number | ✅ | X radius |
| `ry` | number | ✅ | Y radius |
| `color` | string | — | Hex color (default: `"#000000"`) |
| `filled` | boolean | — | `true` = filled (default), `false` = outline only |
| `layer` | number \| string | — | Optional target layer index, stable ID, or name |
| `frame` | number | — | Optional target frame index |

---

### `draw_line`
Draws a straight line using Bresenham's algorithm.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `x1`, `y1` | number | ✅ | Start point |
| `x2`, `y2` | number | ✅ | End point |
| `color` | string | — | Hex color (default: `"#000000"`) |
| `layer` | number | — | Optional target layer index |
| `frame` | number | — | Optional target frame index |

---

### `draw_brush_stroke`
Stamps a circular brush along a polyline. `size` is diameter; `hardness` `1` is a hard disk.

### `draw_polygon`
Draws a polygon from a vertex array.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `points` | array | ✅ | `[{"x": 10, "y": 12}, ...]` (min 3) |
| `color` | string | — | Hex color (default: `"#000000"`) |
| `filled` | boolean | — | `true` = filled (default), `false` = outline only |
| `layer` | number | — | Optional target layer index |
| `frame` | number | — | Optional target frame index |

---

### `draw_path`
Draws a continuous polyline connecting ordered points.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `points` | array | ✅ | Ordered `[{"x": 10, "y": 12}, ...]` coordinates (min 2) |
| `closed` | boolean | — | If `true`, closes path back to start (default: `false`) |
| `color` | string | — | Hex color (default: `"#000000"`) |
| `layer` | number | — | Optional target layer index |
| `frame` | number | — | Optional target frame index |

---

### `fill_area`
Flood-fills from a seed coordinate (paint bucket).

| Parameter | Type | Required | Description |
|---|---|---|---|
| `x` | number | ✅ | Seed X |
| `y` | number | ✅ | Seed Y |
| `color` | string | — | Fill color (default: `"#000000"`) |
| `layer` | number | — | Optional target layer index |
| `frame` | number | — | Optional target frame index |

---

## 3. Layers

Pixelorama supports multi-layer projects. Use layers to separate background, body, outline, and effects.

> 💡 **Stable Layer Handles (`layer_id`)**: All layer tools return and accept persistent `layer_id` strings (e.g. `"layer_12345"`). When inserting or deleting layers, positional array indices shift, but `layer_id` remains stable across your entire workflow. All drawing, cel, and layer tools accept integer index (`0`), layer name (`"Outline"`), or `layer_id` polymorphically.

### `add_layer`
Adds a new layer to the current project and returns its stable `layer_id`.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `name` | string | `""` | Layer name (empty for auto-naming) |
| `type` | number | `0` | `0` = Pixel, `1` = Group, `2` = 3D |
| `above_layer` | number \| string | — | Insert above this layer index, name, or `layer_id` |

```json
{
  "success": true,
  "data": {
    "name": "Outline",
    "layer_id": "layer_-9223371551741561607_13090",
    "layer_index": 1,
    "total_layers": 2
  }
}
```

---

### `get_layers`
Lists all layers with index, name, visibility, locked state, opacity, blend mode, and type.

---

### `delete_layer`
Deletes a layer by index.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `index` | number | ✅ | 0-indexed layer to delete |

---

### `set_layer_opacity`
Sets the opacity of a layer.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `index` | number | ✅ | Target layer index |
| `opacity` | number | ✅ | `0.0` (transparent) to `1.0` (opaque) |

---

### `set_layer_blend_mode`
Sets the blend mode of a layer.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `index` | number | ✅ | Target layer index |
| `blend_mode` | number | ✅ | Enum value `0`–`21` (e.g. `0` = Normal, `1` = Erase, `2` = Darken, `3` = Multiply, `4` = Color Burn, `7` = Screen, `10` = Overlay) |

---

### `set_layer_visibility`
Shows or hides a layer.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `index` | number | ✅ | Target layer index |
| `visible` | boolean | ✅ | `true` to show, `false` to hide |

---

## 4. Animation & Frames

### `get_frames`
Lists all frames with index, duration multiplier, and cel count.

---

### `get_fps` / `set_fps`
Gets or sets playback speed in frames per second.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `fps` | number | ✅ (set only) | Frames per second (e.g. `8`, `12`, `24`) |

---

### `add_frame`
Inserts one or more blank frames sequentially into the animation timeline in a single undoable action.

| Parameter | Type | Description |
|---|---|---|
| `after_frame` | number | Insert after this frame index (default: current frame) |
| `count` | number | Number of blank frames to insert (`1..500`, default: `1`) |

---

### `delete_frame`
Deletes a frame by index (cannot delete the only remaining frame).

| Parameter | Type | Description |
|---|---|---|
| `index` | number | Frame index to delete (default: current frame) |

---

### `duplicate_frame`
Deep-copies all layer pixel data of a frame into one or more new frames in a single undoable action.

| Parameter | Type | Description |
|---|---|---|
| `index` | number | Frame index to duplicate (default: current frame) |
| `count` | number | Number of copies to insert (`1..100`, default: `1`) |

---

### `set_frame_duration`
Sets duration multiplier of one or multiple frames.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `index` | number | — | Single frame index (default: current frame) |
| `duration` | number | ✅ | Multiplier (`1.0` = normal speed, `2.0` = half speed) |
| `frames` / `from_frame` / `to_frame` / `tag` / `all_frames` | — | — | Optional multi-frame batch targeting |

---

### `switch_frame`
Switches the active frame for drawing.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `index` | number | ✅ | Frame index to switch to |

---

### `get_cel`
Inspects one cel: opacity, z-index, compact offset, image size, and link state.

### `get_cel_offset` / `set_cel_offset` / `get_cel_image_size`
Thin helpers around compact cels (Pixelorama 1.2.4+). `set_cel_offset` is undoable and requires `offset: [x, y]` or both `x` and `y`. `get_pixel`, `get_pixels`, and `draw_pixels` stay in canvas coordinates. To place pixels outside the canvas, set the cel offset and commit through the compact path; drawing tools do not silently drop the offset.

### `set_cel_opacity` / `set_cel_z_index`
Sets per-cel opacity (`0..1`) or draw-order `z_index`. Both accept frame-range selectors.

### `link_cels` / `unlink_cels`
Links cels on the same layer so frames share pixel content, or unlinks them into independent copies. `link_cels` defaults to every frame when no selector is given.

### `set_layer_new_cels_linked`
When enabled, newly added frames on that layer create linked cels automatically.

### `move_frame`
Moves a frame from `from_frame` to `to_frame`.

### `play_animation` / `stop_animation`
Starts or stops Pixelorama timeline playback. `play_animation` accepts `forward` (default `true`).

### `switch_cel` / `copy_cel` / `clear_cel`
Fine-grained control over individual or batched layer × frame cels (accepting integer index, stable ID, or layer name).

- **`switch_cel`**: `{ frame: number, layer: number | string }`
- **`copy_cel`**: `{ src_frame: number, src_layer?: number | string, dst_frame?: number, dst_frames?: number[], dst_from_frame?: number, dst_to_frame?: number, dst_tag?: string, dst_layer?: number | string }`
- **`clear_cel`**: `{ frame?: number, frames?: number[], from_frame?: number, to_frame?: number, tag?: string, all_frames?: boolean, layer?: number | string }`

---

### `export_animation`
Exports animation frames as individual PNG files or packed into a spritesheet. Both modes support `tag`, `start_frame`/`end_frame`, and nearest-neighbor `scale`; spritesheet mode also supports `exact_path` or `exact_filename`.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `path` | string | — | Directory path to export into (optional when `exact_path` is provided in `"spritesheet"` mode) |
| `prefix` | string | `"frame"` | Filename prefix (e.g. `"walk"`) |
| `mode` | string | `"frames"` | `"frames"` (individual PNGs) or `"spritesheet"` |
| `columns` | number | — | Spritesheet columns (only for `"spritesheet"`, defaults to exported frame count) |
| `tag` | string | — | Animation tag name — exports only frames belonging to that tag (works in both modes) |
| `start_frame` | number | `0` | First 0-based frame to export (works in both `"frames"` and `"spritesheet"` modes) |
| `end_frame` | number | last | Last 0-based frame to export (works in both `"frames"` and `"spritesheet"` modes) |
| `exact_path` | string | — | Exact absolute `.png` file path for `"spritesheet"` mode (suppresses `_spritesheet.png` suffix) |
| `exact_filename` | string | — | Exact `.png` filename inside `path` for `"spritesheet"` mode (suppresses `_spritesheet.png` suffix) |
| `scale` | number | `1` | Non-destructive nearest-neighbor upscale multiplier (`1..32`) |

---

## 5. Color & Palettes

### `set_color`
Sets active foreground or background drawing color.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `color` | string | — | Hex color string (e.g. `"#ff0055"`) |
| `button` | number | `0` | `0` = foreground (left click), `1` = background (right click) |

---

### `get_color`
Returns current foreground and background colors.
```json
{ "foreground": "#ffffff", "background": "#000000" }
```

---

### `get_palette_colors`
Returns all swatches and dimensions of the active palette.

---

### `create_palette`
Creates a new palette in Pixelorama.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `name` | string | — | Palette name |
| `width` | number | `8` | Palette width |
| `height` | number | `8` | Palette height |
| `is_global` | boolean | `true` | Save globally (`true`) or to project (`false`) |

---

### `add_palette_color` / `set_palette_color`
- **`add_palette_color`**: `{ color: string }`
- **`set_palette_color`**: `{ index: number, color: string }`

---

### `color_replace`
Replaces all pixels of `old_color` with `new_color` on the active cel. Invaluable for palette swapping, elemental variants (fire/ice armor), and skin tone customization.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `old_color` | string | ✅ | Color hex to replace (e.g. `"#e74c3c"`) |
| `new_color` | string | ✅ | Replacement color hex (e.g. `"#3498db"`) |
| `tolerance` | number | — | Distance tolerance (default: `0.05`) |

```json
{ "success": true, "data": { "replaced_pixels": 240, "old_color": "e74c3cff", "new_color": "3498dbff" } }
```

---

### `adjust_hsv`
Adjusts Hue shift, Saturation, and Brightness/Value on the active cel. Perfect for environmental tints (night/dungeon darkness, poison green glows, frozen blue tints).

| Parameter | Type | Default | Description |
|---|---|---|---|
| `hue_shift` | number | `0.0` | Hue angle shift in degrees (`-180` to `+180`) |
| `saturation` | number | `1.0` | Saturation multiplier (`0` = grayscale, `2.0` = hyper-vibrant) |
| `value` | number | `1.0` | Value/Brightness multiplier (`0` = black, `1.5` = bright) |

```json
{ "success": true, "data": { "modified_pixels": 350, "hue_shift": 120, "saturation": 1.2, "value": 1.0 } }
```

---

## 6. Selections

### `select_rect`
Selects a rectangular region on canvas.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `x` | number | — | Top-left X |
| `y` | number | — | Top-left Y |
| `width` | number | — | Selection width |
| `height` | number | — | Selection height |
| `operation` | number | `0` | `0` = add, `1` = subtract, `2` = intersect |

---

### `select_all`
Selects the entire canvas area.

---

### `deselect`
Clears the current selection.

---

### `get_selection`
Returns whether a selection exists, its bounding box, selected pixel count, and whether the clipboard has copied pixels.

---

### `fill_selection`
Fills every selected pixel on a cel with a color. Records one undo action.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `color` | string | — | Hex fill color |
| `blend` | boolean | `false` | Alpha-blend over existing pixels |
| `layer` / `frame` | — | — | Optional cel target |

---

### `erase_selection`
Makes every selected pixel transparent on a cel.

---

### `copy_selection` / `paste_selection`
Copies selected pixels (or the whole cel if nothing is selected) into the bridge clipboard, then pastes them onto a cel. `paste_selection` accepts optional `x`/`y` destination or `dx`/`dy` offset, plus `blend` (default `true`).

---

### `select_polygon` / `select_lasso`
Selects a closed polygon or freehand lasso. `points` is `[{x,y}, ...]`. `mode` is `replace` (default), `add`, or `subtract`. Existing `select_rect` numeric `operation` values are unchanged.

### `select_ellipse`
Selects an ellipse inside `x`, `y`, `width`, `height`. Same `mode` values as polygon select.

### `get_selection_bounds`
Alias of `get_selection`. Returns `has_selection`, `x`, `y`, `width`, `height`, and `pixel_count`.

### `expand_selection` / `contract_selection`
Grows or shrinks the current selection. `width` defaults to `1`. `brush` defaults to `1` (circle); `0` is diamond and `2` is square.

---

## 7. AI Helpers

### `describe_canvas`
Reads canvas dimensions, layers, frames, and an indexed pixel snapshot.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `snapshot_width` | number | `32` | Snapshot width (max 64) |
| `snapshot_height` | number | `32` | Snapshot height (max 64) |

---

### `suggest_palette`
Suggests a color palette based on a keyword theme or lists all built-in palettes.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `theme` | string | — | Mood or style keyword (e.g. `"nes"`, `"gameboy"`, `"pico8"`, `"forest"`, `"retro"`) |
| `list_all` | boolean | `false` | If `true`, lists all available built-in palettes |

---

### `generate_sprite`
Generates a structured, step-by-step drawing plan for an AI agent to execute using `draw_pixels`, `draw_line`, etc.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `description` | string | — | What to draw (e.g. `"a golden coin with a star"`) |
| `width` | number | `16` | Canvas width |
| `height` | number | `16` | Canvas height |
| `style` | string | `"pico8"` | Palette style key |
| `animated` | boolean | `false` | Include multi-frame animation guidance |
| `frames` | number | `4` | Number of animation frames |

### `generate_scene_plan` ⭐ Scene & Landscape Planner
Generates a structured composition blueprint for large pixel art scenes, environments, and complex multi-layer illustrations. Computes rule-of-thirds focal points, horizon placement, value key silhouette hierarchies, color ramps, and layer stacks.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `prompt` | string | ✅ | Scene description (e.g. `"Moonlit mountain lake with a glowing cabin"`) |
| `width` | number | — | Canvas width (default: 320) |
| `height` | number | — | Canvas height (default: 180) |

```json
{
  "success": true,
  "data": {
    "composition": { "horizon_y": 110, "focal_point": { "x": 213, "y": 110 } },
    "value_hierarchy": ["Sky / Far Distance", "Mountains / Midground", "Lake / Foreground"],
    "suggested_layers": [
      { "name": "Sky", "type": "Pixel", "role": "Dithered gradient & stars" },
      { "name": "Mountains", "type": "Pixel", "role": "Silhouette ridge" },
      { "name": "Lake", "type": "Pixel", "role": "Water reflection" },
      { "name": "Cabin", "type": "Pixel", "role": "Focal subject with warm glow" }
    ]
  }
}
```

---

## 8. Vision & Inspection

### `capture_canvas_image`
Captures a visual screenshot of the current canvas (all layers blended) and returns it as a real MCP image artifact (`type: "image"`). Enables multimodal AI models (Claude 3.7, GPT-4o) to visually inspect their drawing, verify proportions, check lighting, and self-correct. Supports region cropping and downscaling to minimize token consumption.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `frame` | number | current | Frame index to capture |
| `x` | number | `0` | Sub-region crop X offset |
| `y` | number | `0` | Sub-region crop Y offset |
| `width` | number | — | Sub-region crop width in pixels |
| `height` | number | — | Sub-region crop height in pixels |
| `max_size` | number | — | Downscale longest dimension to this maximum size |
| `scale` | number | — | Scale multiplier (`0.01` to `32.0`). Values < 1.0 downscale to save tokens; values > 1.0 (e.g. `2`, `4`, `8`) magnify pixels using nearest-neighbor interpolation for crisp visual inspection |

---

## 9. Image Importer & Pixelizer

### `import_image`
Imports any external PNG image into Pixelorama as clean pixel art. Automatically samples and removes background colors, supports color quantization to retro palettes (PICO-8, NES, Game Boy), and streams pixels with transparency into Pixelorama.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `file_path` | string | — | Absolute path to PNG image |
| `target_width` | number | — | Optional target width in pixels |
| `target_height` | number | — | Optional target height in pixels |
| `remove_background` | boolean | `true` | Auto-detect and strip background |
| `tolerance` | number | `20` | Color distance tolerance for background cleaning |
| `palette` | string | — | Optional palette quantization (`"pico8"`, `"gameboy"`, `"nes"`) |
| `create_new_canvas` | boolean | `true` | Create new canvas or draw on active cel |
| `canvas_name` | string | `"Imported Sprite"` | Name for new canvas |

---

## 10. Procedural Game Art

### `apply_outline`
Automatically detects sprite borders on the target layer across one or multiple frames and applies an outline of specified color and thickness.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `color` | string | `"#000000"` | Outline hex color |
| `thickness` | number | `1` | Outline thickness in pixels (1–4) |
| `inside` | boolean | `false` | Inner outline (`true`) or outer border (`false`) |
| `layer` | number \| string | active | Target layer index, stable ID, or name |
| `frame` / `frames` / `from_frame` / `to_frame` / `tag` / `all_frames` | — | active | Single or multi-frame targeting |

---

### `mirror_layer`
Mirrors or flips the target cel. Essential for symmetrical characters, monsters, weapons, armor, and chests.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `axis` | string | `"horizontal"` | `"horizontal"` or `"vertical"` |
| `mode` | string | `"mirror_left_to_right"` | `"flip"`, `"mirror_left_to_right"`, `"mirror_right_to_left"`, `"mirror_top_to_bottom"`, or `"mirror_bottom_to_top"` |
| `layer` | number \| string | active | Target layer index, stable ID, or name |
| `frame` | number | active | Target frame index |

---

### `generate_color_ramp`
Calculates a 5-step shading ramp (`highlight`, `light`, `base`, `shadow`, `deepShadow`) from any base color using perceptual lighting and hue-shifting math.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `base_color` | string | ✅ | Base hex color (e.g. `"#e74c3c"`) |

---

### `apply_dithering`
Natively fills a rectangular, elliptical, or selected region inside Godot with a pixel-art dither pattern, with optional selection clipping, alpha preservation, `"keep"` non-destructive shading, string layer handles, and multi-frame targeting.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `x`, `y` | number | selection or `0` | Top-left position (optional) |
| `width`, `height` | number | selection or canvas | Region size in pixels (optional) |
| `color1`, `color2` | string | — | Two hex colors to alternate, or `"keep"`/omitted on one slot to preserve existing pixels |
| `pattern` | string | `"checker_50"` | `"checker_50"`, `"light_25"`, `"dense_75"`, `"bayer_25"`, `"bayer_50"`, `"bayer_75"`, `"horizontal"`, `"vertical"`, or `"diagonal"` |
| `shape` | string | `"rect"` | `"rect"` or `"ellipse"` (nub-free inscribed ellipse) |
| `within_selection` | boolean | `true` | Clips dithering to the active Pixelorama selection when one exists |
| `preserve_alpha` | boolean | `false` | When `true`, only modifies existing non-transparent pixels (`alpha > alpha_threshold`) |
| `alpha_threshold` | number | `0.01` | Minimum alpha when `preserve_alpha: true` |
| `blend` | boolean | `false` | Alpha-blend over existing pixels instead of overwriting |
| `layer` | number \| string | active | Target layer index, stable ID, or name |
| `frame` / `frames` / `from_frame` / `to_frame` / `tag` / `all_frames` | — | active | Single or multi-frame targeting |

---

## 11. Tilemaps & Tilesets

### `create_tileset_canvas`
Creates a canvas partitioned into an $N \times M$ grid of uniform tiles (e.g. 4×4 grid of 16×16 tiles = 64×64 canvas).

| Parameter | Type | Default | Description |
|---|---|---|---|
| `tile_size` | number | `16` | Size of individual tiles in pixels (e.g. 16 or 32) |
| `columns` | number | `4` | Number of columns |
| `rows` | number | `4` | Number of rows |
| `name` | string | `"Tileset"` | Project name |

---

### `export_tileset`
Exports the canvas as a tileset PNG and generates an accompanying JSON metadata file with tile coordinates and IDs.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `export_path` | string | — | Output file path for PNG |
| `tile_size` | number | `16` | Size of tiles in pixels |
| `generate_metadata` | boolean | `true` | Generate JSON metadata file |

---

### `create_tilemap_layer`
Creates a Pixelorama `LayerTileMap` (layer type `TILEMAP = 3`) with a new tileset and returns a stable `layer_id`. Requires Pixelorama 1.1+. The tileset starts with empty tile `0`. Draw unique tiles in `draw_pixels` mode so Auto editing can collect them, then place them with `place_tile`.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `name` | string | `"Tilemap"` | Layer name |
| `tile_size` | number \| `[w, h]` \| `{x, y}` | `16` | Tile size in pixels |
| `shape` | string | `"rectangular"` | `"rectangular"`, `"isometric"`, or `"hexagonal"` |
| `place_only` | boolean | `false` | If true, tiles can be placed but tile pixels cannot be edited. Permanent. |
| `tileset_name` | string | layer name | Optional tileset name |
| `tile_offset_axis` | string | `"horizontal"` | Hex/isometric axis: `"horizontal"` (pointy-top) or `"vertical"` (flat-top) |
| `above_layer` | number \| string | top | Insert above this layer |

---

### `set_tilemap_mode`
Switches Pixelorama between `draw_pixels` (edit tile artwork) and `draw_tiles` (stamp tiles onto the map). Autotiling requires `draw_tiles`.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `mode` | string | — | `"draw_pixels"` or `"draw_tiles"` |
| `layer_id` | number \| string | active | Optional tilemap layer to validate |

---

### `place_tile`
Places a tileset tile onto a tilemap cell. `x`/`y` are **tile coordinates**, not pixels. `tile_index` `0` is the empty tile. If autotiling is enabled, neighboring cells may change to matching transition tiles.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `layer_id` | number \| string | active | Target tilemap layer |
| `x` | number | — | Tile column (0-based) |
| `y` | number | — | Tile row (0-based) |
| `tile_index` | number | `0` | Tileset index to place |
| `rotation` | number | `0` | Clockwise rotation: `0`, `90`, `180`, or `270` |
| `flip_h` | boolean | `false` | Flip horizontally after rotation |
| `flip_v` | boolean | `false` | Flip vertically after rotation |
| `frame` | number | active | Target frame |

---

### `set_autotiling_bits`
Sets peering/connection bits on one tileset tile, matching Pixelorama's Tiles Property Painter. A `1` flag means that neighbor connects to the same terrain. Requires Pixelorama 1.2+.

`bits` may be:
- an 8-flag array `[E, SE, S, SW, W, NW, N, NE]`
- a 16-flag array in Godot `CellNeighbor` order
- a 16-bit neighbor bitmask (`bit 0` = right side)

| Parameter | Type | Default | Description |
|---|---|---|---|
| `layer_id` | number \| string | active | Tilemap layer whose tileset is edited |
| `tile_index` | number | — | Tileset index to annotate |
| `bits` | number \| array | — | 8 flags, 16 flags, or a bitmask |

---

### `enable_autotiling`
Turns Pixelorama autotiling on or off for tile placement. Enabling it also switches the editor to `draw_tiles`. Requires Pixelorama 1.2+.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `layer_id` | number \| string | active | Tilemap layer to validate |
| `enabled` | boolean | — | `true` to autotile while placing |

---

### `get_tilemap_info`
Returns tile size, shape, current mode, autotiling state, place-only flag, tileset tile count, and occupied cell count.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `layer_id` | number \| string | active tilemap | Target tilemap layer |
| `frame` | number | active | Frame to inspect |

---

## 12. Direct Godot 4 Resource Export

### `export_godot_spriteframes`
Exports animation frame PNGs directly into a Godot project folder and generates a native Godot 4 `SpriteFrames` text resource (`.tres`) ready to attach to an `AnimatedSprite2D` node.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `target_dir` | string | — | Destination directory (e.g. `"/path/to/godot_project/assets/characters/"`) |
| `sprite_name` | string | — | Base name for sprite (e.g. `"knight"`) |
| `animation_name` | string | `"default"` | Animation name in Godot (e.g. `"walk"`, `"idle"`) |
| `fps` | number | `8` | Animation playback speed |
| `loop` | boolean | `true` | Whether animation loops |

---

### `export_godot_tileset`
Exports a tileset PNG and generates a native Godot 4 `TileSet` text resource (`.tres`) with a pre-configured `TileSetAtlasSource` ready to attach to a `TileMap` or `TileMapLayer` node.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `target_dir` | string | — | Destination directory (e.g. `"/path/to/godot_project/assets/tilesets/"`) |
| `tileset_name` | string | — | Base name for tileset (e.g. `"dungeon_tiles"`) |
| `tile_size` | number | `16` | Tile size in pixels (e.g. 16 or 32) |

---

## 13. Advanced Project & Viewport Guides

### `open_project`
Open an existing native Pixelorama `.pxo` project file from disk.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `path` | string | ✅ | Absolute file path to the `.pxo` file |

---

### `set_tile_mode`
Enable Pixelorama's native 3×3 live repeating viewport tile mode for seamless textures.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `mode` | string | `"both"` | `"off"`, `"x"`, `"y"`, or `"both"` |

---

### `set_symmetry_guide`
Enable and configure horizontal & vertical symmetry guide planes.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `horizontal` | boolean | `false` | Enable horizontal symmetry axis |
| `vertical` | boolean | `false` | Enable vertical symmetry axis |
| `x_pos` | number | `center` | X position for vertical mirror line |
| `y_pos` | number | `center` | Y position for horizontal mirror line |

---

### `set_onion_skinning`
Configure past/future frame ghosting overlays in the live animation editor.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `enabled` | boolean | `true` | Enable/disable onion skinning |
| `past_frames` | number | `1` | Number of past frames shown |
| `future_frames` | number | `1` | Number of future frames shown |
| `blue_red_tint` | boolean | `true` | Blue/Red color tinting |

---

## 14. Animation Tags & Timeline Superchargers

### `add_animation_tag`
Define named animation ranges (e.g. "idle", "walk", "attack") with color bands in the timeline.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `name` | string | ✅ | Tag name (e.g. `"attack"`) |
| `from_frame` | number | ✅ | Start frame index (0-based) |
| `to_frame` | number | ✅ | End frame index (0-based) |
| `color` | string | `"#ff5500"` | Hex color for timeline tag marker |

---

### `get_animation_tags`
List all animation tracks, their frame spans, and marker colors.

---

### `delete_animation_tag`
Delete an animation tag by name or index.

---

### `reverse_frames`
Reverse the order of timeline frames (or a sub-range) for ping-pong loops.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `from_frame` | number | `0` | Starting frame index |
| `to_frame` | number | `last` | Ending frame index |

---

### `tween_cel`
Interpolate cel translation `(dx, dy)` across intermediate frames for smooth motion.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `src_frame` | number | — | Starting frame index |
| `dst_frame` | number | — | Target frame index |
| `dx`, `dy` | number | `0` | Total translation offsets |

---

### `export_gif` / `export_apng`
Render animated `.gif` or `.apng` directly to disk, with optional tag/range filtering and crisp nearest-neighbor scaling.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `path` | string | ✅ | Destination file path |
| `scale` | number | — | Non-destructive nearest-neighbor upscale multiplier (`1..32`, default `1`) |
| `tag` | string | — | Optional animation tag name — exports only frames belonging to that tag |
| `start_frame` / `end_frame` | number | — | Optional 0-based inclusive frame range to export |

---

### `export_aseprite_json`
Export a spritesheet PNG alongside standard Aseprite-compatible `.json` metadata (Unity, Godot, Unreal, Phaser).

| Parameter | Type | Required | Description |
|---|---|---|---|
| `target_dir` | string | ✅ | Output directory |
| `base_name` | string | project name | Filename prefix |

---

### `import_spritesheet`
Slice an external spritesheet image into sequential timeline frames in Pixelorama.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `path` | string | — | File path to spritesheet |
| `frame_width` | number | `32` | Width of single frame |
| `frame_height` | number | `32` | Height of single frame |
| `start_frame` | number | `0` | Insert position |

---

## 15. Advanced Selections & Floating Transforms

### `select_by_color` (Magic Wand)
Select pixels matching target color with tolerance. Contiguous or global.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `color` | string | — | Hex color to match |
| `tolerance` | number | `0.05` | Match tolerance (0.0 to 1.0) |
| `contiguous` | boolean | `false` | Flood fill from start coordinates |

---

### `invert_selection`
Invert the active selection mask.

---

### `transform_selection`
Shift only the selected pixels by `(dx, dy)` on the active cel.

---

## 16. Layer Operations & Organizations

### `duplicate_layer`
Clone an entire layer and all its cels across every frame.

---

### `merge_layers`
Merge a source layer down into a target layer with alpha blending.

---

### `create_layer_group`
Create a folder / GroupLayer in Pixelorama.

---

## 17. FX, Typography & QA Linters

### `apply_drop_shadow`
Generate an offset silhouette cast shadow under the sprite or as a new layer.

---

### `apply_glow`
Generate a soft neon/magic bloom halo around non-transparent pixels.

---

### `apply_gradient`
Fills a bounding box with linear or radial gradients, Bayer dithering, alpha preservation, and customizable falloff curves.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `x1`, `y1` | number | ✅ | Start corner coordinates |
| `x2`, `y2` | number | ✅ | End corner coordinates |
| `color1` | string | ✅ | Start color hex (e.g. `"#ffe9c4"`) |
| `color2` | string | ✅ | End color hex (e.g. `"#ffe9c400"`) |
| `type` | string | — | `"linear"`, `"radial"`, or `"elliptical"` (default: `"linear"`) |
| `shape` | string | — | Alias for `type`: `"circle"`, `"ellipse"`, `"radial"`, or `"elliptical"` |
| `direction` | string | — | Linear gradient direction: `"auto"` (default: automatically infers `"horizontal"` if width > height, otherwise `"vertical"`), `"horizontal"` (left to right), or `"vertical"` (top to bottom) |
| `falloff` | string | — | `"linear"` (default), `"smoothstep"` (cubic S-curve), `"inverse_square"` (bloom/light decay), `"exponential"`, or `"feather"` |
| `feather` | number | — | Feather edge softening fraction (0.0 to 1.0, default: 0.0) |
| `alpha` | number | — | Overall opacity multiplier (0.0 to 1.0, default: 1.0) |
| `blend` | boolean | — | `true` (default): Alpha-blends into cel without wiping underlying pixels. Alpha-0 texels are safely skipped. |
| `dither` | boolean | — | Enable 4×4 Bayer ordered dithering (default: `true`, auto-disabled when `color2` is fully transparent) |
| `layer` | number \| string | — | Target layer index, name, or `layer_id` |
| `frame` | number | — | Target frame index |

---

### `eval_gdscript` ⚡ Dynamic In-Engine GDScript Execution
Executes GDScript dynamically inside Pixelorama/Godot at engine speed. Provides direct access to `image` (`Image`), `project`, `api` (`ApiContext`), and Godot classes for procedural generation, noise fields, and custom drawing loops in milliseconds. Automatically creates an undo action so modifications are completely reversible.

**Key Capabilities:**
- **Bulk Image / Buffer Returns**: The script can directly construct and return a new `Image` or raw `PackedByteArray` (RGBA8/RGB8) to replace the canvas in one step, avoiding per-pixel overhead ($< 0.1$ ms).
- **Auto-Canvas Adaptation**: If `run()` returns an `Image` with different dimensions from the project, Pixelorama automatically resizes all cels and the project canvas to fit the new artwork.
- **Transparent Bounds Guarding & Crash Immunity**: All `image.set_pixel()` and `image.get_pixel()` calls are automatically bounds-checked in-engine. Calls to `.get_width()` and `.get_height()` are transparently rewritten with safe null guards so uninitialized images safely return 0 instead of triggering native `SIGSEGV` faults.
- **Cross-Layer Read Access & Helpers via `api`**:
  - `api.get_pixel(x, y, layer, frame)` — Read color from any layer by index, name, or UUID.
  - `api.get_layer_image(layer, frame)` — Return a safe clone of any layer's `Image`. If the layer does not exist or is empty, safely returns an empty transparent canvas-sized `Image` fallback instead of null to prevent null pointer crashes.
  - `api.has_layer(layer)` — Returns `bool` indicating whether a layer exists by index, name, or UUID.
  - `api.is_valid_image(image)` — Returns `bool` checking if an image object is non-null and non-empty.
  - `api.get_composite_image(frame)` — Return the blended canvas image up to the current frame.
  - `api.get_layers()` — Query metadata and names of all layers.
  - `api.get_canvas_size()` — Returns `Vector2i` dimensions of the canvas.
  - `api.create_image(w, h)` — Creates a new RGBA8 `Image` initialized to the canvas size or custom dimensions.
  - `api.set_pixel_safe(image, x, y, color)` — Safe bounds-guarded pixel setter returning `bool`.
- **Arbitrary Custom Return Values**: `run()` can return arbitrary JSON-serializable types (`String`, `Array`, `Dictionary`, `int`, `float`, `bool`). The return value is printed under `Value:` in the response.
- **Canvas Auto-Resize Warning**: If `run()` returns an `Image` or `PackedByteArray` with dimensions differing from the canvas, Pixelorama automatically resizes all cels and emits an explicit warning (`⚠️ Canvas automatically resized from WxH to WxH because returned buffer had different dimensions`) in the response so callers are immediately alerted.
- **Engine Quirks & Best Practices**:
  - **Function ordering**: Declare helper functions before calling them in `run()`, or keep script structure linear (Godot dynamic `reload()` parser quirk).
  - **Typed math functions**: Use `maxf()` / `maxi()` instead of generic `max()` when operands involve Variant expressions.
- **Memory Bounding with `record_undo`**: When running heavy multi-layer procedural passes (e.g. 14 layers generating 330+ KB full-canvas buffers), set `record_undo: false` to commit directly to cels without pushing intermediate images to the UndoRedo stack, saving hundreds of megabytes of editor RAM.
- **Inline Safe Cast Sanitizer**: Transparently strips dangerous inline casts like `(expr as PackedFloat32Array)[x]` so Godot evaluates subscripting dynamically instead of crashing release builds with native `SIGSEGV` page faults.
- **Execution Watchdog & Bounded Wait**: Main thread execution is protected by a 60-second watchdog with bounded semaphore polling (`try_wait`). Long or hanging scripts cleanly abort with HTTP 504 without locking the background thread or making `/health` unresponsive.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `code` | string | ✅ | GDScript code to execute. Can define `func run(api, image: Image, project, params: Dictionary)` (returning `Image`, `PackedByteArray`, or arbitrary JSON-serializable `Variant`) or provide bare statements mutating `image` |
| `layer` | number \| string | — | Target layer index, name, or stable `layer_id` (defaults to active layer) |
| `frame` | number | — | Target frame index (defaults to active frame) |
| `params` | object | — | Optional custom dictionary passed into the script |
| `record_undo` | boolean | — | If true (default), records this change in Pixelorama's Undo/Redo history. Set to false during heavy multi-layer bulk procedural generation passes to drastically conserve editor memory |

```gdscript
# Example 1: Custom Dictionary return (stats & counts)
func run(api, image: Image, project, params: Dictionary) -> Dictionary:
    var lit_count = 0
    for y in range(image.get_height()):
        for x in range(image.get_width()):
            if image.get_pixel(x, y).a > 0.0:
                lit_count += 1
    return { "lit_pixels": lit_count, "coverage": float(lit_count) / float(image.get_width() * image.get_height()) }

# Example 2: Bulk Image return (creates and returns a new Image directly)
func run(api, image: Image, project, params: Dictionary) -> Image:
    var new_img = Image.create(project.size.x, project.size.y, false, Image.FORMAT_RGBA8)
    new_img.fill(Color("#1a1a2e"))
    return new_img
```

---

### `check_seamless_tile`
Verify and auto-fix tile wrap-around border seams.

---

### `draw_text`
Render crisp full printable ASCII (32–126) bitmap pixel typography directly onto the canvas — uppercase (`A–Z`), true lowercase (`a–z` with descenders), digits (`0–9`), and all standard ASCII punctuation/symbols — with optional drop shadow, outline, custom letter spacing, and fixed `cell_width` for bitmap font atlases.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `text` | string | — | Text string to render (ASCII 32–126 + `\n` newlines) |
| `x`, `y` | number | `0` | Starting top-left X/Y position in pixels |
| `color` | string | `#ffffff` | Font hex color |
| `scale` | number | — | Explicit integer pixel scaling factor (`1` to `8`). Takes precedence over `font_size` |
| `font_size` | number | `8` | Font size ladder (`4..64`): `4..10` → 1×, `11..18` → 2×, `19..26` → 3×, `27..34` → 4×, `>34` → `round(fs/7)` |
| `shadow_color` | string | — | Optional drop-shadow hex color rendered behind text/outline |
| `shadow_offset_x`, `shadow_offset_y` | number | `scale` | Shadow offset in pixels |
| `outline_color` | string | — | Optional 1-texel outline hex color around glyphs |
| `outline_mode` | string | `"full"` | `"full"` (8-way) or `"cardinal"` (4-way N/S/E/W) |
| `letter_spacing` | number | `1` | Horizontal spacing in unscaled font texels |
| `cell_width` | number | — | Optional fixed advance width per character in unscaled texels (for bitmap font sheets) |
| `layer` | number \| string | active | Target layer index, stable ID, or name |
| `frame` | number | active | Target frame index |

---

### `validate_sprite`
Run QA checks across a single cel, an animation tag, or an entire multi-frame strip — detects enclosed holes, orphan pixels, color counts, bounding boxes, and optional compliance against a named Pixelorama palette (`palette: "haven_master"` or `"active"`) or explicit `allowed_colors`.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `all_layers` | boolean | `false` | Composite all visible layers (`true`) or validate a single layer (`false`) |
| `layer` | number \| string | active | Target layer index, stable ID, or name |
| `frame` / `frames` / `from_frame` / `to_frame` / `tag` / `all_frames` | — | active | Single-cel or full-strip/tag QA sweep |
| `palette` | string | — | Named Pixelorama global/project palette (or `"active"`) to validate every pixel against |
| `allowed_colors` | string[] | — | Explicit list of allowed hex colors |
| `palette_tolerance` | number | `0` | RGB tolerance (`0` = exact 8-bit match) |
| `ignore_alpha_for_palette` | boolean | `true` | Match pixel RGB against palette RGB regardless of alpha |
| `check_holes` / `check_orphans` | boolean | `true` | Toggle enclosed hole and orphan pixel checks |

---

### `get_layer_markers`
Extract all non-transparent pixel coordinates from any layer (including **hidden** layers such as `"anchors"`, `"sockets"`, or `"hitboxes"`) across one or all frames, returning `{ "<frame>": { "#rrggbb": [[x, y], ...] } }` directly from Pixelorama without unpacking `.pxo` ZIP files.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `layer` | number \| string | active | Target layer index, stable ID, or name (works when hidden) |
| `frame` / `frames` / `from_frame` / `to_frame` / `tag` / `all_frames` | — | all frames | Frame selection (defaults to scanning all frames when omitted) |
| `include_alpha` | boolean | `false` | Emit `#rrggbbaa` keys instead of `#rrggbb` |
| `include_empty_frames` | boolean | `false` | Include `{}` entries for frames with no markers |
| `min_alpha` | number | `0.01` | Minimum alpha to include a pixel |
| `colors` | string[] | — | Optional filter list of marker hex colors |
| `max_pixels_per_frame` | number | `4096` | Safety cap on marker pixels returned per frame |

---

### `batch_commands`
Execute an ordered sequence of up to 200 Pixelorama tool commands inside Godot in a single MCP/HTTP round-trip. Enforces strict tool allowlisting (disallowing nested `batch_commands` and `eval_gdscript`) and `path_guard.ts` validation on all export/save operations.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `operations` | `{ tool, params }[]` | ✅ | Ordered array of tool operations (`1..200`) |
| `stop_on_error` | boolean | `true` | Halt at first failure (`true`) or continue remaining operations (`false`) |

```json
{
  "success": true,
  "data": {
    "text": "GAME OVER",
    "chars_drawn": 9,
    "scale": 2,
    "glyph_height": 10,
    "char_advance": 10,
    "line_height": 14,
    "pos": [16, 24],
    "bounding_box": {
      "left": 16,
      "top": 24,
      "right": 104,
      "bottom": 33,
      "width": 89,
      "height": 10,
      "advance": 90
    }
  }
}
```

---

### `get_palette_usage`
Get a frequency histogram and palette breakdown of colors on the canvas or active cel. Automatically bounded to prevent LLM context overflows on noisy textures.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `top` | number | `32` | Maximum number of top color entries to return in the list (0 for all) |
| `all_layers` | boolean | `true` | Analyze composite canvas (`true`) or active cel only (`false`) |
| `layer` | number \| string | — | Target layer when `all_layers: false` |
| `frame` | number | current | Target frame index |

```json
{
  "success": true,
  "data": {
    "unique_colors_count": 16615,
    "total_colored_pixels": 166678,
    "top": 32,
    "colors": [
      { "color": "#1a1c23ff", "count": 45210, "percentage": 27.1 },
      { "color": "#3f465eff", "count": 21890, "percentage": 13.1 }
    ]
  }
}
```

---

### `clean_isolated_pixels`
Scan and remove 1px orphan noise pixels.

---

### `remap_to_palette`
Quantize and snap canvas pixels to the nearest colors in a target palette.

---

### `enable_indexed_mode`
Alias of `set_color_mode({mode:"indexed"})`.

### `set_indexed_palette`
Enables indexed mode and activates a palette by `name`. If the palette is missing and `colors` is provided, the palette is created. `remap: true` snaps existing pixels.

### `get_indexed_info`
Returns `is_indexed`, active `palette_name`, and `color_count`.

---

## 18. 3D Layers

Requires Pixelorama 1.2+. Objects are layer-scoped and shared across frames. After edits the plugin seeks the layer `AnimationPlayer` per frame and copies the shared viewport into each `Cel3D` before the command returns. `list_3d_objects` omits `Root3D`.

### `add_3d_layer`
Creates a 3D layer. Equivalent to `add_layer` with `type: 2`.

### `add_3d_object`
Adds a primitive (`box|sphere|capsule|cylinder|prism|torus|plane|text`) to a 3D layer. Optional `position`, `rotation` (degrees), `scale`, and `name`. Returns `object_id`.

### `import_gltf` / `import_obj`
Imports a `.gltf`/`.glb` scene or `.obj` mesh onto an existing 3D layer. Paths go through `path_guard`.

### `set_3d_transform`
Sets `position`, `rotation` (Euler degrees), `scale`, or a 9-float `basis`. The change is keyed on the current frame.

### `set_3d_material`
Sets `albedo_color`, optional `texture_path`, `metallic`, `roughness`, `emission`, and `emission_energy`.

### `animate_3d_property`
Keys a property such as `position`, `rotation`, `scale`, or `mesh:material:albedo_color` at a frame. `interpolation`: `linear|constant|cubic`.

### `list_3d_objects`
Lists `object_id`, name, type, transform, and parent path. `Root3D` is omitted. The default directional light is marked `default: true`.

### `get_3d_object` / `remove_3d_object`
Inspect one object, or remove it. `Root3D` and the layer camera cannot be removed.

### `add_3d_light`
Adds `dir_light`, `spot_light`, or `omni_light`. Optional `color`, `energy`, and transform.

### `get_3d_camera` / `set_3d_camera`
Read or set camera `position`, `rotation` (degrees), and `fov`.

### `bake_3d_frame`
Copies the 3D cel render for a frame onto `target_layer` (pixel layer).

### `draw_on_3d`
Albedo paint: `object_id` plus `u`/`v` (0-1) or texture `x`/`y` and `color`. Optional `size` brush. UV `v` is flipped so 0 is the top of the texture. Undoable.

---

## 19. Audio Layers

Audio layers work on Pixelorama 1.1+. Only `.mp3` and `.wav`. Invisible layers do not play.

### `add_audio_layer`
Creates an audio layer from `audio_path`. Optional `name` and `start_frame`.

### `set_audio_start_frame`
Sets `playback_frame` with undo.

### `get_audio_info`
Returns path/type, duration, start frame, and visibility. The original import path is stored on the layer.

### `replace_audio`
Replaces the stream on an existing audio layer. Path goes through `path_guard`.

### `set_audio_visible`
Shows or hides an audio layer. Hidden audio layers do not play.

---

## 20. Layer FX & Keyframes

These tools edit Pixelorama's non-destructive `LayerEffect` stack. Destructive bakers such as `apply_outline` and `apply_drop_shadow` remain available.

### `list_layer_effects` / `add_layer_effect` / `remove_layer_effect` / `set_layer_effect_parameter` / `reorder_layer_effects`
CRUD for layer effects. Friendly `effect_type` values include `outline`, `drop_shadow`, `gradient_map`, `color_curves`, `offset`, `adjust_hsv`, and `index_map`. `add_layer_effect` seeds shader default params immediately. Optional `shader_path` must be a guarded `.gdshader` / `.gdshaderinc` file.

### `list_custom_effects`
Lists built-in shaders and user `.gdshader` / `.gdshaderinc` files, including Pixelorama's `user://shaders` directory.

### `set_layer_effects_enabled`
Enables or disables the whole effect stack on a layer.

### `apply_layer_effect`
Bakes one effect onto pixel cels, then removes that effect from the stack.

### `add_keyframe` / `remove_keyframe` / `list_keyframes` / `set_keyframe_interpolation`
Keyframe opacity or effect params. Property paths: `"opacity"` or `"effect:<index>:<param>"`. If opacity keys exist, animate with `add_keyframe` rather than `set_layer_opacity`.

---

## 21. Compact Cels, Indexed Mode & Polish

### `draw_brush_stroke`
Stamps a circular brush along `points` with `size` and `hardness`. `pixels_drawn` counts unique pixels.

### `move_selection` / `border_selection`
Translate the selection mask, or replace it with a border of `width`/`brush`.

### Guides
`add_guide`, `get_guides`, and `clear_guides` were already available.

Wrong-layer-type errors now name the actual layer type, for example: `Layer 'Body' [2] is a Pixel layer; tilemap tools requires a TileMap layer`.


