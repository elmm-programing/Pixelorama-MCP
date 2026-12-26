## pix-MCP non-destructive layer effects and keyframe handlers.
extends RefCounted

var host = null

const TRANS_CONSTANT := 999

const UNIFORMS_TO_IGNORE := [
	"PXO_time", "PXO_frame_index", "PXO_layer_index", "source_texture0", "selection",
]

const EFFECT_FILES := {
	"outline": "OutlineInline.gdshaderinc",
	"outline_inline": "OutlineInline.gdshaderinc",
	"drop_shadow": "DropShadow.gdshaderinc",
	"gradient_map": "GradientMap.gdshaderinc",
	"gradient": "Gradient.gdshaderinc",
	"color_curves": "ColorCurves.gdshaderinc",
	"offset": "OffsetPixels.gdshaderinc",
	"offset_pixels": "OffsetPixels.gdshaderinc",
	"adjust_hsv": "HSV.gdshaderinc",
	"hsv": "HSV.gdshaderinc",
	"brightness_contrast": "BrightnessContrast.gdshaderinc",
	"desaturate": "Desaturate.gdshaderinc",
	"invert": "Invert.gdshaderinc",
	"gaussian_blur": "GaussianBlur.gdshaderinc",
	"pixelize": "Pixelize.gdshaderinc",
	"posterize": "Posterize.gdshaderinc",
	"palettize": "Palettize.gdshaderinc",
	"convolution": "ConvolutionMatrix.gdshaderinc",
	"corner_pin": "CornerPin.gdshaderinc",
	"luma": "Luma.gdshaderinc",
	"alpha_threshold": "AlphaThreshold.gdshaderinc",
	"flat_to_isometric": "FlatToIsometric.gdshaderinc",
	"index_map": "IndexMap.gdshader",
}


func setup(command_handler) -> void:
	host = command_handler


func _api():
	return host._api


func _require_effects_api(layer) -> String:
	if layer == null:
		return "Layer not found"
	if not ("effects" in layer) or not layer.has_method("add_effect"):
		return "Layer effects require Pixelorama 1.2 or newer"
	return ""


func _resolve_layer(params: Dictionary) -> Dictionary:
	var project = _api().project.current_project
	if project == null:
		return {"error": "No active project"}
	var layer_idx: int = host._resolve_layer_index(params, project)
	if layer_idx < 0 or layer_idx >= project.layers.size():
		return {"error": "Layer not found"}
	return {"error": "", "project": project, "layer": project.layers[layer_idx], "layer_idx": layer_idx}


func _serialize_value(value) -> Variant:
	if value is Color:
		return "#" + value.to_html(true)
	if value is Vector2:
		return [value.x, value.y]
	if value is Vector2i:
		return [value.x, value.y]
	if value is Vector3:
		return [value.x, value.y, value.z]
	return value


func _effect_info(effect, index: int) -> Dictionary:
	var params := {}
	if "params" in effect:
		for key in effect.params.keys():
			params[str(key)] = _serialize_value(effect.params[key])
	var keyed: Array = []
	if "animated_params" in effect:
		for key in effect.animated_params.keys():
			if effect.has_method("has_keyframes") and effect.has_keyframes(str(key)):
				keyed.append(str(key))
	return {
		"index": index,
		"name": str(effect.name) if "name" in effect else "",
		"enabled": bool(effect.enabled) if "enabled" in effect else true,
		"category": str(effect.category) if "category" in effect else "",
		"params": params,
		"keyed_params": keyed,
	}


func _global_undo_or_redo():
	var global_node = _api().get_node_or_null("/root/Global")
	if global_node != null and global_node.has_method("undo_or_redo"):
		return global_node
	return null


func _append_undo_or_redo(ur) -> void:
	var global_node = _global_undo_or_redo()
	if ur == null or global_node == null:
		return
	ur.add_do_method(global_node.undo_or_redo.bind(false))
	ur.add_undo_method(global_node.undo_or_redo.bind(true))


