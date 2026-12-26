/**
 * Canvas & Project Tools
 *
 * Tools for creating canvases, getting project info, saving, exporting,
 * auto-cropping, and integer scaling.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { sendCommand } from "../bridge/pixelorama_client.js";
import { coerceInt, coerceBool, coerceFloat, layerHandleSchema, frameRangeFields } from "../utils/schema_helpers.js";
import { resolveSafeInputFile, resolveSafeOutputFile, RASTER_INPUT_EXTENSIONS } from "../utils/path_guard.js";

export function registerCanvasTools(server: McpServer): void {
  server.tool(
    "create_canvas",
    "Create a new canvas/project in Pixelorama with the specified dimensions, name, and optional fill color.",
    {
      width: coerceInt(1, 4096)
        .default(64)
        .describe("Canvas width in pixels"),
      height: coerceInt(1, 4096)
        .default(64)
        .describe("Canvas height in pixels"),
      name: z
        .string()
        .default("untitled")
        .describe("Project name"),
      fill_color: z
        .string()
        .optional()
        .describe("Fill color as hex (e.g. '#FF0000' or 'transparent')"),
    },
    async ({ width, height, name, fill_color }) => {
      const result = await sendCommand("create_canvas", {
        width,
        height,
        name,
        fill_color: fill_color || "",
      });

      return {
        content: [
          {
            type: "text" as const,
            text: result.success
              ? `✅ Canvas created: ${width}×${height} pixels, name: "${name}"`
              : `❌ Failed to create canvas: ${result.error}`,
          },
        ],
      };
    }
  );

  server.tool(
    "get_canvas_info",
    "Get information about the current canvas/project including dimensions, number of layers, frames, and which layer/frame is active.",
    {},
    async () => {
      const result = await sendCommand("get_canvas_info", {});

      if (result.success && result.data) {
        const d = result.data;
        return {
          content: [
            {
              type: "text" as const,
              text: `Canvas Info:\n- Name: ${d.name}\n- Size: ${d.width}×${d.height}\n- Layers: ${d.layers}\n- Frames: ${d.frames}\n- Active layer: ${d.current_layer}\n- Active frame: ${d.current_frame}`,
            },
          ],
        };
      }

      return {
        content: [
          { type: "text" as const, text: `❌ ${result.error}` },
        ],
      };
    }
  );

  server.tool(
    "list_canvases",
    "List all open canvas/project tabs in Pixelorama with their index, name, dimensions, frame count, layer count, save path, and active status.",
    {},
    async () => {
      const result = await sendCommand("list_canvases", {});
      if (result.success && result.data) {
        const d = result.data;
        const list = (d.canvases as Array<{
          index: number;
          name: string;
          width: number;
          height: number;
          layers: number;
          frames: number;
          save_path: string;
          has_unsaved_changes: boolean;
          is_active: boolean;
        }>)
          .map(
            (c) =>
              `  [${c.index}] ${c.is_active ? "👉 " : "   "}"${c.name}" (${c.width}×${c.height}, ${c.layers} layers, ${c.frames} frames)${c.save_path ? ` [${c.save_path}]` : " [unsaved]"}${c.has_unsaved_changes ? " ⚠️" : ""}`
          )
          .join("\n");
        return {
          content: [
            {
              type: "text" as const,
              text: `Open Canvases (${d.total_canvases} total, active: [${d.active_index}]):\n${list}`,
            },
          ],
        };
      }
      return { content: [{ type: "text" as const, text: `❌ ${result.error}` }] };
    }
  );

  server.tool(
    "switch_canvas",
    "Switch active focus to a different open canvas/project tab by its name or 0-based index (e.g. name='Card_Oak', canvas='Card_Oak', or index=0).",
    {
      name: z.string().optional().describe("Canvas name to switch to (e.g. 'Card_Oak' or 'Sheet')"),
      canvas: z.union([z.string(), z.number()]).optional().describe("Canvas name or 0-based index to switch to"),
      index: coerceInt(0).optional().describe("Canvas/project tab index to switch to (0-based)"),
    },
    async ({ name, canvas, index }) => {
      const payload: Record<string, unknown> = {};
      if (name !== undefined) payload.name = name;
      if (canvas !== undefined) payload.canvas = canvas;
      if (index !== undefined) payload.index = index;
      if (payload.name === undefined && payload.canvas === undefined && payload.index === undefined) {
        return {
          content: [
            {
              type: "text" as const,
              text: "❌ Please provide 'name', 'canvas' (name or index), or 'index' to switch_canvas",
            },
          ],
        };
      }
      const result = await sendCommand("switch_canvas", payload);
      return {
        content: [
          {
            type: "text" as const,
            text: result.success
              ? `✅ Switched to canvas [${result.data?.active_index}] "${result.data?.name}" (${result.data?.width}×${result.data?.height})`
              : `❌ ${result.error}`,
          },
        ],
      };
    }
  );

  server.tool(
    "close_canvas",
    "Close an open canvas/project tab in Pixelorama by its index. When closing the last remaining tab, automatically replaces it with a fresh blank 64×64 'untitled' canvas by default (pass replace_with_blank: false to block closing the last tab instead).",
    {
      index: coerceInt(0).optional().describe("Canvas index to close (defaults to currently active canvas)"),
      replace_with_blank: coerceBool()
        .default(true)
        .describe("If true (default) and closing the only open canvas, opens a fresh blank 64×64 'untitled' canvas before closing; if false, blocks closing the last remaining canvas"),
    },
    async ({ index, replace_with_blank }) => {
      const params: Record<string, unknown> = { replace_with_blank };
      if (index !== undefined) params.index = index;
      const result = await sendCommand("close_canvas", params);
      const replacedNote = result.data?.replaced_with_blank ? " (replaced with fresh blank 'untitled' canvas)" : "";
      return {
        content: [
          {
            type: "text" as const,
            text: result.success
              ? `✅ Closed canvas [${result.data?.closed_index}] "${result.data?.closed_name}"${replacedNote}. Remaining canvases: ${result.data?.remaining_canvases} (active: [${result.data?.active_index}])`
              : `❌ ${result.error}`,
          },
        ],
      };
    }
  );

  server.tool(
    "rename_canvas",
    "Rename the active canvas/project tab or a canvas by index.",
    {
      name: z.string().min(1).describe("New name for the canvas (e.g. 'Character_Sheet', 'Dungeon_Tiles')"),
      index: coerceInt(0).optional().describe("Canvas index to rename (defaults to currently active canvas)"),
    },
    async ({ name, index }) => {
      const params: Record<string, unknown> = { name };
      if (index !== undefined) params.index = index;
      const result = await sendCommand("rename_canvas", params);
      return {
        content: [
          {
            type: "text" as const,
            text: result.success
              ? `✅ Canvas [${result.data?.index}] renamed from "${result.data?.old_name}" to "${result.data?.name}"`
              : `❌ ${result.error}`,
          },
        ],
      };
    }
  );

  server.tool(
    "save_project",
    "Save the active project to Pixelorama's native .pxo format (preserves all layers, animation frames, palettes, and cels). Provide 'path' to save a new project or specify a target file path.",
    {
      path: z.string().optional().describe("File path to save the .pxo project file (e.g. '/path/to/my_art.pxo')"),
    },
    async ({ path }) => {
      const params: Record<string, unknown> = {};
      if (path) {
        try {
          params.path = resolveSafeOutputFile(path, [".pxo"], "path");
        } catch (err) {
          return {
            content: [{ type: "text" as const, text: `❌ ${err instanceof Error ? err.message : String(err)}` }],
          };
        }
      }
      const result = await sendCommand("save_project", params);
      return {
        content: [
          {
            type: "text" as const,
            text: result.success
              ? `✅ Project saved to: ${result.data?.path}${result.data?.size_bytes !== undefined ? ` (${result.data.size_bytes} bytes)` : ""}`
              : `❌ ${result.error}`,
          },
        ],
      };
    }
  );

  server.tool(
    "export_image",
    "Export the current canvas as a PNG image to the specified file path, with optional non-destructive nearest-neighbor scaling.",
    {
      path: z.string().describe("Absolute file path to save the PNG (e.g. '/home/user/sprite.png')"),
      frame: coerceInt(0)
        .default(0)
        .describe("Frame index to export (0-based)"),
      scale: coerceInt(1, 32)
        .default(1)
        .describe("Non-destructive upscale multiplier (e.g. 1 for native, 2 for 2x, 4 for 4x, 8 for 8x crisp pixel scaling)"),
    },
    async ({ path, frame, scale }) => {
      let safePath: string;
      try {
        safePath = resolveSafeOutputFile(path, [".png"], "path");
      } catch (err) {
        return {
          content: [{ type: "text" as const, text: `❌ ${err instanceof Error ? err.message : String(err)}` }],
        };
      }
      const result = await sendCommand("export_image", { path: safePath, frame, scale });
      return {
        content: [
          {
            type: "text" as const,
            text: result.success
              ? `✅ Image exported to: ${path} (${result.data?.width}×${result.data?.height}px, scale: ${result.data?.scale ?? scale}x)`
              : `❌ ${result.error}`,
          },
        ],
      };
    }
  );

  server.tool(
    "fit_viewport",
    "Center and fit the canvas in the Pixelorama viewport. Call this after creating or finishing a drawing.",
    {},
    async () => {
      const result = await sendCommand("fit_viewport", {});
      return {
        content: [
          {
            type: "text" as const,
            text: result.success
              ? "✅ Viewport fitted to canvas"
              : `❌ ${result.error}`,
          },
        ],
      };
    }
  );

  server.tool(
    "crop_to_content",
    "Automatically trim and crop the canvas to fit the bounding box of non-transparent pixels. Perfect for removing excess blank space around drawn sprites.",
    {},
    async () => {
      const result = await sendCommand("crop_to_content", {});
      if (result.success && result.data) {
        const orig = result.data.original_size as number[];
        const nsize = result.data.new_size as number[];
        const crop = result.data.crop_rect as number[];
        return {
          content: [
            {
              type: "text" as const,
              text: `✅ Canvas cropped to content: ${orig[0]}×${orig[1]} → ${nsize[0]}×${nsize[1]} pixels (Bounds: x=${crop[0]}, y=${crop[1]})`,
            },
          ],
        };
      }
      return { content: [{ type: "text" as const, text: `❌ ${result.error}` }] };
    }
  );

  server.tool(
    "resize_canvas",
    "Expand or crop the canvas dimensions non-destructively (without scaling pixels) using Pixelorama's native undoable DrawingAlgos.resize_canvas. Supports 9-point anchor positioning or explicit pixel offsets.",
    {
      width: coerceInt(1, 4096).describe("New canvas width in pixels"),
      height: coerceInt(1, 4096).describe("New canvas height in pixels"),
      anchor: z
        .enum([
          "top_left",
          "top_center",
          "top_right",
          "center_left",
          "center",
          "center_right",
          "bottom_left",
          "bottom_center",
          "bottom_right",
        ])
        .default("top_left")
        .describe("Anchor point for existing content when offset_x/offset_y are omitted (default: 'top_left')"),
      offset_x: coerceInt(-4096, 4096)
        .optional()
        .describe("Explicit horizontal pixel offset for existing content (overrides anchor)"),
      offset_y: coerceInt(-4096, 4096)
        .optional()
        .describe("Explicit vertical pixel offset for existing content (overrides anchor)"),
    },
    async ({ width, height, anchor, offset_x, offset_y }) => {
      const params: Record<string, unknown> = { width, height };
      if (offset_x !== undefined) params.offset_x = offset_x;
      if (offset_y !== undefined) params.offset_y = offset_y;
      if (offset_x === undefined && offset_y === undefined) {
        params.anchor = anchor;
      }
      const result = await sendCommand("resize_canvas", params);
      if (result.success && result.data) {
        const orig = result.data.original_size as number[];
        const nsize = result.data.new_size as number[];
        const off = result.data.offset as number[];
        return {
          content: [
            {
              type: "text" as const,
              text: `✅ Canvas resized (non-scaling): ${orig[0]}×${orig[1]} → ${nsize[0]}×${nsize[1]} px (offset: [${off[0]}, ${off[1]}], anchor: ${result.data.anchor})`,
            },
          ],
        };
      }
      return { content: [{ type: "text" as const, text: `❌ ${result.error}` }] };
    }
  );

  server.tool(
    "scale_canvas",
    "Scale the canvas using pixel-perfect nearest-neighbor interpolation. Use integer factors (2, 3, 4) for crisp retro scaling.",
    {
      factor: coerceInt(1, 16)
        .optional()
        .describe("Integer scaling factor (e.g. 2 for 2x, 4 for 4x upscale)"),
      width: coerceInt(1, 8192)
        .optional()
        .describe("Explicit target width in pixels"),
      height: coerceInt(1, 8192)
        .optional()
        .describe("Explicit target height in pixels"),
    },
    async ({ factor, width, height }) => {
      const params: Record<string, unknown> = {};
      if (factor !== undefined) params.factor = factor;
      if (width !== undefined) params.width = width;
      if (height !== undefined) params.height = height;

      const result = await sendCommand("scale_canvas", params);
      if (result.success && result.data) {
        const orig = result.data.original_size as number[];
        const nsize = result.data.new_size as number[];
        return {
          content: [
            {
              type: "text" as const,
              text: `✅ Canvas scaled from ${orig[0]}×${orig[1]} to ${nsize[0]}×${nsize[1]} pixels`,
            },
          ],
        };
      }
      return { content: [{ type: "text" as const, text: `❌ ${result.error}` }] };
    }
  );

  server.tool(
    "open_project",
    "Open an existing Pixelorama project file (.pxo) by its absolute path on disk.",
    {
      path: z.string().describe("Absolute file path to the .pxo project file"),
    },
    async ({ path }) => {
      let safePath: string;
      try {
        safePath = resolveSafeInputFile(path, [".pxo"], 200 * 1024 * 1024, "path");
      } catch (err) {
        return {
          content: [{ type: "text" as const, text: `❌ ${err instanceof Error ? err.message : String(err)}` }],
        };
      }
      const result = await sendCommand("open_project", { path: safePath });
      return {
        content: [
          {
            type: "text" as const,
            text: result.success
              ? `✅ Project opened: "${result.data?.name}" (${result.data?.width}×${result.data?.height}, ${result.data?.layers} layers, ${result.data?.frames} frames) from ${path}`
              : `❌ Failed to open project: ${result.error}`,
          },
        ],
      };
    }
  );

  server.tool(
    "set_tile_mode",
    "Configure Pixelorama's native live repeating viewport tile mode (renders 3×3 repeating tiles in real-time for seamless texture/terrain drafting).",
    {
      mode: z
        .enum(["off", "x", "y", "both"])
        .default("both")
        .describe("Tile wrapping mode: 'off', 'x' (horizontal only), 'y' (vertical only), or 'both'"),
    },
    async ({ mode }) => {
      const result = await sendCommand("set_tile_mode", { mode });
      return {
        content: [
          {
            type: "text" as const,
            text: result.success
              ? `✅ Viewport Tile Mode set to: "${mode}"`
              : `❌ ${result.error}`,
          },
        ],
      };
    }
  );

  server.tool(
    "set_symmetry_guide",
    "Enable and position Pixelorama's native horizontal, vertical, and (on Pixelorama 1.2.5+) diagonal symmetry guide axes for mirrored drawing.",
    {
      horizontal: coerceBool().default(false).describe("Enable horizontal symmetry plane"),
      vertical: coerceBool().default(false).describe("Enable vertical symmetry plane"),
      xy: coerceBool().optional().describe("Enable diagonal X=Y symmetry plane (Pixelorama 1.2.5+)"),
      x_minus_y: coerceBool().optional().describe("Enable diagonal X=-Y symmetry plane (Pixelorama 1.2.5+)"),
      x_pos: coerceInt(0).optional().describe("X coordinate for vertical symmetry line (defaults to center)"),
      y_pos: coerceInt(0).optional().describe("Y coordinate for horizontal symmetry line (defaults to center)"),
    },
    async ({ horizontal, vertical, xy, x_minus_y, x_pos, y_pos }) => {
      const params: Record<string, unknown> = { horizontal, vertical };
      if (xy !== undefined) params.xy = xy;
      if (x_minus_y !== undefined) params.x_minus_y = x_minus_y;
      if (x_pos !== undefined) params.x_pos = x_pos;
      if (y_pos !== undefined) params.y_pos = y_pos;
      const result = await sendCommand("set_symmetry_guide", params);
      return {
        content: [
          {
            type: "text" as const,
            text: result.success
              ? `✅ Symmetry Guides updated: Horizontal=${horizontal}, Vertical=${vertical}${result.data?.diagonal_supported ? `, XY=${result.data?.xy}, X-Y=${result.data?.x_minus_y}` : ""} (Center: x=${result.data?.x_symmetry}, y=${result.data?.y_symmetry})`
              : `❌ ${result.error}`,
          },
        ],
      };
    }
  );

  server.tool(
    "set_onion_skinning",
    "Configure animation onion skinning in the live editor to display ghosted past/future animation frames.",
    {
      enabled: coerceBool().default(true).describe("Toggle onion skinning overlay"),
      past_frames: coerceInt(1, 10).default(1).describe("Number of past frames to show in ghost overlay"),
      future_frames: coerceInt(0, 10).default(1).describe("Number of future frames to show in ghost overlay"),
      blue_red_tint: coerceBool().default(true).describe("Use classic Blue (past) and Red (future) color tinting"),
    },
    async ({ enabled, past_frames, future_frames, blue_red_tint }) => {
      const result = await sendCommand("set_onion_skinning", {
        enabled,
        past_frames,
        future_frames,
        blue_red_tint,
      });
      return {
        content: [
          {
            type: "text" as const,
            text: result.success
              ? `✅ Onion Skinning ${enabled ? "Enabled" : "Disabled"}: Past=${past_frames} frames, Future=${future_frames} frames`
              : `❌ ${result.error}`,
          },
        ],
      };
    }
  );

  server.tool(
    "crop_to_selection",
    "Crop the canvas to the current selection rectangle using Pixelorama's native undoable crop_to_selection.",
    {},
    async () => {
      const result = await sendCommand("crop_to_selection", {});
      if (result.success && result.data) {
        const orig = result.data.original_size as number[];
        const nsize = result.data.new_size as number[];
        return {
          content: [
            {
              type: "text" as const,
              text: `✅ Cropped canvas to selection: ${orig[0]}×${orig[1]} → ${nsize[0]}×${nsize[1]} px`,
            },
          ],
        };
      }
      return { content: [{ type: "text" as const, text: `❌ ${result.error}` }] };
    }
  );

  server.tool(
    "flip_canvas",
    "Flip pixel content across the whole canvas (or selected layers/frames). Unlike mirror_layer, this is the project-level flip agents use to mirror a sprite or tileset.",
    {
      axis: z.enum(["horizontal", "vertical", "both"]).default("horizontal").describe("Flip axis: horizontal (left-right), vertical (top-bottom), or both"),
      all_layers: coerceBool().default(true).describe("If true, flip every pixel layer"),
      layer: layerHandleSchema,
      frame: coerceInt(0).optional().describe("Single frame to flip when all_frames is false"),
      ...frameRangeFields,
    },
    async ({ axis, all_layers, layer, frame, frames, from_frame, to_frame, tag, all_frames }) => {
      const flipAllFrames = all_frames ?? (frame === undefined && frames === undefined && from_frame === undefined && to_frame === undefined && tag === undefined);
      const params: Record<string, unknown> = { axis, all_frames: flipAllFrames, all_layers };
      if (layer !== undefined) params.layer = layer;
      if (frame !== undefined) params.frame = frame;
      if (frames !== undefined) params.frames = frames;
      if (from_frame !== undefined) params.from_frame = from_frame;
      if (to_frame !== undefined) params.to_frame = to_frame;
      if (tag !== undefined) params.tag = tag;
      const result = await sendCommand("flip_canvas", params);
      return {
        content: [
          {
            type: "text" as const,
            text: result.success
              ? `✅ Flipped ${result.data?.cels_flipped ?? 0} cels on axis '${axis}'`
              : `❌ ${result.error}`,
          },
        ],
      };
    }
  );

  server.tool(
    "rotate_canvas",
    "Rotate the entire project by 90, 180, or 270 degrees. 90/270 swaps canvas width and height. All pixel cels on every frame and layer are rotated.",
    {
      degrees: coerceInt().default(90).describe("Rotation in degrees; must be a multiple of 90 (negative values reverse direction)"),
      clockwise: coerceBool().default(true).describe("Rotate clockwise when true, counter-clockwise when false"),
    },
    async ({ degrees, clockwise }) => {
      const result = await sendCommand("rotate_canvas", { degrees, clockwise });
      if (result.success && result.data) {
        const orig = result.data.original_size as number[] | undefined;
        const nsize = result.data.new_size as number[] | undefined;
        return {
          content: [
            {
              type: "text" as const,
              text: `✅ Rotated canvas ${result.data.degrees_clockwise ?? degrees}° clockwise` +
                (orig && nsize ? ` (${orig[0]}×${orig[1]} → ${nsize[0]}×${nsize[1]})` : ""),
            },
          ],
        };
      }
      return { content: [{ type: "text" as const, text: `❌ ${result.error}` }] };
    }
  );

  server.tool(
    "set_grid",
    "Show or hide Pixelorama's canvas grid and optional pixel grid. Optionally set tile/grid cell size.",
    {
      enabled: coerceBool().default(true).describe("Show the rectangular grid overlay"),
      pixel_grid: coerceBool().default(false).describe("Show the 1px pixel grid overlay"),
      width: coerceInt(1, 4096).optional().describe("Optional grid cell width in pixels"),
      height: coerceInt(1, 4096).optional().describe("Optional grid cell height in pixels"),
    },
    async ({ enabled, pixel_grid, width, height }) => {
      const params: Record<string, unknown> = { enabled, pixel_grid };
      if (width !== undefined) params.width = width;
      if (height !== undefined) params.height = height;
      const result = await sendCommand("set_grid", params);
      return {
        content: [
          {
            type: "text" as const,
            text: result.success
              ? `✅ Grid ${enabled ? "enabled" : "disabled"} (pixel_grid=${pixel_grid})`
              : `❌ ${result.error}`,
          },
        ],
      };
    }
  );

  server.tool(
    "add_guide",
    "Add a horizontal or vertical ruler guide at a pixel position. Guides persist with the .pxo project.",
    {
      type: z.enum(["horizontal", "vertical"]).default("horizontal").describe("Guide orientation"),
      position: coerceFloat().describe("Pixel position: Y for horizontal guides, X for vertical guides"),
    },
    async ({ type, position }) => {
      const result = await sendCommand("add_guide", { type, position });
      return {
        content: [
          {
            type: "text" as const,
            text: result.success
              ? `✅ Added ${type} guide at ${position}px`
              : `❌ ${result.error}`,
          },
        ],
      };
    }
  );

  server.tool(
    "get_guides",
    "List non-symmetry ruler guides on the current project.",
    {},
    async () => {
      const result = await sendCommand("get_guides", {});
      if (result.success && result.data) {
        const guides = (result.data.guides as Array<{ type: string; position: number }>) || [];
        const list = guides.map((g, i) => `  [${i}] ${g.type} @ ${g.position}px`).join("\n") || "  (none)";
        return { content: [{ type: "text" as const, text: `Guides (${result.data.count}):\n${list}` }] };
      }
      return { content: [{ type: "text" as const, text: `❌ ${result.error}` }] };
    }
  );

  server.tool(
    "clear_guides",
    "Remove ruler guides from the current project. Symmetry guides are preserved. Optionally clear only horizontal or vertical guides.",
    {
      type: z.enum(["horizontal", "vertical"]).optional().describe("If set, only remove guides of this orientation"),
    },
    async ({ type }) => {
      const params: Record<string, unknown> = {};
      if (type !== undefined) params.type = type;
      const result = await sendCommand("clear_guides", params);
      return {
        content: [
          {
            type: "text" as const,
            text: result.success
              ? `✅ Removed ${result.data?.removed ?? 0} guide(s); ${result.data?.remaining ?? 0} remaining`
              : `❌ ${result.error}`,
          },
        ],
      };
    }
  );

  server.tool(
    "set_color_mode",
    "Switch the project between RGBA and indexed color mode. Indexed mode snaps drawing to the active palette.",
    {
      mode: z.enum(["rgba", "indexed"]).describe("Project color mode"),
    },
    async ({ mode }) => {
      const result = await sendCommand("set_color_mode", { mode });
      return {
        content: [
          {
            type: "text" as const,
            text: result.success
              ? `✅ Color mode set to ${result.data?.mode ?? mode}`
              : `❌ ${result.error}`,
          },
        ],
      };
    }
  );

  server.tool(
    "set_reference_image",
    "Load a raster image as a Pixelorama reference image, then optionally set opacity and position.",
    {
      path: z.string().describe("Absolute path to a PNG/WebP/JPG/BMP reference image"),
      opacity: coerceFloat(0, 1).optional().describe("Reference image opacity"),
      x: coerceFloat().optional().describe("Reference image X position"),
      y: coerceFloat().optional().describe("Reference image Y position"),
    },
    async ({ path: filePath, opacity, x, y }) => {
      let safePath: string;
      try {
        safePath = resolveSafeInputFile(filePath, RASTER_INPUT_EXTENSIONS, undefined, "path");
      } catch (err) {
        return { content: [{ type: "text" as const, text: `❌ ${err instanceof Error ? err.message : String(err)}` }] };
      }
      const params: Record<string, unknown> = { path: safePath };
      if (opacity !== undefined) params.opacity = opacity;
      if (x !== undefined) params.x = x;
      if (y !== undefined) params.y = y;
      const result = await sendCommand("set_reference_image", params);
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `✅ Reference image loaded (${result.data?.size}) opacity=${result.data?.opacity}`
            : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "list_reference_images",
    "List Pixelorama reference images with index, opacity, visibility, position, and size.",
    {},
    async () => {
      const result = await sendCommand("list_reference_images", {});
      if (result.success && result.data) {
        const refs = Array.isArray(result.data.reference_images) ? result.data.reference_images : [];
        const lines = refs.map((r: { index?: number; opacity?: number; visible?: boolean; position?: unknown }) =>
          `- [${r.index}] opacity=${r.opacity} visible=${r.visible} pos=${JSON.stringify(r.position)}`
        );
        return { content: [{ type: "text" as const, text: `Reference images (${refs.length}):\n${lines.join("\n") || "(none)"}` }] };
      }
      return { content: [{ type: "text" as const, text: `❌ ${result.error}` }] };
    }
  );

  server.tool(
    "update_reference_image",
    "Update opacity, position, or visibility of an existing reference image by index.",
    {
      index: coerceInt(0).describe("Reference image index from list_reference_images"),
      opacity: coerceFloat(0, 1).optional(),
      x: coerceFloat().optional(),
      y: coerceFloat().optional(),
      visible: coerceBool().optional(),
    },
    async ({ index, opacity, x, y, visible }) => {
      const params: Record<string, unknown> = { index };
      if (opacity !== undefined) params.opacity = opacity;
      if (x !== undefined) params.x = x;
      if (y !== undefined) params.y = y;
      if (visible !== undefined) params.visible = visible;
      const result = await sendCommand("update_reference_image", params);
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `✅ Updated reference image ${index}`
            : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "remove_reference_image",
    "Remove a reference image by index.",
    {
      index: coerceInt(0).describe("Reference image index from list_reference_images"),
    },
    async ({ index }) => {
      const result = await sendCommand("remove_reference_image", { index });
      return {
        content: [{
          type: "text" as const,
          text: result.success ? `✅ Removed reference image ${index}` : `❌ ${result.error}`,
        }],
      };
    }
  );
}
