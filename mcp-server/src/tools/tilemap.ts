/**
 * Tilemap & Tileset Creation Tools
 *
 * Tools for structuring, drawing, and exporting 2D tilemaps and tilesets (16x16, 32x32, etc.)
 * for platforms, top-down RPGs, and dungeons.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import * as fs from "fs";
import * as path from "path";
import { sendCommand } from "../bridge/pixelorama_client.js";
import { coerceInt, coerceBool, layerHandleSchema, safeJsonArray } from "../utils/schema_helpers.js";
import { resolveSafeOutputFile } from "../utils/path_guard.js";

const tileSizeSchema = z
  .union([
    coerceInt(1, 256),
    z.tuple([coerceInt(1, 256), coerceInt(1, 256)]),
    z.object({
      x: coerceInt(1, 256),
      y: coerceInt(1, 256),
    }),
    z.object({
      width: coerceInt(1, 256),
      height: coerceInt(1, 256),
    }),
  ])
  .describe("Tile size in pixels. Pass a square size (16), [width, height], or {x, y}.");

const autotileBitsSchema = z
  .union([
    coerceInt(0, 65535),
    safeJsonArray(z.union([coerceInt(0, 1), coerceBool()])),
  ])
  .describe(
    "Autotiling connection flags. Use an 8-flag array [E, SE, S, SW, W, NW, N, NE], a 16-flag array in Godot CellNeighbor order, or a 16-bit neighbor bitmask."
  );

export function registerTilemapTools(server: McpServer): void {
  server.tool(
    "create_tileset_canvas",
    "Create a new canvas partitioned into a grid for drawing tilesets (e.g. 4x4 grid of 16x16 tiles = 64x64 canvas).",
    {
      tile_size: coerceInt(8, 128)
        .default(16)
        .describe("Size of individual tiles in pixels (e.g. 16 or 32)"),
      columns: coerceInt(1, 64)
        .default(4)
        .describe("Number of tile columns in the tileset grid"),
      rows: coerceInt(1, 64)
        .default(4)
        .describe("Number of tile rows in the tileset grid"),
      name: z
        .string()
        .default("Tileset")
        .describe("Name for the tileset project"),
    },
    async ({ tile_size, columns, rows, name }) => {
      const width = tile_size * columns;
      const height = tile_size * rows;

      const result = await sendCommand("create_canvas", {
        width,
        height,
        name,
        fill_color: "",
      });

      if (!result.success) {
        return { content: [{ type: "text" as const, text: `❌ Failed to create tileset canvas: ${result.error}` }] };
      }

      await sendCommand("fit_viewport", {});

      const tileList: string[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < columns; c++) {
          const index = r * columns + c;
          const x = c * tile_size;
          const y = r * tile_size;
          tileList.push(`  - Tile [${index}] (col:${c}, row:${r}) -> Rect: (${x}, ${y}) to (${x + tile_size - 1}, ${y + tile_size - 1})`);
        }
      }

      const text = `✅ Tileset canvas created: "${name}" (${width}×${height} pixels)\n` +
        `- Tile size: ${tile_size}×${tile_size} px\n` +
        `- Grid: ${columns} columns × ${rows} rows (${columns * rows} total tiles)\n` +
        `Tile Map Locations:\n${tileList.slice(0, 16).join("\n")}${tileList.length > 16 ? "\n  ... and more" : ""}\n\n` +
        `Ready to draw! Use \`draw_pixels\` or shapes to fill each tile region.`;

      return { content: [{ type: "text" as const, text }] };
    }
  );

  server.tool(
    "export_tileset",
    "Export the active canvas as a tileset PNG image with optional anti-bleed edge extrusion, empty-tile skipping, collision layer scanning, and JSON metadata.",
    {
      export_path: z.string().describe("Absolute file path for the tileset PNG (e.g. '/path/to/dungeon_tiles.png')"),
      tile_size: coerceInt(8, 128).default(16).describe("Tile width/height in pixels"),
      tile_height: coerceInt(8, 128).optional().describe("Optional distinct tile height (defaults to tile_size)"),
      extrude_margin: coerceInt(0, 2).default(0).describe("Anti-bleed edge extrusion margin per tile (0..2 px)"),
      skip_empty: coerceBool().default(true).describe("Skip fully transparent grid cells in JSON metadata (default: true)"),
      collision_layer: layerHandleSchema.optional().describe("Optional collision mask layer to scan per-tile collision rects"),
      generate_metadata: coerceBool().default(true).describe("If true, generates a .json metadata file alongside the PNG"),
    },
    async ({ export_path, tile_size, tile_height, extrude_margin, skip_empty, collision_layer, generate_metadata }) => {
      let safeExportPath: string;
      try {
        safeExportPath = resolveSafeOutputFile(export_path, [".png"], "export_path");
      } catch (err) {
        return { content: [{ type: "text" as const, text: `❌ ${err instanceof Error ? err.message : String(err)}` }] };
      }

      const infoRes = await sendCommand("get_canvas_info", {});
      if (!infoRes.success || !infoRes.data) {
        return { content: [{ type: "text" as const, text: `❌ No active canvas: ${infoRes.error}` }] };
      }

      const targetDir = path.dirname(safeExportPath);
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }

      const tileH = tile_height ?? tile_size;
      const sheetParams: Record<string, unknown> = {
        png_path: safeExportPath,
        tile_width: tile_size,
        tile_height: tileH,
        extrude_margin,
        skip_empty,
      };
      if (collision_layer !== undefined) sheetParams.collision_layer = collision_layer;

      const exportRes = await sendCommand("export_tileset_sheet", sheetParams);
      if (!exportRes.success || !exportRes.data) {
        return { content: [{ type: "text" as const, text: `❌ Failed to export tileset image: ${exportRes.error}` }] };
      }

      const ed = exportRes.data;
      const tilesList = (ed.tiles as Array<{
        col: number;
        row: number;
        x: number;
        y: number;
        collision_rect: { x: number; y: number; w: number; h: number } | null;
      }>) ?? [];

      let metadataFile = "";
      if (generate_metadata) {
        const metadata = {
          tileset_name: infoRes.data.name,
          image: path.basename(safeExportPath),
          image_width: ed.width,
          image_height: ed.height,
          tile_width: tile_size,
          tile_height: tileH,
          extrude_margin,
          margins: ed.margins,
          separation: ed.separation,
          columns: ed.columns,
          rows: ed.rows,
          total_tiles: tilesList.length,
          tiles: tilesList.map((t, idx) => ({
            id: idx,
            x: t.x,
            y: t.y,
            col: t.col,
            row: t.row,
            ...(t.collision_rect ? { collision_rect: t.collision_rect } : {}),
          })),
        };

        const parsed = path.parse(safeExportPath);
        let jsonPath: string;
        try {
          jsonPath = resolveSafeOutputFile(path.join(parsed.dir, `${parsed.name}.json`), [".json"], "metadata_path");
        } catch (err) {
          return { content: [{ type: "text" as const, text: `❌ ${err instanceof Error ? err.message : String(err)}` }] };
        }
        fs.writeFileSync(jsonPath, JSON.stringify(metadata, null, 2), "utf-8");
        metadataFile = jsonPath;
      }

      const text =
        `✅ Tileset exported successfully!\n` +
        `- Image: ${safeExportPath} (${ed.width}×${ed.height} px${extrude_margin > 0 ? `, extruded ${extrude_margin}px` : ""})\n` +
        `- Tiles: ${tilesList.length} tile(s) (${ed.columns}×${ed.rows} grid of ${tile_size}×${tileH} px)` +
        (metadataFile ? `\n- Metadata: ${metadataFile}` : "");

      return { content: [{ type: "text" as const, text }] };
    }
  );

  server.tool(
    "create_tilemap_layer",
    "Create a Pixelorama tilemap layer (LayerTileMap) for game-level layout. Returns a stable layer_id. The tileset starts with empty tile 0; draw unique tiles in draw_pixels mode, then switch to draw_tiles and place_tile. Requires Pixelorama 1.1+.",
    {
      name: z.string().default("Tilemap").describe("Layer name shown in the timeline"),
      tile_size: tileSizeSchema.default(16).describe("Size of each tile. Use 16 or 32 for rectangular maps; isometric tiles are often [width, height/2]."),
      shape: z
        .enum(["rectangular", "isometric", "hexagonal"])
        .default("rectangular")
        .describe("Tile geometry: rectangular (top-down/platformer), isometric (diamond), or hexagonal"),
      place_only: coerceBool()
        .default(false)
        .describe("If true, the layer can only place existing tiles and cannot edit tile pixels. This cannot be undone later."),
      tileset_name: z.string().optional().describe("Optional tileset name (defaults to the layer name)"),
      tile_offset_axis: z
        .enum(["horizontal", "vertical"])
        .optional()
        .describe("Hex/isometric offset axis. horizontal = pointy-top hexes, vertical = flat-top hexes."),
      above_layer: layerHandleSchema.describe("Insert above this layer (index, stable ID, or name; defaults to the top of the stack)"),
    },
    async ({ name, tile_size, shape, place_only, tileset_name, tile_offset_axis, above_layer }) => {
      const params: Record<string, unknown> = { name, tile_size, shape, place_only };
      if (tileset_name !== undefined) params.tileset_name = tileset_name;
      if (tile_offset_axis !== undefined) params.tile_offset_axis = tile_offset_axis;
      if (above_layer !== undefined) params.above_layer = above_layer;

      const result = await sendCommand("create_tilemap_layer", params);
      if (!result.success) {
        return { content: [{ type: "text" as const, text: `❌ Failed to create tilemap layer: ${result.error}` }] };
      }

      const data = result.data ?? {};
      const size = data.tile_size ?? {};
      const text =
        `✅ Tilemap layer created: "${data.layer_name ?? name}"\n` +
        `- layer_id: ${data.layer_id}\n` +
        `- Index: ${data.layer_index}\n` +
        `- Tile size: ${size.x ?? "?"}×${size.y ?? "?"} px\n` +
        `- Shape: ${data.shape}\n` +
        `- Place-only: ${data.place_only ? "yes" : "no"}\n` +
        `- Tiles in tileset: ${data.tile_count} (index 0 is the empty tile)\n` +
        `- Mode: ${data.mode}\n\n` +
        `Next: draw unique tiles with draw_pixels while mode is draw_pixels, then set_tilemap_mode("draw_tiles") and place_tile using tile coordinates.`;

      return { content: [{ type: "text" as const, text }] };
    }
  );

  server.tool(
    "set_tilemap_mode",
    "Switch Pixelorama tilemap editing between draw_pixels (edit tile artwork; Auto mode collects unique tiles) and draw_tiles (stamp tiles onto the map). Autotiling only works in draw_tiles mode.",
    {
      mode: z
        .enum(["draw_pixels", "draw_tiles"])
        .describe("draw_pixels edits tile artwork; draw_tiles places tiles from the tileset onto the map"),
      layer_id: layerHandleSchema.describe("Optional tilemap layer to validate, especially when leaving place-only layers in draw_tiles"),
    },
    async ({ mode, layer_id }) => {
      const params: Record<string, unknown> = { mode };
      if (layer_id !== undefined) params.layer_id = layer_id;
      const result = await sendCommand("set_tilemap_mode", params);
      const text = result.success
        ? `✅ Tilemap mode set to ${result.data?.mode ?? mode}` +
          (result.data?.autotiling_enabled ? " (autotiling on)" : "")
        : `❌ ${result.error}`;
      return { content: [{ type: "text" as const, text }] };
    }
  );

  server.tool(
    "place_tile",
    "Place a tileset tile onto a tilemap cell. x/y are tile coordinates, not pixels: cell (0,0) is the top-left tile. tile_index 0 is the empty tile. Use rotation 0/90/180/270 and flip_h/flip_v for orientation. If autotiling is enabled, neighboring cells may update automatically.",
    {
      layer_id: layerHandleSchema.describe("Target tilemap layer index, stable layer_id, or name"),
      x: coerceInt().describe("Tile column (0-based tile coordinate, not pixels)"),
      y: coerceInt().describe("Tile row (0-based tile coordinate, not pixels)"),
      tile_index: coerceInt(0).describe("Tileset index to place. 0 is empty; 1 is the first drawn tile."),
      rotation: coerceInt(0, 270)
        .optional()
        .default(0)
        .describe("Clockwise rotation in degrees: 0, 90, 180, or 270"),
      flip_h: coerceBool().optional().default(false).describe("Flip the tile horizontally after rotation"),
      flip_v: coerceBool().optional().default(false).describe("Flip the tile vertically after rotation"),
      frame: coerceInt(0).optional().describe("Target frame index (defaults to the active frame)"),
    },
    async ({ layer_id, x, y, tile_index, rotation, flip_h, flip_v, frame }) => {
      const params: Record<string, unknown> = { x, y, tile_index, rotation, flip_h, flip_v };
      if (layer_id !== undefined) params.layer_id = layer_id;
      if (frame !== undefined) params.frame = frame;

      const result = await sendCommand("place_tile", params);
      if (!result.success) {
        return { content: [{ type: "text" as const, text: `❌ Failed to place tile: ${result.error}` }] };
      }
      const data = result.data ?? {};
      const text =
        `✅ Placed tile ${data.tile_index} at cell (${data.x}, ${data.y})` +
        (data.autotiled ? " with autotiling" : "") +
        `\n- layer_id: ${data.layer_id}` +
        `\n- rotation: ${data.rotation ?? rotation}°, flip_h=${data.flip_h}, flip_v=${data.flip_v}`;
      return { content: [{ type: "text" as const, text }] };
    }
  );

  server.tool(
    "set_autotiling_bits",
    "Set Pixelorama autotiling peering bits on one tileset tile (Tiles Property Painter equivalent). A flag of 1 means that edge/corner connects to the same terrain. After bits are set, enable_autotiling and place_tile so Pixelorama picks matching transition tiles. Requires Pixelorama 1.2+.",
    {
      layer_id: layerHandleSchema.describe("Tilemap layer whose tileset should be edited"),
      tile_index: coerceInt(0).describe("Tileset index to annotate. Skip 0 unless you intentionally mark the empty tile."),
      bits: autotileBitsSchema,
    },
    async ({ layer_id, tile_index, bits }) => {
      const params: Record<string, unknown> = { tile_index, bits };
      if (layer_id !== undefined) params.layer_id = layer_id;
      const result = await sendCommand("set_autotiling_bits", params);
      if (!result.success) {
        return { content: [{ type: "text" as const, text: `❌ Failed to set autotiling bits: ${result.error}` }] };
      }
      const peering = Array.isArray(result.data?.peering_bits) ? result.data.peering_bits.join(",") : "";
      const text =
        `✅ Autotiling bits set on tile ${tile_index}\n` +
        `- terrain_center_bit: ${result.data?.terrain_center_bit}\n` +
        `- peering_bits: [${peering}]`;
      return { content: [{ type: "text" as const, text }] };
    }
  );

  server.tool(
    "enable_autotiling",
    "Turn Pixelorama tilemap autotiling on or off. When enabled, place_tile also updates neighboring cells from the peering bits set by set_autotiling_bits. Enabling autotiling also switches the editor to draw_tiles mode.",
    {
      layer_id: layerHandleSchema.describe("Tilemap layer to validate before changing autotiling"),
      enabled: coerceBool().describe("true to autotile while placing tiles, false to place the exact tile_index"),
    },
    async ({ layer_id, enabled }) => {
      const params: Record<string, unknown> = { enabled };
      if (layer_id !== undefined) params.layer_id = layer_id;
      const result = await sendCommand("enable_autotiling", params);
      const text = result.success
        ? `✅ Autotiling ${result.data?.enabled ? "enabled" : "disabled"} (mode: ${result.data?.mode})`
        : `❌ ${result.error}`;
      return { content: [{ type: "text" as const, text }] };
    }
  );

  server.tool(
    "get_tilemap_info",
    "Inspect a tilemap layer: tile size, shape, place-only flag, current draw_pixels/draw_tiles mode, autotiling state, tileset tile count, and occupied cell count. Use this before placing tiles so you know which tile_index values exist.",
    {
      layer_id: layerHandleSchema.describe("Tilemap layer index, stable layer_id, or name (defaults to the active tilemap layer)"),
      frame: coerceInt(0).optional().describe("Frame to inspect (defaults to the active frame)"),
    },
    async ({ layer_id, frame }) => {
      const params: Record<string, unknown> = {};
      if (layer_id !== undefined) params.layer_id = layer_id;
      if (frame !== undefined) params.frame = frame;
      const result = await sendCommand("get_tilemap_info", params);
      if (!result.success) {
        return { content: [{ type: "text" as const, text: `❌ ${result.error}` }] };
      }
      const data = result.data ?? {};
      const size = data.tile_size ?? {};
      const text =
        `✅ Tilemap "${data.layer_name}" (${data.layer_id})\n` +
        `- Tile size: ${size.x}×${size.y} px\n` +
        `- Shape: ${data.shape}\n` +
        `- Mode: ${data.mode}\n` +
        `- Autotiling: ${data.autotiling_enabled ? "on" : "off"}\n` +
        `- Place-only: ${data.place_only ? "yes" : "no"}\n` +
        `- Tileset tiles: ${data.tile_count}\n` +
        `- Occupied cells: ${data.occupied_cells}`;
      return { content: [{ type: "text" as const, text }] };
    }
  );
}