func cmd_list_layer_effects(params: Dictionary) -> Dictionary:
	var resolved := _resolve_layer(params)
	if resolved.error != "":
		return {"success": false, "error": resolved.error}
	var err := _require_effects_api(resolved.layer)
	if err != "":
		return {"success": false, "error": err}
	var effects: Array = []
	for i in range(resolved.layer.effects.size()):
		effects.append(_effect_info(resolved.layer.effects[i], i))
	return {
		"success": true,
		"data": {
			"layer_id": host._get_or_create_layer_id(resolved.layer),
			"layer_index": resolved.layer_idx,
			"effects_enabled": bool(resolved.layer.effects_enabled) if "effects_enabled" in resolved.layer else true,
			"effects": effects,
		}
	}


func _is_safe_shader_path(shader_path: String) -> bool:
	var path := shader_path.strip_edges()
	if path.is_empty():
		return false
	if path.contains(".."):
		return false
	var lower := path.to_lower().replace("\\", "/")
	if not (lower.ends_with(".gdshader") or lower.ends_with(".gdshaderinc")):
		return false
	if lower.begins_with("res://src/shaders/"):
		return true
	if lower.begins_with("user://shaders"):
		return true
	return true


func _load_effect_resource(effect_type: String, shader_path: String):
	if shader_path.strip_edges() != "":
		if not _is_safe_shader_path(shader_path):
			return null
		if ResourceLoader.exists(shader_path) or FileAccess.file_exists(shader_path):
			return load(shader_path)
		return null
	var key := effect_type.strip_edges().to_lower().replace("-", "_").replace(" ", "_")
	if EFFECT_FILES.has(key):
		var builtin := "res://src/Shaders/Effects/" + str(EFFECT_FILES[key])
		if ResourceLoader.exists(builtin):
			return load(builtin)
	var candidates := [
		"res://src/Shaders/Effects/%s.gdshaderinc" % effect_type,
		"res://src/Shaders/Effects/%s.gdshader" % effect_type,
	]
	for path in candidates:
		if ResourceLoader.exists(path):
			return load(path)
	return null


func _parse_shader_default(u_type: String, u_value: String):
	var raw := u_value.strip_edges()
	if raw.ends_with(";"):
		raw = raw.substr(0, raw.length() - 1).strip_edges()
	match u_type:
		"float":
			return float(raw) if raw != "" else 0.0
		"int":
			return int(raw) if raw != "" else 0
		"bool":
			return raw.to_lower() in ["true", "1"]
		"vec2", "ivec2", "uvec2":
			return _parse_vec_literal(raw, 2)
		"vec3", "ivec3":
			return _parse_vec_literal(raw, 3)
		"vec4":
			var parsed = _parse_vec_literal(raw, 4)
			if parsed is Vector4:
				return Color(parsed.x, parsed.y, parsed.z, parsed.w)
			return Color.WHITE
		_:
			return null


func _parse_vec_literal(raw: String, size: int):
	var inner := raw
	var open_idx := raw.find("(")
	var close_idx := raw.rfind(")")
	if open_idx != -1 and close_idx > open_idx:
		inner = raw.substr(open_idx + 1, close_idx - open_idx - 1)
	var parts := inner.split(",", false)
	var nums: Array[float] = []
	for p in parts:
		nums.append(float(str(p).strip_edges()))
	while nums.size() < size:
		nums.append(0.0)
	if size == 2:
		return Vector2(nums[0], nums[1])
	if size == 3:
		return Vector3(nums[0], nums[1], nums[2])
	return Vector4(nums[0], nums[1], nums[2], nums[3])


func _default_for_uniform_type(u_type: int):
	# Godot RenderingServer / Shader uniform type enums.
	match u_type:
		TYPE_BOOL:
			return false
		TYPE_INT:
			return 0
		TYPE_FLOAT:
			return 0.0
		TYPE_VECTOR2, TYPE_VECTOR2I:
			return Vector2.ZERO
		TYPE_VECTOR3, TYPE_VECTOR3I:
			return Vector3.ZERO
		TYPE_VECTOR4, TYPE_COLOR:
			return Color.WHITE
		_:
			return null


