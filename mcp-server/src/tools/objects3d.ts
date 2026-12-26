/**
 * 3D Layer Tools
 *
 * Pixelorama 1.2+ Layer3D object, import, transform, material, and animation control.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { sendCommand } from "../bridge/pixelorama_client.js";
import { coerceInt, coerceFloat, layerHandleSchema, safeJsonArray } from "../utils/schema_helpers.js";
import { resolveSafeInputFile, TEXTURE_INPUT_EXTENSIONS } from "../utils/path_guard.js";

const vec3Schema = z
  .union([
    z.tuple([coerceFloat(), coerceFloat(), coerceFloat()]),
    z.object({ x: coerceFloat(), y: coerceFloat(), z: coerceFloat() }),
    safeJsonArray(coerceFloat(), 3),
  ])
  .describe("3D vector as [x, y, z] or {x, y, z}");

function layerParams(layer: unknown): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  if (layer !== undefined) params.layer = layer;
  return params;
}

export function registerObjects3dTools(server: McpServer): void {
  server.tool(
    "add_3d_layer",
    "Create a Pixelorama 3D layer (same as add_layer with type 2). 3D objects live on this layer and are shared across frames. Requires Pixelorama 1.2+.",
    {
      name: z.string().default("3D Layer").describe("Layer name"),
      above_layer: layerHandleSchema.describe("Insert above this layer"),
    },
    async ({ name, above_layer }) => {
      const params: Record<string, unknown> = { name };
      if (above_layer !== undefined) params.above_layer = above_layer;
      const result = await sendCommand("add_3d_layer", params);
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `✅ 3D layer "${result.data?.name}" created (layer_id: "${result.data?.layer_id}")`
            : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "add_3d_object",
    "Add a primitive 3D object to an existing 3D layer. Example: add a 1×1×1 box at the origin for use as a prop. Returns a stable object_id.",
    {
      type: z.enum(["box", "sphere", "capsule", "cylinder", "prism", "torus", "plane", "text"]).default("box")
        .describe("Primitive type"),
      name: z.string().optional().describe("Optional object name"),
      position: vec3Schema.optional().describe("World position"),
      rotation: vec3Schema.optional().describe("Euler rotation in degrees"),
      scale: vec3Schema.optional().describe("Scale"),
      layer: layerHandleSchema,
    },
    async ({ type, name, position, rotation, scale, layer }) => {
      const params: Record<string, unknown> = { type, ...layerParams(layer) };
      if (name !== undefined) params.name = name;
      if (position !== undefined) params.position = position;
      if (rotation !== undefined) params.rotation = rotation;
      if (scale !== undefined) params.scale = scale;
      const result = await sendCommand("add_3d_object", params);
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `✅ Added ${type} "${result.data?.name}" (object_id: "${result.data?.object_id}")`
            : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "import_gltf",
    "Import a .gltf or .glb scene onto an existing 3D layer. Returns the root object_id and child object ids.",
    {
      path: z.string().describe("Absolute path to a .gltf or .glb file"),
      layer: layerHandleSchema,
    },
    async ({ path: filePath, layer }) => {
      let safePath: string;
      try {
        safePath = resolveSafeInputFile(filePath, [".gltf", ".glb"], undefined, "path");
      } catch (err) {
        return { content: [{ type: "text" as const, text: `❌ ${err instanceof Error ? err.message : String(err)}` }] };
      }
      const result = await sendCommand("import_gltf", { path: safePath, ...layerParams(layer) });
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `✅ Imported GLTF "${result.data?.name}" (object_id: "${result.data?.object_id}", ${Array.isArray(result.data?.objects) ? result.data.objects.length : 0} nodes)`
            : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "import_obj",
    "Import a Wavefront .obj mesh onto an existing 3D layer as a custom mesh object.",
    {
      path: z.string().describe("Absolute path to a .obj file"),
      name: z.string().optional().describe("Optional object name"),
      layer: layerHandleSchema,
    },
    async ({ path: filePath, name, layer }) => {
      let safePath: string;
      try {
        safePath = resolveSafeInputFile(filePath, [".obj"], undefined, "path");
      } catch (err) {
        return { content: [{ type: "text" as const, text: `❌ ${err instanceof Error ? err.message : String(err)}` }] };
      }
      const params: Record<string, unknown> = { path: safePath, ...layerParams(layer) };
      if (name !== undefined) params.name = name;
      const result = await sendCommand("import_obj", params);
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `✅ Imported OBJ "${result.data?.name}" (object_id: "${result.data?.object_id}")`
            : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "set_3d_transform",
    "Set position, rotation (Euler degrees), scale, or basis of a 3D object. The change is keyed on the current frame and is undoable.",
    {
      object_id: z.string().describe("Stable object_id from add_3d_object / list_3d_objects"),
      position: vec3Schema.optional(),
      rotation: vec3Schema.optional().describe("Euler rotation in degrees"),
      scale: vec3Schema.optional(),
      basis: safeJsonArray(coerceFloat(), 9).optional().describe("Optional 9-float basis [xx,xy,xz, yx,yy,yz, zx,zy,zz]"),
      frame: coerceInt(0).optional().describe("Frame to key the transform on (defaults to current frame)"),
      layer: layerHandleSchema,
    },
    async ({ object_id, position, rotation, scale, basis, frame, layer }) => {
      const params: Record<string, unknown> = { object_id, ...layerParams(layer) };
      if (position !== undefined) params.position = position;
      if (rotation !== undefined) params.rotation = rotation;
      if (scale !== undefined) params.scale = scale;
      if (basis !== undefined) params.basis = basis;
      if (frame !== undefined) params.frame = frame;
      const result = await sendCommand("set_3d_transform", params);
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `✅ Transformed ${result.data?.name} pos=[${result.data?.position}] rot=[${result.data?.rotation}]`
            : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "set_3d_material",
    "Set albedo color, optional texture, metallic, roughness, and emission on a 3D mesh. Textures use nearest filtering.",
    {
      object_id: z.string().describe("Stable object_id of a mesh object"),
      albedo_color: z.string().optional().describe("Albedo color as hex"),
      texture_path: z.string().optional().describe("Optional raster texture path"),
      metallic: coerceFloat(0, 1).optional(),
      roughness: coerceFloat(0, 1).optional(),
      emission: z.string().optional().describe("Emission color as hex"),
      emission_energy: coerceFloat(0).optional(),
      surface: coerceInt(0).optional().describe("Mesh surface index (default 0)"),
      layer: layerHandleSchema,
    },
    async ({ object_id, albedo_color, texture_path, metallic, roughness, emission, emission_energy, surface, layer }) => {
      const params: Record<string, unknown> = { object_id, ...layerParams(layer) };
      if (albedo_color !== undefined) params.albedo_color = albedo_color;
      if (metallic !== undefined) params.metallic = metallic;
      if (roughness !== undefined) params.roughness = roughness;
      if (emission !== undefined) params.emission = emission;
      if (emission_energy !== undefined) params.emission_energy = emission_energy;
      if (surface !== undefined) params.surface = surface;
      if (texture_path !== undefined) {
        try {
          params.texture_path = resolveSafeInputFile(texture_path, TEXTURE_INPUT_EXTENSIONS, undefined, "texture_path");
        } catch (err) {
          return { content: [{ type: "text" as const, text: `❌ ${err instanceof Error ? err.message : String(err)}` }] };
        }
      }
      const result = await sendCommand("set_3d_material", params);
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `✅ Material updated on ${object_id} (albedo ${result.data?.albedo_color})`
            : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "animate_3d_property",
    "Insert or replace a 3D AnimationPlayer key. property_path examples: position, rotation, scale, mesh:material:albedo_color.",
    {
      object_id: z.string(),
      property_path: z.string().describe("Property path such as position, rotation, scale, or mesh:material:albedo_color"),
      frame: coerceInt(0).describe("Frame index to key"),
      value: z.any().describe("Key value: number, [x,y,z], or hex color"),
      interpolation: z.enum(["linear", "constant", "cubic"]).default("linear"),
      layer: layerHandleSchema,
    },
    async ({ object_id, property_path, frame, value, interpolation, layer }) => {
      const result = await sendCommand("animate_3d_property", {
        object_id, property_path, frame, value, interpolation, ...layerParams(layer),
      });
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `✅ Keyed ${property_path} on ${object_id} at frame ${frame} (${interpolation})`
            : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "list_3d_objects",
    "List 3D objects on a layer with object_id, name, type, transform, and parent path.",
    { layer: layerHandleSchema },
    async ({ layer }) => {
      const result = await sendCommand("list_3d_objects", layerParams(layer));
      if (result.success && result.data) {
        const objects = Array.isArray(result.data.objects) ? result.data.objects : [];
        const lines = objects.map((o: { object_id?: string; name?: string; type?: string; position?: unknown }) =>
          `- ${o.name} [${o.type}] id=${o.object_id} pos=${JSON.stringify(o.position)}`
        );
        return { content: [{ type: "text" as const, text: `3D objects (${objects.length}):\n${lines.join("\n") || "(none)"}` }] };
      }
      return { content: [{ type: "text" as const, text: `❌ ${result.error}` }] };
    }
  );

  server.tool(
    "draw_on_3d",
    "Paint one pixel onto a mesh albedo texture using UV (0-1) or texture pixel coordinates. Limited helper; returns an error if unique albedo textures are unavailable.",
    {
      object_id: z.string(),
      color: z.string().describe("Paint color as hex"),
      u: coerceFloat(0, 1).optional().describe("U coordinate 0-1"),
      v: coerceFloat(0, 1).optional().describe("V coordinate 0-1"),
      x: coerceInt(0).optional().describe("Texture pixel X"),
      y: coerceInt(0).optional().describe("Texture pixel Y"),
      size: coerceInt(1, 64).optional().describe("Brush diameter in texture pixels"),
      surface: coerceInt(0).optional(),
      layer: layerHandleSchema,
    },
    async ({ object_id, color, u, v, x, y, size, surface, layer }) => {
      const params: Record<string, unknown> = { object_id, color, ...layerParams(layer) };
      if (u !== undefined) params.u = u;
      if (v !== undefined) params.v = v;
      if (x !== undefined) params.x = x;
      if (y !== undefined) params.y = y;
      if (size !== undefined) params.size = size;
      if (surface !== undefined) params.surface = surface;
      const result = await sendCommand("draw_on_3d", params);
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `✅ Painted 3D texture pixel [${result.data?.pixel}] on ${object_id}`
            : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "get_3d_object",
    "Inspect one 3D object by object_id, including transform and mesh material summary when available.",
    {
      object_id: z.string(),
      layer: layerHandleSchema,
    },
    async ({ object_id, layer }) => {
      const result = await sendCommand("get_3d_object", { object_id, ...layerParams(layer) });
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `3D object ${result.data?.name} [${result.data?.type}] id=${result.data?.object_id}`
            : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "remove_3d_object",
    "Remove a 3D object from a layer. Root3D and the layer camera cannot be removed. Undoable.",
    {
      object_id: z.string(),
      layer: layerHandleSchema,
    },
    async ({ object_id, layer }) => {
      const result = await sendCommand("remove_3d_object", { object_id, ...layerParams(layer) });
      return {
        content: [{
          type: "text" as const,
          text: result.success ? `✅ Removed 3D object ${object_id}` : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "add_3d_light",
    "Add a directional, spot, or omni light to a 3D layer.",
    {
      type: z.enum(["dir_light", "spot_light", "omni_light"]).default("dir_light"),
      name: z.string().optional(),
      color: z.string().optional().describe("Light color as hex"),
      energy: coerceFloat(0).optional(),
      position: vec3Schema.optional(),
      rotation: vec3Schema.optional().describe("Euler rotation in degrees"),
      scale: vec3Schema.optional(),
      layer: layerHandleSchema,
    },
    async ({ type, name, color, energy, position, rotation, scale, layer }) => {
      const params: Record<string, unknown> = { type, ...layerParams(layer) };
      if (name !== undefined) params.name = name;
      if (color !== undefined) params.color = color;
      if (energy !== undefined) params.energy = energy;
      if (position !== undefined) params.position = position;
      if (rotation !== undefined) params.rotation = rotation;
      if (scale !== undefined) params.scale = scale;
      const result = await sendCommand("add_3d_light", params);
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `✅ Added ${type} "${result.data?.name}" (object_id: "${result.data?.object_id}")`
            : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "get_3d_camera",
    "Read the 3D layer camera position, rotation in degrees, and FOV.",
    { layer: layerHandleSchema },
    async ({ layer }) => {
      const result = await sendCommand("get_3d_camera", layerParams(layer));
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `Camera pos=[${result.data?.position}] rot=[${result.data?.rotation}] fov=${result.data?.fov}`
            : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "set_3d_camera",
    "Set the 3D layer camera position, rotation in degrees, and/or FOV. Undoable when animation tracks are available.",
    {
      position: vec3Schema.optional(),
      rotation: vec3Schema.optional().describe("Euler rotation in degrees"),
      fov: coerceFloat(1, 179).optional(),
      frame: coerceInt(0).optional(),
      layer: layerHandleSchema,
    },
    async ({ position, rotation, fov, frame, layer }) => {
      const params: Record<string, unknown> = { ...layerParams(layer) };
      if (position !== undefined) params.position = position;
      if (rotation !== undefined) params.rotation = rotation;
      if (fov !== undefined) params.fov = fov;
      if (frame !== undefined) params.frame = frame;
      const result = await sendCommand("set_3d_camera", params);
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `✅ Camera updated pos=[${result.data?.position}] fov=${result.data?.fov}`
            : `❌ ${result.error}`,
        }],
      };
    }
  );

  server.tool(
    "bake_3d_frame",
    "Copy the current 3D layer render for a frame onto a target pixel layer. Undoable on the destination cel.",
    {
      target_layer: layerHandleSchema.describe("Destination pixel layer"),
      frame: coerceInt(0).optional(),
      layer: layerHandleSchema.describe("Source 3D layer"),
    },
    async ({ target_layer, frame, layer }) => {
      const params: Record<string, unknown> = { target_layer, ...layerParams(layer) };
      if (frame !== undefined) params.frame = frame;
      const result = await sendCommand("bake_3d_frame", params);
      return {
        content: [{
          type: "text" as const,
          text: result.success
            ? `✅ Baked 3D frame ${result.data?.frame} onto layer ${result.data?.layer}`
            : `❌ ${result.error}`,
        }],
      };
    }
  );
}
