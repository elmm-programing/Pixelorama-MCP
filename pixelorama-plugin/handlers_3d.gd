## pix-MCP 3D layer object handlers (Pixelorama 1.2+).
extends RefCounted

var host = null

const OBJECT_TYPES := {
	"box": 0,
	"sphere": 1,
	"capsule": 2,
	"cylinder": 3,
	"prism": 4,
	"torus": 5,
	"plane": 6,
	"text": 7,
	"array_mesh": 8,
	"dir_light": 9,
	"spot_light": 10,
	"omni_light": 11,
}


func setup(command_handler) -> void:
	host = command_handler


func _api():
	return host._api


func _require_3d(params: Dictionary, tool_name: String) -> Dictionary:
	var project = _api().project.current_project
	if project == null:
		return {"error": "No active project"}
	var layer_idx: int = host._resolve_layer_index(params, project)
	var type_err: String = host._require_layer_type(project, layer_idx, 2, tool_name)
	if type_err != "":
		return {"error": type_err}
	var layer = project.layers[layer_idx]
	if not ("parent_node" in layer) or not layer.has_method("create_node"):
		return {"error": "3D object control requires Pixelorama 1.2 or newer"}
	var lock_err: String = host._check_layer_unlocked(project, layer_idx, params)
	if lock_err != "":
		return {"error": lock_err}
	return {"error": "", "project": project, "layer": layer, "layer_idx": layer_idx}


func _object_type_id(type_name: String) -> int:
	var key := type_name.strip_edges().to_lower().replace("-", "_").replace(" ", "_")
	if OBJECT_TYPES.has(key):
		return int(OBJECT_TYPES[key])
	if type_name.is_valid_int():
		return int(type_name)
	return -1


func _node_info(node: Node3D, parent_path: String = "", extra: Dictionary = {}) -> Dictionary:
	var rot := node.rotation_degrees if "rotation_degrees" in node else Vector3(rad_to_deg(node.rotation.x), rad_to_deg(node.rotation.y), rad_to_deg(node.rotation.z))
	var info := {
		"object_id": host._get_or_create_object_id(node),
		"name": str(node.name),
		"type": node.get_class(),
		"position": [node.position.x, node.position.y, node.position.z],
		"rotation": [rot.x, rot.y, rot.z],
		"scale": [node.scale.x, node.scale.y, node.scale.z],
		"parent_path": parent_path,
	}
	for key in extra.keys():
		info[key] = extra[key]
	return info


func _apply_transform(node: Node3D, params: Dictionary) -> void:
	if params.has("position"):
		node.position = host._parse_vector3(params["position"], node.position)
	if params.has("rotation"):
		var rot = params["rotation"]
		var degrees := host._parse_vector3(rot, node.rotation_degrees if "rotation_degrees" in node else Vector3.ZERO)
		if "rotation_degrees" in node:
			node.rotation_degrees = degrees
		else:
			node.rotation = Vector3(deg_to_rad(degrees.x), deg_to_rad(degrees.y), deg_to_rad(degrees.z))
	if params.has("scale"):
		node.scale = host._parse_vector3(params["scale"], node.scale)
	if params.has("basis") and params["basis"] is Array and params["basis"].size() >= 9:
		var b: Array = params["basis"]
		node.basis = Basis(
			Vector3(float(b[0]), float(b[1]), float(b[2])),
			Vector3(float(b[3]), float(b[4]), float(b[5])),
			Vector3(float(b[6]), float(b[7]), float(b[8]))
		)


func _make_property(layer, path: String, new_value, old_value):
	var script = layer.get_script()
	if script != null:
		var inner = script.Property
		if inner != null:
			return inner.new(path, new_value, old_value)
	return null


func _update_tracks(layer, node: Node, changes: Array, frame_idx: int) -> void:
	if changes.is_empty():
		return
	if layer.has_method("update_animation_track"):
		var props: Array = []
		for change in changes:
			var prop = _make_property(layer, str(change["path"]), change["new"], change["old"])
			if prop != null:
				props.append(prop)
		if props.size() == changes.size():
			layer.update_animation_track(node, props, frame_idx)
			return
	for change in changes:
		node.set_indexed(str(change["path"]), change["new"])
		_insert_anim_key(layer, node, str(change["path"]), frame_idx, change["new"])
	host._refresh_3d_layer_cels(layer)