func _seed_effect_params_from_shader(effect) -> void:
	if effect == null or not ("params" in effect):
		return
	var shader = effect.shader if "shader" in effect else null
	if shader == null:
		return
	var parsed_defaults := {}
	if "code" in shader:
		parsed_defaults = _parse_shader_code_defaults(str(shader.code))
	var mat := ShaderMaterial.new()
	mat.shader = shader
	if shader.has_method("get_shader_uniform_list"):
		for uniform in shader.get_shader_uniform_list():
			var u_name := str(uniform.get("name", ""))
			if u_name == "" or u_name in UNIFORMS_TO_IGNORE:
				continue
			if effect.params.has(u_name):
				continue
			if parsed_defaults.has(u_name):
				effect.params[u_name] = parsed_defaults[u_name]
				continue
			var from_mat = mat.get_shader_parameter(u_name)
			if from_mat != null:
				effect.params[u_name] = from_mat
				continue
			var fallback = _default_for_uniform_type(int(uniform.get("type", TYPE_NIL)))
			if fallback != null:
				effect.params[u_name] = fallback
	for key in parsed_defaults.keys():
		if str(key) in UNIFORMS_TO_IGNORE:
			continue
		if not effect.params.has(key):
			effect.params[key] = parsed_defaults[key]


func _parse_shader_code_defaults(code: String) -> Dictionary:
	var out := {}
	for raw_line in code.split("\n"):
		var line := str(raw_line).strip_edges()
		if line.begins_with("//"):
			line = line.substr(2).strip_edges()
		if line.begins_with("@"):
			line = line.substr(1).strip_edges()
		if not line.begins_with("uniform "):
			continue
		line = line.substr(8).strip_edges()
		if line.ends_with(";"):
			line = line.substr(0, line.length() - 1).strip_edges()
		var default_raw := ""
		var left := line
		if "=" in line:
			var eq := line.find("=")
			left = line.substr(0, eq).strip_edges()
			default_raw = line.substr(eq + 1).strip_edges()
		var hint_split := left.split(":")
		var decl := hint_split[0].strip_edges()
		var tokens := decl.split(" ", false)
		if tokens.size() < 2:
			continue
		var u_type := str(tokens[0])
		var u_name := str(tokens[tokens.size() - 1])
		if u_name in UNIFORMS_TO_IGNORE:
			continue
		var parsed = _parse_shader_default(u_type, default_raw)
		if parsed != null:
			out[u_name] = parsed
	return out


func _coerce_param_value(raw, current):
	if current is Color:
		return host._parse_color_value(raw, current)
	if current is Vector2:
		if raw is Array and raw.size() >= 2:
			return Vector2(float(raw[0]), float(raw[1]))
		if raw is Dictionary:
			return Vector2(float(raw.get("x", 0.0)), float(raw.get("y", 0.0)))
	if current is Vector2i:
		if raw is Array and raw.size() >= 2:
			return Vector2i(int(raw[0]), int(raw[1]))
	if current is Vector3:
		return host._parse_vector3(raw, current)
	if current is bool:
		return bool(raw)
	if current is int:
		return int(raw)
	if current is float:
		return float(raw)
	return raw


func cmd_add_layer_effect(params: Dictionary) -> Dictionary:
	var resolved := _resolve_layer(params)
	if resolved.error != "":
		return {"success": false, "error": resolved.error}
	var lock_err: String = host._check_layer_unlocked(resolved.project, resolved.layer_idx, params)
	if lock_err != "":
		return {"success": false, "error": lock_err}
	var err := _require_effects_api(resolved.layer)
	if err != "":
		return {"success": false, "error": err}
	var effect_type: String = str(params.get("effect_type", params.get("type", ""))).strip_edges()
	var shader_path: String = str(params.get("shader_path", "")).strip_edges()
	if effect_type.is_empty() and shader_path.is_empty():
		return {"success": false, "error": "Missing effect_type or shader_path"}
	if shader_path != "" and not _is_safe_shader_path(shader_path):
		return {"success": false, "error": "shader_path must be a .gdshader or .gdshaderinc file without path traversal"}
	var resource = _load_effect_resource(effect_type, shader_path)
	if resource == null:
		return {"success": false, "error": "Could not load effect shader for '%s'" % (shader_path if shader_path != "" else effect_type)}
	var EffectScript = load("res://src/Classes/LayerEffect.gd")
	if EffectScript == null:
		return {"success": false, "error": "LayerEffect class is not available on this Pixelorama build"}
	var display_name := effect_type if effect_type != "" else shader_path.get_file().get_basename()
	var effect = EffectScript.new(display_name, resource, "MCP", {})
	effect.layer = resolved.layer
	_seed_effect_params_from_shader(effect)
	var incoming = params.get("parameters", params.get("params", {}))
	if incoming is Dictionary:
		for key in incoming.keys():
			var current = effect.params.get(str(key), incoming[key])
			effect.params[str(key)] = _coerce_param_value(incoming[key], current)
	var position: int = int(params.get("index", -1))
	var ur = resolved.project.undo_redo
	if ur:
		ur.create_action("Add Layer Effect")
		ur.add_do_method(resolved.layer.add_effect.bind(effect, position))
		ur.add_undo_method(resolved.layer.remove_effect.bind(effect))
		_append_undo_or_redo(ur)
		ur.commit_action()
	else:
		resolved.layer.add_effect(effect, position)
	host._refresh_canvas_full()
	var index: int = resolved.layer.effects.find(effect)
	return {"success": true, "data": _effect_info(effect, index)}


