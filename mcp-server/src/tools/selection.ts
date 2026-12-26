/**
 * Selection Tools
 *
 * Tools for selecting regions of the canvas.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { sendCommand } from "../bridge/pixelorama_client.js";
import { coerceInt, coerceFloat, coerceBool, layerHandleSchema, safePointsArray } from "../utils/schema_helpers.js";

export function registerSelectionTools(server: McpServer): void {
  server.tool(
    "select_rect",
    "Select a rectangular region of the canvas. Use operation to combine with existing selection.",
    {
      x: coerceInt().describe("Top-left X coordinate of the selection"),
      y: coerceInt().describe("Top-left Y coordinate of the selection"),
      width: coerceInt(1).describe("Selection width"),
      height: coerceInt(1).describe("Selection height"),
      operation: coerceInt(0, 2)
        .default(0)
        .describe("0 = add to selection, 1 = subtract, 2 = intersect"),
    },
    async ({ x, y, width, height, operation }) => {
      const result = await sendCommand("select_rect", {
        x,
        y,
        width,
        height,
        operation,
      });
      return {
        content: [
          {
            type: "text" as const,
            text: result.success
              ? `✅ Selected rect at (${x},${y}) size ${width}×${height}`
              : `❌ ${result.error}`,
          },
        ],
      };
    }
  );

  server.tool(
    "select_all",
    "Select the entire canvas area.",
    {},
    async () => {
      const result = await sendCommand("select_all", {});
      return {
        content: [
          {
            type: "text" as const,
            text: result.success
              ? "✅ Selected all"
              : `❌ ${result.error}`,
          },
        ],
      };
    }
  );

  server.tool(
    "deselect",
    "Clear the current selection.",
    {},
    async () => {
      const result = await sendCommand("deselect", {});
      return {
        content: [
          {
            type: "text" as const,
            text: result.success
              ? "✅ Selection cleared"
              : `❌ ${result.error}`,
          },
        ],
      };
    }
  );

  server.tool(
    "select_by_color",
    "Select pixels by color (Magic Wand selection). Can select all matching pixels on the canvas or contiguous flood-filled matching pixels.",
    {
      color: z.string().describe("Hex color to match (e.g. '#e74c3c')"),
      tolerance: coerceFloat(0, 1).default(0.05).describe("Color match tolerance (0.0 = exact match, 0.2 = loose match)"),
      contiguous: coerceBool().default(false).describe("If true, only selects contiguous connected pixels from start_x, start_y"),
      start_x: coerceInt(0).default(0).describe("Starting X position for contiguous flood fill"),
      start_y: coerceInt(0).default(0).describe("Starting Y position for contiguous flood fill"),
    },
    async ({ color, tolerance, contiguous, start_x, start_y }) => {
      const result = await sendCommand("select_by_color", {
        color,
        tolerance,
        contiguous,
        start_x,
        start_y,
      });
      return {
        content: [
          {
            type: "text" as const,
            text: result.success
              ? `✅ Selected ${result.data?.selected_pixels} pixels matching ${color} (Contiguous: ${contiguous})`
              : `❌ ${result.error}`,
          },
        ],
      };
    }
  );

  server.tool(
    "invert_selection",
    "Invert the current selection mask (unselected pixels become selected, and vice versa).",
    {},
    async () => {
      const result = await sendCommand("invert_selection", {});
      return {
        content: [
          {
            type: "text" as const,
            text: result.success
              ? `✅ Selection inverted (Has selection: ${result.data?.has_selection})`
              : `❌ ${result.error}`,
          },
        ],
      };
    }
  );

  server.tool(
    "transform_selection",
    "Translate (dx, dy) only the currently selected pixels on the active cel without affecting unselected pixels.",
    {
      dx: coerceInt().default(0).describe("Horizontal offset in pixels to shift selected region"),
      dy: coerceInt().default(0).describe("Vertical offset in pixels to shift selected region"),
    },
    async ({ dx, dy }) => {
      const result = await sendCommand("transform_selection", { dx, dy });
      return {
        content: [
          {
            type: "text" as const,
            text: result.success
              ? `✅ Shifted ${result.data?.transformed_pixels} selected pixels by dx=${dx}, dy=${dy}`
              : `❌ ${result.error}`,
          },
        ],
      };
    }
  );

  server.tool(
    "get_selection",
    "Inspect the current selection mask: whether a selection exists, its bounding box, selected pixel count, and whether the internal clipboard has copied pixels.",
    {},
    async () => {
      const result = await sendCommand("get_selection", {});
      if (result.success && result.data) {
        const d = result.data;
        return {
          content: [
            {
              type: "text" as const,
              text: d.has_selection
                ? `Selection: ${d.pixel_count} px, bounds (${d.x},${d.y}) ${d.width}×${d.height}. Clipboard ready: ${Boolean(d.clipboard_ready)}`
                : `No active selection. Clipboard ready: ${Boolean(d.clipboard_ready)}`,
            },
          ],
        };
      }
      return { content: [{ type: "text" as const, text: `❌ ${result.error}` }] };
    }
  );

  server.tool(
    "fill_selection",
    "Fill every selected pixel on a cel with a color. Use after select_rect / select_by_color. Records a single undo action.",
    {
      color: z.string().describe("Fill color as hex, e.g. '#e74c3c'"),
      alpha: coerceFloat(0, 255).optional().describe("Optional alpha (0-1 or 0-255)"),
      blend: coerceBool().default(false).describe("If true, alpha-blend the fill over existing pixels"),
      layer: layerHandleSchema,
      frame: coerceInt(0).optional().describe("Optional target frame index (defaults to active frame)"),
    },
    async ({ color, alpha, blend, layer, frame }) => {
      const params: Record<string, unknown> = { color, blend };
      if (alpha !== undefined) params.alpha = alpha;
      if (layer !== undefined) params.layer = layer;
      if (frame !== undefined) params.frame = frame;
      const result = await sendCommand("fill_selection", params);
      return {
        content: [
          {
            type: "text" as const,
            text: result.success
              ? `✅ Filled ${result.data?.filled_pixels ?? 0} selected pixels with ${color}`
              : `❌ ${result.error}`,
          },
        ],
      };
    }
  );

  server.tool(
    "erase_selection",
    "Erase (make transparent) every selected pixel on a cel. Records a single undo action.",
    {
      layer: layerHandleSchema,
      frame: coerceInt(0).optional().describe("Optional target frame index (defaults to active frame)"),
    },
    async ({ layer, frame }) => {
      const params: Record<string, unknown> = {};
      if (layer !== undefined) params.layer = layer;
      if (frame !== undefined) params.frame = frame;
      const result = await sendCommand("erase_selection", params);
      return {
        content: [
          {
            type: "text" as const,
            text: result.success
              ? `✅ Erased ${result.data?.erased_pixels ?? 0} selected pixels`
              : `❌ ${result.error}`,
          },
        ],
      };
    }
  );

  server.tool(
    "copy_selection",
    "Copy selected pixels (or the whole cel if nothing is selected) into the bridge clipboard for paste_selection.",
    {
      layer: layerHandleSchema,
      frame: coerceInt(0).optional().describe("Optional source frame index (defaults to active frame)"),
    },
    async ({ layer, frame }) => {
      const params: Record<string, unknown> = {};
      if (layer !== undefined) params.layer = layer;
      if (frame !== undefined) params.frame = frame;
      const result = await sendCommand("copy_selection", params);
      return {
        content: [
          {
            type: "text" as const,
            text: result.success
              ? `✅ Copied ${result.data?.copied_pixels ?? 0} pixels from (${result.data?.x},${result.data?.y}) ${result.data?.width}×${result.data?.height}`
              : `❌ ${result.error}`,
          },
        ],
      };
    }
  );

  server.tool(
    "paste_selection",
    "Paste the clipboard from copy_selection onto a cel. By default pastes at the original copy origin; pass x/y to place the copied region's top-left, or dx/dy to offset.",
    {
      x: coerceInt().optional().describe("Destination X for the copied region's original top-left"),
      y: coerceInt().optional().describe("Destination Y for the copied region's original top-left"),
      dx: coerceInt().optional().describe("Horizontal offset from the original copy origin (overrides x)"),
      dy: coerceInt().optional().describe("Vertical offset from the original copy origin (overrides y)"),
      blend: coerceBool().default(true).describe("If true, alpha-blend pasted pixels over the destination"),
      layer: layerHandleSchema,
      frame: coerceInt(0).optional().describe("Optional destination frame index (defaults to active frame)"),
    },
    async ({ x, y, dx, dy, blend, layer, frame }) => {
      const params: Record<string, unknown> = { blend };
      if (x !== undefined) params.x = x;
      if (y !== undefined) params.y = y;
      if (dx !== undefined) params.dx = dx;
      if (dy !== undefined) params.dy = dy;
      if (layer !== undefined) params.layer = layer;
      if (frame !== undefined) params.frame = frame;
      const result = await sendCommand("paste_selection", params);
      return {
        content: [
          {
            type: "text" as const,
            text: result.success
              ? `✅ Pasted ${result.data?.pasted_pixels ?? 0} pixels (dx=${result.data?.dx}, dy=${result.data?.dy})`
              : `❌ ${result.error}`,
          },
        ],
      };
    }
  );

  const selectionMode = z.enum(["replace", "add", "subtract"]).default("replace")
    .describe("replace clears first; add unions; subtract removes pixels");

  server.tool(
    "select_polygon",
    "Select a polygonal region from vertices. Use mode to replace, add, or subtract from the current selection. Existing select_rect numeric operation values are unchanged.",
    {
      points: safePointsArray(3).describe("Polygon vertices as [{x, y}, ...]"),
      mode: selectionMode,
    },
    async ({ points, mode }) => {
      const result = await sendCommand("select_polygon", { points, mode });
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `✅ Polygon selection (${mode}): ${result.data?.pixel_count ?? 0} px, bounds (${result.data?.x},${result.data?.y}) ${result.data?.width}×${result.data?.height}`
            : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "select_lasso",
    "Freehand lasso selection. Points are closed and filled the same way as polygon select.",
    {
      points: safePointsArray(3).describe("Lasso points as [{x, y}, ...]"),
      mode: selectionMode,
    },
    async ({ points, mode }) => {
      const result = await sendCommand("select_lasso", { points, mode });
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `✅ Lasso selection (${mode}): ${result.data?.pixel_count ?? 0} px`
            : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "select_ellipse",
    "Select an elliptical region inside x,y,width,height.",
    {
      x: coerceInt().describe("Bounding box left"),
      y: coerceInt().describe("Bounding box top"),
      width: coerceInt(1).describe("Bounding box width"),
      height: coerceInt(1).describe("Bounding box height"),
      mode: selectionMode,
    },
    async ({ x, y, width, height, mode }) => {
      const result = await sendCommand("select_ellipse", { x, y, width, height, mode });
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `✅ Ellipse selection (${mode}): ${result.data?.pixel_count ?? 0} px`
            : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "get_selection_bounds",
    "Alias of get_selection: returns whether a selection exists plus x/y/width/height/pixel_count.",
    {},
    async () => {
      const result = await sendCommand("get_selection_bounds", {});
      if (result.success && result.data) {
        const d = result.data;
        return {
          content: [{
            type: "text" as const,
            text: d.has_selection
              ? `Selection bounds: (${d.x},${d.y}) ${d.width}×${d.height}, ${d.pixel_count} px`
              : "No active selection.",
          }],
        };
      }
      return { content: [{ type: "text" as const, text: `❌ ${result.error}` }] };
    }
  );

  server.tool(
    "expand_selection",
    "Grow the current selection by width pixels. brush 0=diamond, 1=circle (default), 2=square.",
    {
      width: coerceInt(1).default(1).describe("Expand radius in pixels"),
      brush: coerceInt(0, 2).default(1).describe("Brush shape: 0 diamond, 1 circle, 2 square"),
    },
    async ({ width, brush }) => {
      const result = await sendCommand("expand_selection", { width, brush });
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `✅ Expanded selection to ${result.data?.pixel_count ?? 0} px`
            : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "contract_selection",
    "Shrink the current selection by width pixels. brush 0=diamond, 1=circle (default), 2=square.",
    {
      width: coerceInt(1).default(1).describe("Contract radius in pixels"),
      brush: coerceInt(0, 2).default(1).describe("Brush shape: 0 diamond, 1 circle, 2 square"),
    },
    async ({ width, brush }) => {
      const result = await sendCommand("contract_selection", { width, brush });
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `✅ Contracted selection to ${result.data?.pixel_count ?? 0} px`
            : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "move_selection",
    "Translate the current selection mask by dx/dy pixels without moving cel content.",
    {
      dx: coerceInt().describe("Horizontal shift in pixels"),
      dy: coerceInt().describe("Vertical shift in pixels"),
    },
    async ({ dx, dy }) => {
      const result = await sendCommand("move_selection", { dx, dy });
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `✅ Moved selection to (${result.data?.x},${result.data?.y}) ${result.data?.width}×${result.data?.height}`
            : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "border_selection",
    "Replace the current selection with its border. brush 0=diamond, 1=circle (default), 2=square.",
    {
      width: coerceInt(1).default(1).describe("Border width in pixels"),
      brush: coerceInt(0, 2).default(1).describe("Brush shape: 0 diamond, 1 circle, 2 square"),
    },
    async ({ width, brush }) => {
      const result = await sendCommand("border_selection", { width, brush });
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `✅ Border selection is ${result.data?.pixel_count ?? 0} px`
            : `❌ ${result.error}`,
        }],
      };
    }
  );
}