func _insert_anim_key(layer, node: Node, property_path: String, frame_idx: int, value) -> void:
	if not ("animation" in layer) or layer.animation == null or not ("viewport" in layer):
		return
	var node_path := String(layer.viewport.get_path_to(node))
	var full := NodePath(node_path + ":" + property_path)
	var track_idx: int = layer.animation.find_track(full, Animation.TYPE_VALUE)
	if track_idx == -1:
		track_idx = layer.animation.get_track_count()
		layer.animation.add_track(Animation.TYPE_VALUE)
		layer.animation.track_set_path(track_idx, full)
	var key_idx: int = layer.animation.track_find_key(track_idx, frame_idx, Animation.FIND_MODE_APPROX)
	if key_idx == -1:
		layer.animation.track_insert_key(track_idx, frame_idx, value)
	else:
		layer.animation.track_set_key_value(track_idx, key_idx, value)


func _wrap_imported_root(root: Node, path: String) -> Node3D:
	if root is Node3D:
		return root
	var wrap := Node3D.new()
	wrap.name = path.get_file().get_basename()
	if root.get_parent() != null:
		root.get_parent().remove_child(root)
	wrap.add_child(root)
	return wrap


func _add_node_undo(layer, node: Node) -> void:
	var project = layer.project
	var ur = project.undo_redo
	if ur:
		ur.create_action("Add 3D object")
		ur.add_do_method(layer.parent_node.add_child.bind(node, true))
		ur.add_do_property(node, "owner", layer.viewport)
		ur.add_do_reference(node)
		ur.add_undo_method(layer.parent_node.remove_child.bind(node))
		ur.commit_action()
	else:
		layer.add_new_node(node)
	if node.get_parent() == null:
		layer.add_new_node(node)
	else:
		for child in _all_nodes(node):
			child.owner = layer.viewport
	if node is Node3D:
		host._get_or_create_object_id(node)
		host._cache_3d_object(layer, node)
	host._refresh_3d_layer_cels(layer)


func _all_nodes(node: Node, arr: Array = []) -> Array:
	arr.append(node)
	for child in node.get_children():
		_all_nodes(child, arr)
	return arr


func _is_root3d(layer, node: Node) -> bool:
	if node == null:
		return false
	if "parent_node" in layer and node == layer.parent_node:
		return true
	return str(node.name) == "Root3D" and node.get_parent() != null and "viewport" in layer and node.get_parent() == layer.viewport


func _default_light(layer) -> Node:
	if layer == null or not ("parent_node" in layer) or layer.parent_node == null:
		return null
	for child in layer.parent_node.get_children():
		if child is DirectionalLight3D:
			return child
	return null


func _assign_ids_recursive(layer, node: Node, out: Array, parent_path: String, skip_root: bool) -> void:
	if node is Node3D and not (skip_root and _is_root3d(layer, node)):
		var extra := {}
		if node == _default_light(layer):
			extra["default"] = true
		out.append(_node_info(node, parent_path, extra))
		host._get_or_create_object_id(node)
		host._cache_3d_object(layer, node)
	var next_path := parent_path
	if parent_path == "":
		next_path = str(node.name)
	else:
		next_path = parent_path + "/" + str(node.name)
	for child in node.get_children():
		_assign_ids_recursive(layer, child, out, next_path, skip_root)


func _material_anim_path(node: MeshInstance3D, surface: int) -> String:
	if node.mesh is ArrayMesh:
		return "mesh:surface_%d/material:albedo_color" % surface
	return "mesh:material:albedo_color"


func cmd_add_3d_layer(params: Dictionary) -> Dictionary:
	var forwarded := params.duplicate()
	forwarded["type"] = 2
	if not forwarded.has("name") or str(forwarded.get("name", "")).strip_edges() == "":
		forwarded["name"] = "3D Layer"
	return host._cmd_add_layer(forwarded)