func cmd_remove_layer_effect(params: Dictionary) -> Dictionary:
	var resolved := _resolve_layer(params)
	if resolved.error != "":
		return {"success": false, "error": resolved.error}
	var err := _require_effects_api(resolved.layer)
	if err != "":
		return {"success": false, "error": err}
	var index: int = int(params.get("index", params.get("effect_index", -1)))
	if index < 0 or index >= resolved.layer.effects.size():
		return {"success": false, "error": "Effect index out of range"}
	var effect = resolved.layer.effects[index]
	var ur = resolved.project.undo_redo
	if ur:
		ur.create_action("Remove Layer Effect")
		ur.add_do_method(resolved.layer.remove_effect.bind(effect))
		ur.add_undo_method(resolved.layer.add_effect.bind(effect, index))
		_append_undo_or_redo(ur)
		ur.commit_action()
	else:
		resolved.layer.remove_effect(effect)
	host._refresh_canvas_full()
	return {"success": true, "data": {"removed_index": index, "name": str(effect.name)}}


func cmd_set_layer_effect_parameter(params: Dictionary) -> Dictionary:
	var resolved := _resolve_layer(params)
	if resolved.error != "":
		return {"success": false, "error": resolved.error}
	var lock_err: String = host._check_layer_unlocked(resolved.project, resolved.layer_idx, params)
	if lock_err != "":
		return {"success": false, "error": lock_err}
	var err := _require_effects_api(resolved.layer)
	if err != "":
		return {"success": false, "error": err}
	var index: int = int(params.get("index", params.get("effect_index", -1)))
	if index < 0 or index >= resolved.layer.effects.size():
		return {"success": false, "error": "Effect index out of range"}
	var effect = resolved.layer.effects[index]
	_seed_effect_params_from_shader(effect)
	var ur = resolved.project.undo_redo
	if params.has("enabled"):
		var new_enabled := bool(params["enabled"])
		var old_enabled := bool(effect.enabled) if "enabled" in effect else true
		if ur:
			ur.create_action("Set Layer Effect Enabled")
			ur.add_do_property(effect, "enabled", new_enabled)
			ur.add_undo_property(effect, "enabled", old_enabled)
			_append_undo_or_redo(ur)
			ur.commit_action()
		else:
			effect.enabled = new_enabled
	var param_name: String = str(params.get("parameter", params.get("param", ""))).strip_edges()
	if param_name != "":
		if not effect.params.has(param_name) and effect.has_method("is_param_valid") and not effect.is_param_valid(param_name):
			return {"success": false, "error": "Unknown effect parameter '%s'" % param_name}
		var current = effect.params.get(param_name, params.get("value"))
		var new_value = _coerce_param_value(params.get("value"), current)
		var old_value = effect.params.get(param_name, current)
		if ur:
			ur.create_action("Set Layer Effect Parameter")
			ur.add_do_method(_set_effect_param.bind(effect, param_name, new_value))
			ur.add_undo_method(_set_effect_param.bind(effect, param_name, old_value))
			_append_undo_or_redo(ur)
			ur.commit_action()
		else:
			effect.params[param_name] = new_value
	host._refresh_canvas_full()
	return {"success": true, "data": _effect_info(effect, index)}


