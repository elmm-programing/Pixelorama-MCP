/**
 * Non-destructive Layer FX and keyframe timeline tools.
 *
 * These wrap Pixelorama's LayerEffect stack. Destructive apply_outline / apply_drop_shadow
 * tools remain available separately.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { sendCommand } from "../bridge/pixelorama_client.js";
import { coerceInt, coerceBool, layerHandleSchema } from "../utils/schema_helpers.js";
import { resolveSafeInputFile, SHADER_INPUT_EXTENSIONS } from "../utils/path_guard.js";

function layerParams(layer: unknown): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  if (layer !== undefined) params.layer = layer;
  return params;
}

export function registerEffectTools(server: McpServer): void {
  server.tool(
    "list_layer_effects",
    "List non-destructive layer effects: index, name, enabled flag, current params, and which params have keyframes.",
    { layer: layerHandleSchema },
    async ({ layer }) => {
      const result = await sendCommand("list_layer_effects", layerParams(layer));
      if (result.success && result.data) {
        const effects = Array.isArray(result.data.effects) ? result.data.effects : [];
        const lines = effects.map((e: { index?: number; name?: string; enabled?: boolean }) =>
          `- [${e.index}] ${e.name} enabled=${e.enabled}`
        );
        return { content: [{ type: "text" as const, text: `Layer effects (${effects.length}):\n${lines.join("\n") || "(none)"}` }] };
      }
      return { content: [{ type: "text" as const, text: `❌ ${result.error}` }] };
    }
  );

  server.tool(
    "add_layer_effect",
    "Add a non-destructive Pixelorama layer effect. Friendly types: outline, drop_shadow, gradient_map, color_curves, offset, adjust_hsv, and others from list_custom_effects. This does not bake pixels; use apply_outline for destructive outlines.",
    {
      effect_type: z.string().describe("Friendly effect name such as outline, drop_shadow, gradient_map, offset, adjust_hsv"),
      parameters: z.record(z.any()).optional().describe("Effect parameter dictionary"),
      shader_path: z.string().optional().describe("Optional explicit shader/include path"),
      index: coerceInt(-1).optional().describe("Insert index; -1 appends"),
      layer: layerHandleSchema,
    },
    async ({ effect_type, parameters, shader_path, index, layer }) => {
      const params: Record<string, unknown> = { effect_type, ...layerParams(layer) };
      if (parameters !== undefined) params.parameters = parameters;
      if (shader_path !== undefined) {
        try {
          params.shader_path = resolveSafeInputFile(shader_path, SHADER_INPUT_EXTENSIONS, undefined, "shader_path");
        } catch (err) {
          return { content: [{ type: "text" as const, text: `❌ ${err instanceof Error ? err.message : String(err)}` }] };
        }
      }
      if (index !== undefined) params.index = index;
      const result = await sendCommand("add_layer_effect", params);
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `✅ Added effect "${result.data?.name}" at index ${result.data?.index}`
            : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "remove_layer_effect",
    "Remove a non-destructive layer effect by index.",
    {
      index: coerceInt(0).describe("Effect index from list_layer_effects"),
      layer: layerHandleSchema,
    },
    async ({ index, layer }) => {
      const result = await sendCommand("remove_layer_effect", { index, ...layerParams(layer) });
      return {
        content: [{
          type: "text" as const,
          text: result.success ? `✅ Removed effect ${index}` : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "set_layer_effect_parameter",
    "Set one parameter on a layer effect, or enable/disable the effect.",
    {
      index: coerceInt(0).describe("Effect index"),
      parameter: z.string().optional().describe("Parameter name such as offset, color, or width"),
      value: z.any().optional().describe("New parameter value"),
      enabled: coerceBool().optional().describe("Enable or disable the effect"),
      layer: layerHandleSchema,
    },
    async ({ index, parameter, value, enabled, layer }) => {
      const params: Record<string, unknown> = { index, ...layerParams(layer) };
      if (parameter !== undefined) params.parameter = parameter;
      if (value !== undefined) params.value = value;
      if (enabled !== undefined) params.enabled = enabled;
      const result = await sendCommand("set_layer_effect_parameter", params);
      return {
        content: [{
          type: "text" as const,
          text: result.success ? `✅ Updated effect ${index}` : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "reorder_layer_effects",
    "Move a layer effect from one index to another.",
    {
      from_index: coerceInt(0),
      to_index: coerceInt(0),
      layer: layerHandleSchema,
    },
    async ({ from_index, to_index, layer }) => {
      const result = await sendCommand("reorder_layer_effects", { from_index, to_index, ...layerParams(layer) });
      return {
        content: [{
          type: "text" as const,
          text: result.success ? `✅ Moved effect ${from_index} → ${to_index}` : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "list_custom_effects",
    "List built-in Pixelorama effect shaders and user .gdshader / .gdshaderinc files that add_layer_effect can load.",
    {},
    async () => {
      const result = await sendCommand("list_custom_effects", {});
      if (result.success && result.data) {
        const friendly = Array.isArray(result.data.friendly_types) ? result.data.friendly_types.length : 0;
        const custom = Array.isArray(result.data.custom) ? result.data.custom.length : 0;
        return { content: [{ type: "text" as const, text: `Effects: ${friendly} friendly types, ${custom} user shaders` }] };
      }
      return { content: [{ type: "text" as const, text: `❌ ${result.error}` }] };
    }
  );

  server.tool(
    "add_keyframe",
    "Add or replace an opacity or layer-effect keyframe. property is \"opacity\" or \"effect:<index>:<param>\". If opacity keys exist, animate with this tool rather than set_layer_opacity.",
    {
      property: z.string().default("opacity").describe('Property path: "opacity" or "effect:<index>:<param>"'),
      frame: coerceInt(0).describe("Frame index"),
      value: z.any().describe("Keyframe value"),
      transition: z.enum(["linear", "constant", "cubic", "sine", "quad"]).default("linear"),
      easing: z.enum(["in", "out", "in_out", "out_in"]).default("in"),
      layer: layerHandleSchema,
    },
    async ({ property, frame, value, transition, easing, layer }) => {
      const result = await sendCommand("add_keyframe", { property, frame, value, transition, easing, ...layerParams(layer) });
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `✅ Keyframe ${property} @ frame ${frame} = ${JSON.stringify(result.data?.value)}`
            : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "remove_keyframe",
    "Remove an opacity or effect keyframe at a frame.",
    {
      property: z.string().default("opacity"),
      frame: coerceInt(0),
      layer: layerHandleSchema,
    },
    async ({ property, frame, layer }) => {
      const result = await sendCommand("remove_keyframe", { property, frame, ...layerParams(layer) });
      return {
        content: [{
          type: "text" as const,
          text: result.success ? `✅ Removed keyframe ${property} @ ${frame}` : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "list_keyframes",
    "List opacity and effect keyframe tracks on a layer. Pass property to inspect a single track.",
    {
      property: z.string().optional().describe('Optional property path such as "opacity" or "effect:0:offset"'),
      layer: layerHandleSchema,
    },
    async ({ property, layer }) => {
      const params: Record<string, unknown> = { ...layerParams(layer) };
      if (property !== undefined) params.property = property;
      const result = await sendCommand("list_keyframes", params);
      if (result.success && result.data) {
        const tracks = Array.isArray(result.data.tracks) ? result.data.tracks : [];
        const lines = tracks.map((t: { property?: string; keyframes?: unknown[] }) =>
          `- ${t.property}: ${Array.isArray(t.keyframes) ? t.keyframes.length : 0} keys`
        );
        return { content: [{ type: "text" as const, text: `Keyframe tracks:\n${lines.join("\n") || "(none)"}` }] };
      }
      return { content: [{ type: "text" as const, text: `❌ ${result.error}` }] };
    }
  );

  server.tool(
    "set_keyframe_interpolation",
    "Set transition and easing on an existing opacity or effect keyframe.",
    {
      property: z.string().default("opacity"),
      frame: coerceInt(0),
      transition: z.enum(["linear", "constant", "cubic", "sine", "quad"]).optional(),
      easing: z.enum(["in", "out", "in_out", "out_in"]).optional(),
      layer: layerHandleSchema,
    },
    async ({ property, frame, transition, easing, layer }) => {
      const params: Record<string, unknown> = { property, frame, ...layerParams(layer) };
      if (transition !== undefined) params.transition = transition;
      if (easing !== undefined) params.easing = easing;
      const result = await sendCommand("set_keyframe_interpolation", params);
      return {
        content: [{
          type: "text" as const,
          text: result.success ? `✅ Interpolation updated for ${property} @ ${frame}` : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "set_layer_effects_enabled",
    "Enable or disable the entire non-destructive effect stack on a layer. Undoable.",
    {
      enabled: coerceBool().describe("Whether layer effects are enabled"),
      layer: layerHandleSchema,
    },
    async ({ enabled, layer }) => {
      const result = await sendCommand("set_layer_effects_enabled", { enabled, ...layerParams(layer) });
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `✅ Layer effects ${result.data?.effects_enabled ? "enabled" : "disabled"}`
            : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "apply_layer_effect",
    "Bake one layer effect onto pixel cels, then remove that effect from the stack. Pixel layers only.",
    {
      index: coerceInt(0).describe("Effect index from list_layer_effects"),
      layer: layerHandleSchema,
    },
    async ({ index, layer }) => {
      const result = await sendCommand("apply_layer_effect", { index, ...layerParams(layer) });
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `✅ Applied effect ${index} across ${result.data?.frames_baked ?? 0} frames`
            : `❌ ${result.error}`,
        }],
      };
    }
  );
}