func cmd_add_3d_object(params: Dictionary) -> Dictionary:
	var resolved := _require_3d(params, "add_3d_object")
	if resolved.error != "":
		return {"success": false, "error": resolved.error}
	var type_id := _object_type_id(str(params.get("type", "box")))
	if type_id < 0 or type_id > 7:
		return {"success": false, "error": "type must be box, sphere, capsule, cylinder, prism, torus, plane, or text"}
	var node: Node3D = resolved.layer.create_node(type_id)
	if node == null:
		return {"success": false, "error": "Failed to create 3D object"}
	if params.has("name") and str(params["name"]).strip_edges() != "":
		node.name = str(params["name"]).strip_edges()
	_apply_transform(node, params)
	_add_node_undo(resolved.layer, node)
	if params.has("position") or params.has("rotation") or params.has("scale"):
		var frame_idx: int = int(resolved.project.current_frame)
		var changes: Array = []
		if params.has("position"):
			changes.append({"path": "position", "new": node.position, "old": Vector3.ZERO})
		if params.has("rotation"):
			changes.append({"path": "rotation", "new": node.rotation, "old": Vector3.ZERO})
		if params.has("scale"):
			changes.append({"path": "scale", "new": node.scale, "old": Vector3.ONE})
		_update_tracks(resolved.layer, node, changes, frame_idx)
	host._refresh_3d_layer_cels(resolved.layer)
	return {"success": true, "data": _node_info(node)}


func cmd_add_3d_light(params: Dictionary) -> Dictionary:
	var resolved := _require_3d(params, "add_3d_light")
	if resolved.error != "":
		return {"success": false, "error": resolved.error}
	var type_id := _object_type_id(str(params.get("type", "dir_light")))
	if type_id < 9 or type_id > 11:
		return {"success": false, "error": "type must be dir_light, spot_light, or omni_light"}
	var node: Node3D = resolved.layer.create_node(type_id)
	if node == null:
		return {"success": false, "error": "Failed to create 3D light"}
	if params.has("name") and str(params["name"]).strip_edges() != "":
		node.name = str(params["name"]).strip_edges()
	_apply_transform(node, params)
	if params.has("color") and "light_color" in node:
		node.light_color = host._parse_color_value(params["color"], node.light_color)
	if params.has("energy") and "light_energy" in node:
		node.light_energy = float(params["energy"])
	_add_node_undo(resolved.layer, node)
	host._refresh_3d_layer_cels(resolved.layer)
	return {"success": true, "data": _node_info(node)}


func cmd_import_gltf(params: Dictionary) -> Dictionary:
	var resolved := _require_3d(params, "import_gltf")
	if resolved.error != "":
		return {"success": false, "error": resolved.error}
	var path: String = str(params.get("path", "")).strip_edges()
	if path.is_empty() or not FileAccess.file_exists(path):
		return {"success": false, "error": "GLTF/GLB file not found"}
	var doc := GLTFDocument.new()
	var state := GLTFState.new()
	var err := doc.append_from_file(path, state)
	if err != OK:
		return {"success": false, "error": "Failed to load GLTF: %s" % error_string(err)}
	var generated = doc.generate_scene(state)
	if generated == null:
		return {"success": false, "error": "GLTF scene was empty"}
	var root: Node3D = _wrap_imported_root(generated, path)
	_add_node_undo(resolved.layer, root)
	var objects: Array = []
	_assign_ids_recursive(resolved.layer, root, objects, "", false)
	host._refresh_3d_layer_cels(resolved.layer)
	return {
		"success": true,
		"data": {
			"object_id": host._get_or_create_object_id(root),
			"name": str(root.name),
			"objects": objects,
		}
	}


func _parse_obj_index(token: String, count: int) -> int:
	var vi := int(token)
	if vi < 0:
		return count + vi
	return vi - 1