func _set_effect_param(effect, param_name: String, value) -> void:
	effect.params[param_name] = value


func cmd_reorder_layer_effects(params: Dictionary) -> Dictionary:
	var resolved := _resolve_layer(params)
	if resolved.error != "":
		return {"success": false, "error": resolved.error}
	var lock_err: String = host._check_layer_unlocked(resolved.project, resolved.layer_idx, params)
	if lock_err != "":
		return {"success": false, "error": lock_err}
	var err := _require_effects_api(resolved.layer)
	if err != "":
		return {"success": false, "error": err}
	var from_index: int = int(params.get("from_index", params.get("index", -1)))
	var to_index: int = int(params.get("to_index", -1))
	if from_index < 0 or from_index >= resolved.layer.effects.size():
		return {"success": false, "error": "from_index out of range"}
	if to_index < 0 or to_index >= resolved.layer.effects.size():
		return {"success": false, "error": "to_index out of range"}
	var effect = resolved.layer.effects[from_index]
	var ur = resolved.project.undo_redo
	if ur and resolved.layer.has_method("move_effect"):
		ur.create_action("Reorder Layer Effects")
		ur.add_do_method(resolved.layer.move_effect.bind(effect, to_index))
		ur.add_undo_method(resolved.layer.move_effect.bind(effect, from_index))
		_append_undo_or_redo(ur)
		ur.commit_action()
	elif resolved.layer.has_method("move_effect"):
		resolved.layer.move_effect(effect, to_index)
	host._refresh_canvas_full()
	return cmd_list_layer_effects(params)


func cmd_set_layer_effects_enabled(params: Dictionary) -> Dictionary:
	var resolved := _resolve_layer(params)
	if resolved.error != "":
		return {"success": false, "error": resolved.error}
	var lock_err: String = host._check_layer_unlocked(resolved.project, resolved.layer_idx, params)
	if lock_err != "":
		return {"success": false, "error": lock_err}
	var err := _require_effects_api(resolved.layer)
	if err != "":
		return {"success": false, "error": err}
	if not params.has("enabled"):
		return {"success": false, "error": "Missing enabled"}
	var new_enabled := bool(params["enabled"])
	var old_enabled := bool(resolved.layer.effects_enabled) if "effects_enabled" in resolved.layer else true
	var ur = resolved.project.undo_redo
	if ur:
		ur.create_action("Set Layer Effects Enabled")
		ur.add_do_property(resolved.layer, "effects_enabled", new_enabled)
		ur.add_undo_property(resolved.layer, "effects_enabled", old_enabled)
		_append_undo_or_redo(ur)
		ur.commit_action()
	else:
		resolved.layer.effects_enabled = new_enabled
	host._refresh_canvas_full()
	return {
		"success": true,
		"data": {
			"layer_id": host._get_or_create_layer_id(resolved.layer),
			"effects_enabled": bool(resolved.layer.effects_enabled) if "effects_enabled" in resolved.layer else new_enabled,
			"previous": old_enabled,
		}
	}


