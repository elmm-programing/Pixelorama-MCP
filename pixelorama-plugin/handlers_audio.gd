## pix-MCP audio layer handlers.
extends RefCounted

var host = null


func setup(command_handler) -> void:
	host = command_handler


func _api():
	return host._api


func _load_audio_stream(path: String) -> AudioStream:
	var ext := path.get_extension().to_lower()
	if ext == "mp3":
		return AudioStreamMP3.load_from_file(path)
	if ext == "wav":
		return AudioStreamWAV.load_from_file(path)
	return null


func _audio_path_for_layer(layer) -> String:
	if layer != null and layer.has_meta("mcp_audio_path"):
		return str(layer.get_meta("mcp_audio_path"))
	var audio = layer.audio if layer != null and "audio" in layer else null
	if audio != null and "resource_path" in audio:
		return str(audio.resource_path)
	return ""


func _rollback_inserted_layer(project, layer_idx: int) -> void:
	if project == null or layer_idx < 0 or layer_idx >= project.layers.size():
		return
	if project.has_method("remove_layers"):
		project.remove_layers(PackedInt32Array([layer_idx]))
		for i in range(project.layers.size()):
			project.layers[i].index = i


func cmd_add_audio_layer(params: Dictionary) -> Dictionary:
	var project = _api().project.current_project
	if project == null:
		return {"success": false, "error": "No active project"}
	var script = load("res://src/Classes/Layers/AudioLayer.gd")
	if script == null:
		return {"success": false, "error": "Audio layers require Pixelorama 1.1 or newer"}
	var path: String = str(params.get("audio_path", params.get("path", ""))).strip_edges()
	if path.is_empty():
		return {"success": false, "error": "Missing audio_path"}
	if not FileAccess.file_exists(path):
		return {"success": false, "error": "Audio file not found: %s" % path}
	var stream := _load_audio_stream(path)
	if stream == null:
		return {"success": false, "error": "Could not load audio. Only .mp3 and .wav are supported"}
	var layer_name: String = str(params.get("name", "")).strip_edges()
	if layer_name.is_empty():
		layer_name = path.get_file().get_basename()
	var start_frame: int = int(params.get("start_frame", 0))
	var above_layer: int = project.layers.size() - 1
	if params.has("above_layer"):
		above_layer = host._resolve_layer_index({"layer": params["above_layer"]}, project)
	if above_layer < 0 or above_layer >= project.layers.size():
		return {"success": false, "error": "Invalid above_layer"}
	var parent_for_new = project.layers[above_layer].parent if "parent" in project.layers[above_layer] else null
	var insert_idx: int = clampi(above_layer + 1, 0, project.layers.size())
	var new_layer = script.new(project, layer_name)
	new_layer.parent = parent_for_new
	new_layer.audio = stream
	new_layer.playback_frame = start_frame
	new_layer.set_meta("mcp_audio_path", path)
	var cels: Array = []
	for _f in range(project.frames.size()):
		cels.append(new_layer.new_empty_cel())
	var previous_layer: int = int(project.current_layer)
	var ur = project.undo_redo
	if ur and project.has_method("add_layers") and project.has_method("remove_layers"):
		ur.create_action("Add Audio Layer")
		ur.add_do_method(project.add_layers.bind([new_layer], PackedInt32Array([insert_idx]), [cels]))
		ur.add_undo_method(project.remove_layers.bind(PackedInt32Array([insert_idx])))
		if project.has_method("change_cel"):
			ur.add_do_method(project.change_cel.bind(-1, insert_idx))
			ur.add_undo_method(project.change_cel.bind(-1, previous_layer))
		var global_node = _api().get_node_or_null("/root/Global")
		if global_node != null and global_node.has_method("undo_or_redo"):
			ur.add_do_method(global_node.undo_or_redo.bind(false))
			ur.add_undo_method(global_node.undo_or_redo.bind(true))
		ur.commit_action()
	else:
		var new_idx_fallback: int = host._insert_layer_at(project, insert_idx, layer_name, 4, parent_for_new)
		if new_idx_fallback < 0 or new_idx_fallback >= project.layers.size():
			return {"success": false, "error": "Failed to insert audio layer"}
		var fallback_layer = project.layers[new_idx_fallback]
		fallback_layer.audio = stream
		fallback_layer.playback_frame = start_frame
		fallback_layer.set_meta("mcp_audio_path", path)
	for i in range(project.layers.size()):
		project.layers[i].index = i
	if project.has_method("order_layers"):
		project.order_layers()
	var new_idx: int = project.layers.find(new_layer)
	if new_idx < 0:
		new_idx = clampi(insert_idx, 0, project.layers.size() - 1)
	var type_err: String = host._require_layer_type(project, new_idx, 4, "add_audio_layer")
	if type_err != "":
		_rollback_inserted_layer(project, new_idx)
		return {"success": false, "error": type_err}
	var layer = project.layers[new_idx]
	layer.audio = stream
	layer.playback_frame = start_frame
	layer.set_meta("mcp_audio_path", path)
	project.current_layer = new_idx
	host._refresh_canvas_full()
	return {
		"success": true,
		"data": {
			"layer_id": host._get_or_create_layer_id(layer),
			"layer_index": new_idx,
			"name": str(layer.name),
			"audio_path": path,
			"audio_type": layer.get_audio_type() if layer.has_method("get_audio_type") else stream.get_class(),
			"duration": layer.get_audio_length() if layer.has_method("get_audio_length") else stream.get_length(),
			"start_frame": int(layer.playback_frame) if "playback_frame" in layer else start_frame,
			"visible": bool(layer.visible) if "visible" in layer else true,
		}
	}