func _parse_obj_fallback(path: String) -> ArrayMesh:
	var file := FileAccess.open(path, FileAccess.READ)
	if file == null:
		return null
	var verts: PackedVector3Array = PackedVector3Array()
	var uvs: PackedVector2Array = PackedVector2Array()
	var faces: Array = []
	while not file.eof_reached():
		var line := file.get_line().strip_edges()
		if line.begins_with("v "):
			var parts := line.split(" ", false)
			if parts.size() >= 4:
				verts.append(Vector3(float(parts[1]), float(parts[2]), float(parts[3])))
		elif line.begins_with("vt "):
			var parts := line.split(" ", false)
			if parts.size() >= 3:
				uvs.append(Vector2(float(parts[1]), float(parts[2])))
		elif line.begins_with("f "):
			var parts := line.split(" ", false)
			var idxs: Array = []
			for i in range(1, parts.size()):
				var tokens := str(parts[i]).split("/")
				var vi := _parse_obj_index(str(tokens[0]), verts.size())
				var ti := -1
				if tokens.size() >= 2 and str(tokens[1]) != "":
					ti = _parse_obj_index(str(tokens[1]), uvs.size())
				idxs.append({"v": vi, "t": ti})
			if idxs.size() >= 3:
				faces.append(idxs)
	file.close()
	if verts.is_empty() or faces.is_empty():
		return null
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for face in faces:
		for i in range(1, face.size() - 1):
			for corner in [face[0], face[i], face[i + 1]]:
				var v_idx: int = int(corner["v"])
				if v_idx < 0 or v_idx >= verts.size():
					continue
				var t_idx: int = int(corner["t"])
				if t_idx >= 0 and t_idx < uvs.size():
					st.set_uv(uvs[t_idx])
				st.add_vertex(verts[v_idx])
	st.generate_normals()
	return st.commit()


func cmd_import_obj(params: Dictionary) -> Dictionary:
	var resolved := _require_3d(params, "import_obj")
	if resolved.error != "":
		return {"success": false, "error": resolved.error}
	var path: String = str(params.get("path", "")).strip_edges()
	if path.is_empty() or not FileAccess.file_exists(path):
		return {"success": false, "error": "OBJ file not found"}
	var mesh: Mesh = null
	for script_path in [
		"res://src/Classes/ObjParse.gd",
		"res://src/Classes/Import/ObjParse.gd",
		"res://src/Autoload/ObjParse.gd",
	]:
		var obj_parse = load(script_path)
		if obj_parse != null and obj_parse.has_method("from_path"):
			mesh = obj_parse.from_path(path)
			if mesh != null:
				break
	if mesh == null:
		mesh = _parse_obj_fallback(path)
	if mesh == null:
		return {"success": false, "error": "Failed to parse OBJ file"}
	var node: Node3D = resolved.layer.create_node(8, mesh)
	if params.has("name") and str(params["name"]).strip_edges() != "":
		node.name = str(params["name"]).strip_edges()
	_apply_transform(node, params)
	_add_node_undo(resolved.layer, node)
	host._refresh_3d_layer_cels(resolved.layer)
	return {"success": true, "data": _node_info(node)}


func cmd_set_3d_transform(params: Dictionary) -> Dictionary:
	var resolved := _require_3d(params, "set_3d_transform")
	if resolved.error != "":
		return {"success": false, "error": resolved.error}
	var object_id: String = str(params.get("object_id", "")).strip_edges()
	var node = host._resolve_3d_object(resolved.layer, object_id)
	if node == null or not (node is Node3D):
		return {"success": false, "error": "3D object not found: %s" % object_id}
	var old_pos: Vector3 = node.position
	var old_rot: Vector3 = node.rotation
	var old_scale: Vector3 = node.scale
	_apply_transform(node, params)
	var frame_idx: int = int(params.get("frame", resolved.project.current_frame))
	var changes: Array = []
	if params.has("position") or params.has("basis"):
		changes.append({"path": "position", "new": node.position, "old": old_pos})
	if params.has("rotation") or params.has("basis"):
		changes.append({"path": "rotation", "new": node.rotation, "old": old_rot})
	if params.has("scale") or params.has("basis"):
		changes.append({"path": "scale", "new": node.scale, "old": old_scale})
	_update_tracks(resolved.layer, node, changes, frame_idx)
	host._refresh_3d_layer_cels(resolved.layer)
	return {"success": true, "data": _node_info(node)}


func _mesh_material(node: Node, surface: int = 0):
	if not (node is MeshInstance3D) or node.mesh == null:
		return null
	var mat = node.get_surface_override_material(surface)
	if mat == null:
		mat = node.mesh.surface_get_material(surface)
	return mat