func cmd_apply_layer_effect(params: Dictionary) -> Dictionary:
	var resolved := _resolve_layer(params)
	if resolved.error != "":
		return {"success": false, "error": resolved.error}
	var lock_err: String = host._check_layer_unlocked(resolved.project, resolved.layer_idx, params)
	if lock_err != "":
		return {"success": false, "error": lock_err}
	var err := _require_effects_api(resolved.layer)
	if err != "":
		return {"success": false, "error": err}
	if host._layer_type_id(resolved.layer) != 0:
		return {"success": false, "error": "apply_layer_effect requires a Pixel layer"}
	var index: int = int(params.get("index", params.get("effect_index", -1)))
	if index < 0 or index >= resolved.layer.effects.size():
		return {"success": false, "error": "Effect index out of range"}
	var effect = resolved.layer.effects[index]
	_seed_effect_params_from_shader(effect)
	var ShaderImageEffectScript = load("res://src/Classes/ShaderImageEffect.gd")
	if ShaderImageEffectScript == null:
		return {"success": false, "error": "ShaderImageEffect is not available on this Pixelorama build"}
	var frames_baked := 0
	for i in range(resolved.project.frames.size()):
		var cel = resolved.project.frames[i].cels[resolved.layer_idx]
		if cel == null or not cel.has_method("get_image"):
			continue
		var cel_image: Image = cel.get_image()
		if cel_image == null:
			continue
		var effect_params: Dictionary = effect.params.duplicate() if "params" in effect else {}
		if effect.has_method("get_params"):
			effect_params = effect.get_params(i)
		effect_params["PXO_frame_index"] = i
		effect_params["PXO_layer_index"] = resolved.layer_idx
		var work: Image = cel_image.duplicate()
		var shader_image_effect = ShaderImageEffectScript.new()
		if shader_image_effect.has_method("generate_image"):
			shader_image_effect.generate_image(work, effect.shader, effect_params, work.get_size())
		host._commit_image_change(work, "Apply Layer Effect", i, resolved.layer_idx)
		frames_baked += 1
	var ur = resolved.project.undo_redo
	if ur:
		ur.create_action("Remove Applied Layer Effect")
		ur.add_do_method(resolved.layer.remove_effect.bind(effect))
		ur.add_undo_method(resolved.layer.add_effect.bind(effect, index))
		_append_undo_or_redo(ur)
		ur.commit_action()
	else:
		resolved.layer.remove_effect(effect)
	host._refresh_canvas_full()
	return {
		"success": true,
		"data": {
			"applied_index": index,
			"name": str(effect.name),
			"frames_baked": frames_baked,
		}
	}


func _list_shader_dir(path: String, source: String) -> Array:
	var out: Array = []
	var dir := DirAccess.open(path)
	if dir == null:
		return out
	dir.list_dir_begin()
	var file_name := dir.get_next()
	while file_name != "":
		if not dir.current_is_dir():
			var lower := file_name.to_lower()
			if lower.ends_with(".gdshader") or lower.ends_with(".gdshaderinc"):
				out.append({
					"name": file_name.get_basename(),
					"path": path.path_join(file_name),
					"source": source,
				})
		file_name = dir.get_next()
	dir.list_dir_end()
	return out


func cmd_list_custom_effects(_params: Dictionary) -> Dictionary:
	var builtin := _list_shader_dir("res://src/Shaders/Effects", "builtin")
	var custom: Array = []
	var seen := {}
	var user_dirs := [
		ProjectSettings.globalize_path("user://shaders"),
		OS.get_user_data_dir().path_join("shaders"),
		OS.get_user_data_dir().path_join("Pixelorama/Shaders"),
		OS.get_user_data_dir().path_join("shaders"),
	]
	var global_node = _api().get_node_or_null("/root/Global")
	if global_node != null:
		if "SHADER_FILE_PATH" in global_node:
			user_dirs.append(str(global_node.SHADER_FILE_PATH))
		if global_node.has_method("get_data_directory"):
			user_dirs.append(str(global_node.get_data_directory()).path_join("Shaders"))
	for d in user_dirs:
		var key := str(d).replace("\\", "/").to_lower()
		if seen.has(key):
			continue
		seen[key] = true
		custom.append_array(_list_shader_dir(d, "user"))
	var friendly: Array = []
	for key in EFFECT_FILES.keys():
		friendly.append({"effect_type": key, "file": EFFECT_FILES[key]})
	return {
		"success": true,
		"data": {
			"friendly_types": friendly,
			"builtin": builtin,
			"custom": custom,
		}
	}


func _parse_property_path(layer, property: String) -> Dictionary:
	var path := property.strip_edges()
	if path == "opacity":
		if not layer.has_method("add_keyframe_undo_redo"):
			return {"error": "Layer keyframes require Pixelorama 1.2 or newer"}
		return {"error": "", "target": layer, "param": "opacity"}
	if path.begins_with("effect:"):
		var parts := path.split(":")
		if parts.size() < 3:
			return {"error": "Effect property path must be effect:<index>:<param>"}
		var index := int(parts[1])
		var rest: PackedStringArray = PackedStringArray()
		for i in range(2, parts.size()):
			rest.append(parts[i])
		var param := ":".join(rest)
		if not ("effects" in layer) or index < 0 or index >= layer.effects.size():
			return {"error": "Effect index out of range for path '%s'" % path}
		var effect = layer.effects[index]
		_seed_effect_params_from_shader(effect)
		return {"error": "", "target": effect, "param": param}
	return {"error": "property must be 'opacity' or 'effect:<index>:<param>'"}


