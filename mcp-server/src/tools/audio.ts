/**
 * Audio Layer Tools
 *
 * Create and inspect Pixelorama audio layers (.mp3 / .wav). Invisible layers do not play.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { sendCommand } from "../bridge/pixelorama_client.js";
import { coerceInt, coerceBool, layerHandleSchema } from "../utils/schema_helpers.js";
import { resolveSafeInputFile, AUDIO_INPUT_EXTENSIONS } from "../utils/path_guard.js";

export function registerAudioTools(server: McpServer): void {
  server.tool(
    "add_audio_layer",
    "Create an audio layer from an .mp3 or .wav file. start_frame is the timeline frame where playback begins. Hidden audio layers do not play.",
    {
      audio_path: z.string().describe("Absolute path to an .mp3 or .wav file"),
      name: z.string().optional().describe("Layer name (defaults to the file basename)"),
      start_frame: coerceInt().default(0).describe("Frame where audio playback starts; negative values start before frame 0"),
      above_layer: layerHandleSchema.describe("Insert above this layer"),
    },
    async ({ audio_path, name, start_frame, above_layer }) => {
      let safePath: string;
      try {
        safePath = resolveSafeInputFile(audio_path, AUDIO_INPUT_EXTENSIONS, undefined, "audio_path");
      } catch (err) {
        return { content: [{ type: "text" as const, text: `❌ ${err instanceof Error ? err.message : String(err)}` }] };
      }
      const params: Record<string, unknown> = { audio_path: safePath, start_frame };
      if (name !== undefined) params.name = name;
      if (above_layer !== undefined) params.above_layer = above_layer;
      const result = await sendCommand("add_audio_layer", params);
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `✅ Audio layer "${result.data?.name}" (layer_id: "${result.data?.layer_id}") starts at frame ${result.data?.start_frame}, duration ${result.data?.duration}s`
            : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "set_audio_start_frame",
    "Set the playback start frame of an audio layer. Undoable.",
    {
      start_frame: coerceInt().describe("Frame where audio playback starts"),
      layer: layerHandleSchema,
    },
    async ({ start_frame, layer }) => {
      const params: Record<string, unknown> = { start_frame };
      if (layer !== undefined) params.layer = layer;
      const result = await sendCommand("set_audio_start_frame", params);
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `✅ Audio start frame set to ${result.data?.start_frame}`
            : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "get_audio_info",
    "Inspect an audio layer: path/type, duration, start frame, and visibility. Invisible layers do not play.",
    { layer: layerHandleSchema },
    async ({ layer }) => {
      const params: Record<string, unknown> = {};
      if (layer !== undefined) params.layer = layer;
      const result = await sendCommand("get_audio_info", params);
      if (result.success && result.data) {
        const d = result.data;
        return {
          content: [{
            type: "text" as const,
            text: `Audio "${d.name}" (${d.audio_type || "none"}): duration ${d.duration}s, start frame ${d.start_frame}, visible=${d.visible}`,
          }],
        };
      }
      return { content: [{ type: "text" as const, text: `❌ ${result.error}` }] };
    }
  );

  server.tool(
    "replace_audio",
    "Replace the stream on an existing audio layer with another .mp3 or .wav file. Undoable.",
    {
      audio_path: z.string().describe("Absolute path to an .mp3 or .wav file"),
      layer: layerHandleSchema,
    },
    async ({ audio_path, layer }) => {
      let safePath: string;
      try {
        safePath = resolveSafeInputFile(audio_path, AUDIO_INPUT_EXTENSIONS, undefined, "audio_path");
      } catch (err) {
        return { content: [{ type: "text" as const, text: `❌ ${err instanceof Error ? err.message : String(err)}` }] };
      }
      const params: Record<string, unknown> = { audio_path: safePath };
      if (layer !== undefined) params.layer = layer;
      const result = await sendCommand("replace_audio", params);
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `✅ Replaced audio with ${result.data?.audio_path}`
            : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "set_audio_visible",
    "Show or hide an audio layer. Hidden audio layers do not play.",
    {
      visible: coerceBool().describe("Whether the audio layer is visible/unmuted"),
      layer: layerHandleSchema,
    },
    async ({ visible, layer }) => {
      const params: Record<string, unknown> = { visible };
      if (layer !== undefined) params.layer = layer;
      const result = await sendCommand("set_audio_visible", params);
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `✅ Audio layer visible=${result.data?.visible}`
            : `❌ ${result.error}`,
        }],
      };
    }
  );
}