func cmd_set_3d_material(params: Dictionary) -> Dictionary:
	var resolved := _require_3d(params, "set_3d_material")
	if resolved.error != "":
		return {"success": false, "error": resolved.error}
	var object_id: String = str(params.get("object_id", "")).strip_edges()
	var node = host._resolve_3d_object(resolved.layer, object_id)
	if node == null or not (node is MeshInstance3D):
		return {"success": false, "error": "Mesh object not found: %s" % object_id}
	var surface: int = int(params.get("surface", 0))
	var old_mat = _mesh_material(node, surface)
	var old_albedo := Color.WHITE
	if old_mat is BaseMaterial3D:
		old_albedo = old_mat.albedo_color
	var mat = old_mat
	if mat == null:
		mat = StandardMaterial3D.new()
		mat.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
	elif mat is StandardMaterial3D:
		mat = mat.duplicate()
	else:
		mat = StandardMaterial3D.new()
		mat.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
	if params.has("albedo_color"):
		mat.albedo_color = host._parse_color_value(params["albedo_color"], mat.albedo_color)
	if params.has("metallic"):
		mat.metallic = float(params["metallic"])
	if params.has("roughness"):
		mat.roughness = float(params["roughness"])
	if params.has("emission"):
		mat.emission_enabled = true
		mat.emission = host._parse_color_value(params["emission"], mat.emission)
	if params.has("emission_energy"):
		mat.emission_enabled = true
		mat.emission_energy_multiplier = float(params["emission_energy"])
	if params.has("texture_path"):
		var tex_path: String = str(params["texture_path"]).strip_edges()
		if tex_path != "":
			var img := Image.new()
			var load_err := img.load(tex_path)
			if load_err != OK:
				return {"success": false, "error": "Failed to load texture: %s" % tex_path}
			mat.albedo_texture = ImageTexture.create_from_image(img)
			mat.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
	node.set_surface_override_material(surface, mat)
	if node.mesh != null:
		node.mesh.surface_set_material(surface, mat)
	var frame_idx: int = int(resolved.project.current_frame)
	_update_tracks(resolved.layer, node, [{"path": _material_anim_path(node, surface), "new": mat.albedo_color, "old": old_albedo}], frame_idx)
	host._refresh_3d_layer_cels(resolved.layer)
	return {
		"success": true,
		"data": {
			"object_id": object_id,
			"albedo_color": "#" + mat.albedo_color.to_html(true),
			"metallic": mat.metallic,
			"roughness": mat.roughness,
		}
	}


func _coerce_anim_value(property_path: String, raw):
	var key := property_path.to_lower()
	if key.ends_with("color") or key.contains("albedo") or key.contains("emission"):
		return host._parse_color_value(raw, Color.WHITE)
	if raw is Array and raw.size() >= 3:
		return host._parse_vector3(raw)
	if raw is Dictionary and raw.has("x"):
		return host._parse_vector3(raw)
	if raw is bool:
		return raw
	if raw is int or raw is float:
		return raw
	if str(raw).is_valid_float():
		return float(raw)
	return raw


func cmd_animate_3d_property(params: Dictionary) -> Dictionary:
	var resolved := _require_3d(params, "animate_3d_property")
	if resolved.error != "":
		return {"success": false, "error": resolved.error}
	var object_id: String = str(params.get("object_id", "")).strip_edges()
	var node = host._resolve_3d_object(resolved.layer, object_id)
	if node == null:
		return {"success": false, "error": "3D object not found: %s" % object_id}
	var property_path: String = str(params.get("property_path", params.get("property", ""))).strip_edges()
	if property_path.is_empty():
		return {"success": false, "error": "Missing property_path"}
	var raw_value = params.get("value")
	if property_path == "rotation" and (raw_value is Array or raw_value is Dictionary):
		var deg := host._parse_vector3(raw_value)
		raw_value = Vector3(deg_to_rad(deg.x), deg_to_rad(deg.y), deg_to_rad(deg.z))
	var frame_idx: int = int(params.get("frame", resolved.project.current_frame))
	var value = raw_value if raw_value is Vector3 else _coerce_anim_value(property_path, raw_value)
	var old_value = node.get_indexed(property_path) if node.get_indexed(property_path) != null else value
	node.set_indexed(property_path, value)
	_update_tracks(resolved.layer, node, [{"path": property_path, "new": value, "old": old_value}], frame_idx)
	var interpolation: String = str(params.get("interpolation", "linear")).to_lower()
	if "animation" in resolved.layer and resolved.layer.animation != null and "viewport" in resolved.layer:
		var full := NodePath(String(resolved.layer.viewport.get_path_to(node)) + ":" + property_path)
		var track_idx: int = resolved.layer.animation.find_track(full, Animation.TYPE_VALUE)
		if track_idx != -1:
			match interpolation:
				"constant", "nearest":
					resolved.layer.animation.track_set_interpolation_type(track_idx, Animation.INTERPOLATION_NEAREST)
				"cubic":
					resolved.layer.animation.track_set_interpolation_type(track_idx, Animation.INTERPOLATION_CUBIC)
				_:
					resolved.layer.animation.track_set_interpolation_type(track_idx, Animation.INTERPOLATION_LINEAR)
	host._refresh_3d_layer_cels(resolved.layer)
	return {
		"success": true,
		"data": {
			"object_id": object_id,
			"property_path": property_path,
			"frame": frame_idx,
			"interpolation": interpolation,
		}
	}