func _trans_from_name(name: String) -> int:
	match name.strip_edges().to_lower():
		"constant", "nearest", "hold":
			return TRANS_CONSTANT
		"cubic":
			return Tween.TRANS_CUBIC
		"sine":
			return Tween.TRANS_SINE
		"quad":
			return Tween.TRANS_QUAD
		_:
			return Tween.TRANS_LINEAR


func _ease_from_name(name: String) -> int:
	match name.strip_edges().to_lower():
		"out":
			return Tween.EASE_OUT
		"in_out", "inout":
			return Tween.EASE_IN_OUT
		"out_in", "outin":
			return Tween.EASE_OUT_IN
		_:
			return Tween.EASE_IN


func _coerce_key_value(target, param: String, raw):
	if target != null and "shader" in target:
		_seed_effect_params_from_shader(target)
	var current = null
	if "params" in target and target.params.has(param):
		current = target.params[param]
	elif param == "opacity":
		current = 1.0
	return _coerce_param_value(raw, current)


func cmd_add_keyframe(params: Dictionary) -> Dictionary:
	var resolved := _resolve_layer(params)
	if resolved.error != "":
		return {"success": false, "error": resolved.error}
	var property: String = str(params.get("property", "opacity"))
	var parsed := _parse_property_path(resolved.layer, property)
	if parsed.error != "":
		return {"success": false, "error": parsed.error}
	var frame: int = int(params.get("frame", resolved.project.current_frame))
	if frame < 0 or frame >= resolved.project.frames.size():
		return {"success": false, "error": "Frame index out of bounds"}
	var target = parsed.target
	var param: String = parsed.param
	if not target.has_method("add_keyframe"):
		return {"success": false, "error": "Keyframes require Pixelorama 1.2 or newer"}
	var value = _coerce_key_value(target, param, params.get("value", 1.0 if param == "opacity" else 0))
	var trans := _trans_from_name(str(params.get("transition", params.get("interpolation", "linear"))))
	var ease := _ease_from_name(str(params.get("easing", "in")))
	var existed: bool = target.has_method("has_keyframes") and target.animated_params.has(param) and target.animated_params[param].has(frame)
	var old_data := {}
	if existed:
		old_data = target.animated_params[param][frame].duplicate(true)
	var ur = resolved.project.undo_redo
	if existed:
		var new_data := old_data.duplicate(true)
		new_data["value"] = value
		new_data["trans"] = trans
		new_data["ease"] = ease
		if ur:
			ur.create_action("Replace Keyframe")
			ur.add_do_method(target.set_keyframe_data.bind(param, frame, new_data))
			ur.add_undo_method(target.set_keyframe_data.bind(param, frame, old_data))
			_append_undo_or_redo(ur)
			ur.commit_action()
		else:
			target.set_keyframe_data(param, frame, new_data)
	else:
		if ur:
			ur.create_action("Add Keyframe")
			ur.add_do_method(target.add_keyframe.bind(param, frame, resolved.project, value, trans, ease))
			ur.add_undo_method(target.delete_keyframe.bind(param, frame))
			_append_undo_or_redo(ur)
			ur.commit_action()
		else:
			target.add_keyframe(param, frame, resolved.project, value, trans, ease)
	host._refresh_canvas_full()
	return {
		"success": true,
		"data": {
			"property": property,
			"frame": frame,
			"value": _serialize_value(value),
			"replaced": existed,
			"transition": trans,
			"easing": ease,
		}
	}