func cmd_set_audio_start_frame(params: Dictionary) -> Dictionary:
	var project = _api().project.current_project
	if project == null:
		return {"success": false, "error": "No active project"}
	var layer_idx: int = host._resolve_layer_index(params, project)
	var type_err: String = host._require_layer_type(project, layer_idx, 4, "set_audio_start_frame")
	if type_err != "":
		return {"success": false, "error": type_err}
	var layer = project.layers[layer_idx]
	if not ("playback_frame" in layer):
		return {"success": false, "error": "Layer does not expose playback_frame"}
	var new_frame: int = int(params.get("start_frame", params.get("frame", 0)))
	var old_frame: int = int(layer.playback_frame)
	var ur = project.undo_redo
	if ur:
		ur.create_action("Set Audio Start Frame")
		ur.add_do_property(layer, "playback_frame", new_frame)
		ur.add_undo_property(layer, "playback_frame", old_frame)
		ur.commit_action()
	else:
		layer.playback_frame = new_frame
	return {
		"success": true,
		"data": {
			"layer_id": host._get_or_create_layer_id(layer),
			"start_frame": int(layer.playback_frame),
			"previous_start_frame": old_frame,
		}
	}


func cmd_get_audio_info(params: Dictionary) -> Dictionary:
	var project = _api().project.current_project
	if project == null:
		return {"success": false, "error": "No active project"}
	var layer_idx: int = host._resolve_layer_index(params, project)
	var type_err: String = host._require_layer_type(project, layer_idx, 4, "get_audio_info")
	if type_err != "":
		return {"success": false, "error": type_err}
	var layer = project.layers[layer_idx]
	var audio = layer.audio if "audio" in layer else null
	return {
		"success": true,
		"data": {
			"layer_id": host._get_or_create_layer_id(layer),
			"layer_index": layer_idx,
			"name": str(layer.name),
			"audio_path": _audio_path_for_layer(layer),
			"audio_type": layer.get_audio_type() if layer.has_method("get_audio_type") else "",
			"duration": layer.get_audio_length() if layer.has_method("get_audio_length") else -1.0,
			"start_frame": int(layer.playback_frame) if "playback_frame" in layer else 0,
			"visible": bool(layer.visible) if "visible" in layer else true,
			"muted": not bool(layer.visible) if "visible" in layer else false,
		}
	}


func cmd_replace_audio(params: Dictionary) -> Dictionary:
	var project = _api().project.current_project
	if project == null:
		return {"success": false, "error": "No active project"}
	var layer_idx: int = host._resolve_layer_index(params, project)
	var type_err: String = host._require_layer_type(project, layer_idx, 4, "replace_audio")
	if type_err != "":
		return {"success": false, "error": type_err}
	var lock_err: String = host._check_layer_unlocked(project, layer_idx, params)
	if lock_err != "":
		return {"success": false, "error": lock_err}
	var path: String = str(params.get("audio_path", params.get("path", ""))).strip_edges()
	if path.is_empty() or not FileAccess.file_exists(path):
		return {"success": false, "error": "Audio file not found"}
	var stream := _load_audio_stream(path)
	if stream == null:
		return {"success": false, "error": "Could not load audio. Only .mp3 and .wav are supported"}
	var layer = project.layers[layer_idx]
	var old_stream = layer.audio if "audio" in layer else null
	var old_path := _audio_path_for_layer(layer)
	var ur = project.undo_redo
	if ur:
		ur.create_action("Replace Audio")
		ur.add_do_property(layer, "audio", stream)
		ur.add_undo_property(layer, "audio", old_stream)
		ur.add_do_method(layer.set_meta.bind("mcp_audio_path", path))
		ur.add_undo_method(layer.set_meta.bind("mcp_audio_path", old_path))
		ur.commit_action()
	else:
		layer.audio = stream
		layer.set_meta("mcp_audio_path", path)
	host._refresh_canvas_full()
	return {
		"success": true,
		"data": {
			"layer_id": host._get_or_create_layer_id(layer),
			"audio_path": path,
			"previous_audio_path": old_path,
			"duration": layer.get_audio_length() if layer.has_method("get_audio_length") else stream.get_length(),
		}
	}


func cmd_set_audio_visible(params: Dictionary) -> Dictionary:
	var project = _api().project.current_project
	if project == null:
		return {"success": false, "error": "No active project"}
	var layer_idx: int = host._resolve_layer_index(params, project)
	var type_err: String = host._require_layer_type(project, layer_idx, 4, "set_audio_visible")
	if type_err != "":
		return {"success": false, "error": type_err}
	if not params.has("visible"):
		return {"success": false, "error": "Missing visible"}
	var layer = project.layers[layer_idx]
	var new_visible := bool(params["visible"])
	var old_visible := bool(layer.visible) if "visible" in layer else true
	var ur = project.undo_redo
	if ur:
		ur.create_action("Set Audio Visible")
		ur.add_do_property(layer, "visible", new_visible)
		ur.add_undo_property(layer, "visible", old_visible)
		ur.commit_action()
	else:
		layer.visible = new_visible
	host._refresh_canvas_full()
	return {
		"success": true,
		"data": {
			"layer_id": host._get_or_create_layer_id(layer),
			"visible": bool(layer.visible) if "visible" in layer else new_visible,
			"muted": not bool(layer.visible) if "visible" in layer else false,
			"previous_visible": old_visible,
		}
	}