func cmd_list_3d_objects(params: Dictionary) -> Dictionary:
	var resolved := _require_3d(params, "list_3d_objects")
	if resolved.error != "":
		var project = _api().project.current_project
		if project == null:
			return {"success": false, "error": "No active project"}
		var layer_idx: int = host._resolve_layer_index(params, project)
		var type_err: String = host._require_layer_type(project, layer_idx, 2, "list_3d_objects")
		if type_err != "":
			return {"success": false, "error": type_err}
		resolved = {"error": "", "project": project, "layer": project.layers[layer_idx], "layer_idx": layer_idx}
		if not ("parent_node" in resolved.layer):
			return {"success": false, "error": "3D object control requires Pixelorama 1.2 or newer"}
	var objects: Array = []
	_assign_ids_recursive(resolved.layer, resolved.layer.parent_node, objects, "", true)
	return {
		"success": true,
		"data": {
			"layer_id": host._get_or_create_layer_id(resolved.layer),
			"objects": objects,
		}
	}


func _material_summary(node: Node) -> Dictionary:
	if not (node is MeshInstance3D):
		return {}
	var mat = _mesh_material(node, 0)
	if mat == null or not (mat is BaseMaterial3D):
		return {}
	return {
		"albedo_color": "#" + mat.albedo_color.to_html(true),
		"metallic": mat.metallic,
		"roughness": mat.roughness,
		"has_texture": mat.albedo_texture != null,
	}


func cmd_get_3d_object(params: Dictionary) -> Dictionary:
	var resolved := _require_3d(params, "get_3d_object")
	if resolved.error != "":
		var project = _api().project.current_project
		if project == null:
			return {"success": false, "error": "No active project"}
		var layer_idx: int = host._resolve_layer_index(params, project)
		var type_err: String = host._require_layer_type(project, layer_idx, 2, "get_3d_object")
		if type_err != "":
			return {"success": false, "error": type_err}
		resolved = {"error": "", "project": project, "layer": project.layers[layer_idx], "layer_idx": layer_idx}
	var object_id: String = str(params.get("object_id", "")).strip_edges()
	if object_id.is_empty():
		return {"success": false, "error": "Missing object_id"}
	cmd_list_3d_objects(params)
	var node = host._resolve_3d_object(resolved.layer, object_id)
	if node == null or not (node is Node3D):
		return {"success": false, "error": "3D object not found: %s" % object_id}
	var info := _node_info(node)
	var material := _material_summary(node)
	if not material.is_empty():
		info["material"] = material
	return {"success": true, "data": info}