func cmd_remove_keyframe(params: Dictionary) -> Dictionary:
	var resolved := _resolve_layer(params)
	if resolved.error != "":
		return {"success": false, "error": resolved.error}
	var parsed := _parse_property_path(resolved.layer, str(params.get("property", "opacity")))
	if parsed.error != "":
		return {"success": false, "error": parsed.error}
	var frame: int = int(params.get("frame", resolved.project.current_frame))
	var target = parsed.target
	var param: String = parsed.param
	if not ("animated_params" in target) or not target.animated_params.has(param) or not target.animated_params[param].has(frame):
		return {"success": false, "error": "No keyframe at frame %d for %s" % [frame, param]}
	var old_data: Dictionary = target.animated_params[param][frame].duplicate(true)
	var ur = resolved.project.undo_redo
	if ur:
		ur.create_action("Remove Keyframe")
		ur.add_do_method(target.delete_keyframe.bind(param, frame))
		ur.add_undo_method(target.set_keyframe_data.bind(param, frame, old_data))
		_append_undo_or_redo(ur)
		ur.commit_action()
	else:
		target.delete_keyframe(param, frame)
	host._refresh_canvas_full()
	return {"success": true, "data": {"property": str(params.get("property", "opacity")), "frame": frame, "removed": true}}


func _list_track(target, param: String, property_path: String) -> Dictionary:
	var keys: Array = []
	if "animated_params" in target and target.animated_params.has(param):
		var frames: Array = target.animated_params[param].keys()
		frames.sort()
		for f in frames:
			var data: Dictionary = target.animated_params[param][f]
			keys.append({
				"frame": int(f),
				"value": _serialize_value(data.get("value")),
				"transition": int(data.get("trans", Tween.TRANS_LINEAR)),
				"easing": int(data.get("ease", Tween.EASE_IN)),
			})
	return {"property": property_path, "keyframes": keys}


func cmd_list_keyframes(params: Dictionary) -> Dictionary:
	var resolved := _resolve_layer(params)
	if resolved.error != "":
		return {"success": false, "error": resolved.error}
	var tracks: Array = []
	if params.has("property") and str(params["property"]).strip_edges() != "":
		var parsed := _parse_property_path(resolved.layer, str(params["property"]))
		if parsed.error != "":
			return {"success": false, "error": parsed.error}
		tracks.append(_list_track(parsed.target, parsed.param, str(params["property"])))
	else:
		tracks.append(_list_track(resolved.layer, "opacity", "opacity"))
		if "effects" in resolved.layer:
			for i in range(resolved.layer.effects.size()):
				var effect = resolved.layer.effects[i]
				if "animated_params" in effect:
					for param in effect.animated_params.keys():
						tracks.append(_list_track(effect, str(param), "effect:%d:%s" % [i, str(param)]))
	return {
		"success": true,
		"data": {
			"layer_id": host._get_or_create_layer_id(resolved.layer),
			"tracks": tracks,
		}
	}


func cmd_set_keyframe_interpolation(params: Dictionary) -> Dictionary:
	var resolved := _resolve_layer(params)
	if resolved.error != "":
		return {"success": false, "error": resolved.error}
	var parsed := _parse_property_path(resolved.layer, str(params.get("property", "opacity")))
	if parsed.error != "":
		return {"success": false, "error": parsed.error}
	var frame: int = int(params.get("frame", resolved.project.current_frame))
	var target = parsed.target
	var param: String = parsed.param
	if not ("animated_params" in target) or not target.animated_params.has(param) or not target.animated_params[param].has(frame):
		return {"success": false, "error": "No keyframe at frame %d" % frame}
	var old_data: Dictionary = target.animated_params[param][frame].duplicate(true)
	var new_data := old_data.duplicate(true)
	if params.has("transition") or params.has("interpolation"):
		new_data["trans"] = _trans_from_name(str(params.get("transition", params.get("interpolation", "linear"))))
	if params.has("easing"):
		new_data["ease"] = _ease_from_name(str(params.get("easing", "in")))
	var ur = resolved.project.undo_redo
	if ur:
		ur.create_action("Set Keyframe Interpolation")
		ur.add_do_method(target.set_keyframe_data.bind(param, frame, new_data))
		ur.add_undo_method(target.set_keyframe_data.bind(param, frame, old_data))
		_append_undo_or_redo(ur)
		ur.commit_action()
	else:
		target.set_keyframe_data(param, frame, new_data)
	host._refresh_canvas_full()
	return {
		"success": true,
		"data": {
			"property": str(params.get("property", "opacity")),
			"frame": frame,
			"transition": int(new_data.get("trans", 0)),
			"easing": int(new_data.get("ease", 0)),
		}
	}