func cmd_remove_3d_object(params: Dictionary) -> Dictionary:
	var resolved := _require_3d(params, "remove_3d_object")
	if resolved.error != "":
		return {"success": false, "error": resolved.error}
	var object_id: String = str(params.get("object_id", "")).strip_edges()
	var node = host._resolve_3d_object(resolved.layer, object_id)
	if node == null:
		return {"success": false, "error": "3D object not found: %s" % object_id}
	if _is_root3d(resolved.layer, node):
		return {"success": false, "error": "Cannot remove Root3D"}
	if "camera" in resolved.layer and node == resolved.layer.camera:
		return {"success": false, "error": "Cannot remove the 3D camera"}
	var parent = node.get_parent()
	if parent == null:
		return {"success": false, "error": "3D object has no parent"}
	var ur = resolved.project.undo_redo
	if ur:
		ur.create_action("Remove 3D object")
		ur.add_do_method(parent.remove_child.bind(node))
		ur.add_undo_method(parent.add_child.bind(node, true))
		ur.add_undo_property(node, "owner", resolved.layer.viewport)
		ur.add_undo_reference(node)
		ur.commit_action()
	else:
		parent.remove_child(node)
	host._invalidate_3d_object_cache(resolved.layer, object_id)
	host._refresh_3d_layer_cels(resolved.layer)
	return {"success": true, "data": {"removed": object_id, "name": str(node.name)}}


func _camera_info(layer) -> Dictionary:
	var camera = layer.camera if "camera" in layer else null
	if camera == null:
		return {}
	host._get_or_create_object_id(camera)
	host._cache_3d_object(layer, camera)
	var info := _node_info(camera)
	info["fov"] = float(camera.fov) if "fov" in camera else 70.0
	return info


func cmd_get_3d_camera(params: Dictionary) -> Dictionary:
	var resolved := _require_3d(params, "get_3d_camera")
	if resolved.error != "":
		var project = _api().project.current_project
		if project == null:
			return {"success": false, "error": "No active project"}
		var layer_idx: int = host._resolve_layer_index(params, project)
		var type_err: String = host._require_layer_type(project, layer_idx, 2, "get_3d_camera")
		if type_err != "":
			return {"success": false, "error": type_err}
		resolved = {"error": "", "project": project, "layer": project.layers[layer_idx], "layer_idx": layer_idx}
	if not ("camera" in resolved.layer) or resolved.layer.camera == null:
		return {"success": false, "error": "3D camera is not available"}
	return {"success": true, "data": _camera_info(resolved.layer)}


func cmd_set_3d_camera(params: Dictionary) -> Dictionary:
	var resolved := _require_3d(params, "set_3d_camera")
	if resolved.error != "":
		return {"success": false, "error": resolved.error}
	if not ("camera" in resolved.layer) or resolved.layer.camera == null:
		return {"success": false, "error": "3D camera is not available"}
	var camera: Camera3D = resolved.layer.camera
	var old_pos: Vector3 = camera.position
	var old_rot: Vector3 = camera.rotation
	var old_fov: float = float(camera.fov)
	_apply_transform(camera, params)
	if params.has("fov"):
		camera.fov = float(params["fov"])
	var frame_idx: int = int(params.get("frame", resolved.project.current_frame))
	var changes: Array = []
	if params.has("position"):
		changes.append({"path": "position", "new": camera.position, "old": old_pos})
	if params.has("rotation"):
		changes.append({"path": "rotation", "new": camera.rotation, "old": old_rot})
	if params.has("fov"):
		changes.append({"path": "fov", "new": camera.fov, "old": old_fov})
	_update_tracks(resolved.layer, camera, changes, frame_idx)
	host._refresh_3d_layer_cels(resolved.layer)
	return {"success": true, "data": _camera_info(resolved.layer)}


func cmd_bake_3d_frame(params: Dictionary) -> Dictionary:
	var resolved := _require_3d(params, "bake_3d_frame")
	if resolved.error != "":
		return {"success": false, "error": resolved.error}
	host._refresh_3d_layer_cels(resolved.layer)
	var frame_idx: int = int(params.get("frame", resolved.project.current_frame))
	if frame_idx < 0 or frame_idx >= resolved.project.frames.size():
		return {"success": false, "error": "Frame index out of bounds"}
	var src_cel = resolved.project.frames[frame_idx].cels[resolved.layer_idx]
	if src_cel == null or not src_cel.has_method("get_image"):
		return {"success": false, "error": "3D cel image is not available"}
	var src_image: Image = src_cel.get_image()
	if src_image == null:
		return {"success": false, "error": "3D cel image is empty"}
	var target_params := params.duplicate()
	if params.has("target_layer"):
		target_params["layer"] = params["target_layer"]
	elif params.has("pixel_layer"):
		target_params["layer"] = params["pixel_layer"]
	else:
		return {"success": false, "error": "bake_3d_frame requires target_layer"}
	target_params["frame"] = frame_idx
	var type_err: String = host._require_layer_type(resolved.project, host._resolve_layer_index(target_params, resolved.project), 0, "bake_3d_frame target")
	if type_err != "":
		return {"success": false, "error": type_err}
	var target := host._get_target_cel_and_image(target_params, true)
	if target.error != "":
		return {"success": false, "error": target.error}
	var dest: Image = target.image
	dest.blit_rect(src_image, Rect2i(Vector2i.ZERO, src_image.get_size()), Vector2i.ZERO)
	host._commit_image_change(dest, "Bake 3D Frame", target.frame, target.layer)
	return {
		"success": true,
		"data": {
			"frame": target.frame,
			"layer": target.layer,
			"size": [src_image.get_width(), src_image.get_height()],
		}
	}


func _apply_draw_material(node: MeshInstance3D, surface: int, mat) -> void:
	node.set_surface_override_material(surface, mat)
	if node.mesh != null:
		node.mesh.surface_set_material(surface, mat)


func cmd_draw_on_3d(params: Dictionary) -> Dictionary:
	var resolved := _require_3d(params, "draw_on_3d")
	if resolved.error != "":
		return {"success": false, "error": resolved.error}
	var object_id: String = str(params.get("object_id", "")).strip_edges()
	var node = host._resolve_3d_object(resolved.layer, object_id)
	if node == null or not (node is MeshInstance3D):
		return {"success": false, "error": "Mesh object not found: %s" % object_id}
	var surface: int = int(params.get("surface", 0))
	var old_override = node.get_surface_override_material(surface)
	var mat = _mesh_material(node, surface)
	if mat == null or not (mat is BaseMaterial3D):
		return {"success": false, "error": "draw_on_3d is not supported on this Pixelorama build"}
	var tex = mat.albedo_texture
	var img: Image = null
	if tex != null and tex.has_method("get_image"):
		img = tex.get_image()
	if img == null:
		img = Image.create_empty(64, 64, false, Image.FORMAT_RGBA8)
		img.fill(Color.WHITE)
	else:
		img = img.duplicate()
	var color := host._parse_color_value(params.get("color", "#ffffff"), Color.WHITE)
	var px := 0
	var py := 0
	if params.has("u") and params.has("v"):
		px = clampi(int(round(float(params["u"]) * float(img.get_width() - 1))), 0, img.get_width() - 1)
		py = clampi(int(round((1.0 - float(params["v"])) * float(img.get_height() - 1))), 0, img.get_height() - 1)
	elif params.has("x") and params.has("y"):
		px = clampi(int(params["x"]), 0, img.get_width() - 1)
		py = clampi(int(params["y"]), 0, img.get_height() - 1)
	else:
		return {"success": false, "error": "Provide u/v (0-1) or x/y texture pixel coordinates"}
	var brush: int = maxi(1, int(params.get("size", 1)))
	var radius := float(brush) * 0.5
	var r_i := int(ceil(radius))
	for oy in range(-r_i, r_i + 1):
		for ox in range(-r_i, r_i + 1):
			if brush > 1 and sqrt(float(ox * ox + oy * oy)) > radius:
				continue
			var sx := px + ox
			var sy := py + oy
			if sx < 0 or sy < 0 or sx >= img.get_width() or sy >= img.get_height():
				continue
			img.set_pixel(sx, sy, color)
	var new_mat = mat.duplicate()
	new_mat.albedo_texture = ImageTexture.create_from_image(img)
	new_mat.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
	var ur = resolved.project.undo_redo
	if ur:
		ur.create_action("Draw on 3D")
		ur.add_do_method(_apply_draw_material.bind(node, surface, new_mat))
		ur.add_undo_method(_apply_draw_material.bind(node, surface, old_override if old_override != null else mat))
		ur.commit_action()
	else:
		_apply_draw_material(node, surface, new_mat)
	host._refresh_3d_layer_cels(resolved.layer)
	return {
		"success": true,
		"data": {
			"object_id": object_id,
			"pixel": [px, py],
			"size": brush,
			"texture_size": [img.get_width(), img.get_height()],
		}
	}
