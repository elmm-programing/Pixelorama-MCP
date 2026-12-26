## pix-MCP selection, compact-cel, and indexed-mode handlers.
extends RefCounted

var host = null


func setup(command_handler) -> void:
	host = command_handler


func _api():
	return host._api


func _parse_points(raw) -> Array:
	var pts: Array[Vector2] = []
	if not (raw is Array):
		return pts
	for pt in raw:
		if pt is Dictionary and pt.has("x") and pt.has("y"):
			pts.append(Vector2(float(pt["x"]), float(pt["y"])))
		elif pt is Array and pt.size() >= 2:
			pts.append(Vector2(float(pt[0]), float(pt[1])))
	return pts


func _selection_node():
	var canvas = _api().general.get_canvas()
	if canvas != null and "selection" in canvas:
		return canvas.selection
	var global_node = _api().get_node_or_null("/root/Global")
	if global_node != null and "canvas" in global_node and global_node.canvas != null and "selection" in global_node.canvas:
		return global_node.canvas.selection
	return null


func _begin_selection_undo() -> Dictionary:
	var sel = _selection_node()
	if sel != null and sel.has_method("get_undo_data"):
		return {"node": sel, "data": sel.get_undo_data(false)}
	return {}


func _commit_selection_undo(action_name: String, undo_state: Dictionary) -> void:
	var project = _api().project.current_project
	if project != null and project.has_method("selection_map_changed"):
		project.selection_map_changed()
	elif project != null and project.has_signal("selection_map_changed"):
		project.selection_map_changed.emit()
	var canvas = _api().general.get_canvas()
	if canvas:
		canvas.queue_redraw()
	if undo_state.has("node") and undo_state["node"] != null and undo_state["node"].has_method("commit_undo"):
		undo_state["node"].commit_undo(action_name, undo_state.get("data", {}))


func _ensure_selection_map(project) -> void:
	var w := int(project.size.x)
	var h := int(project.size.y)
	if project.selection_map == null or project.selection_map.get_size() != Vector2i(w, h):
		project.selection_map.copy_from(Image.create_empty(w, h, false, Image.FORMAT_LA8))


func _apply_mode_pixel(project, x: int, y: int, mode: String) -> void:
	var w := int(project.size.x)
	var h := int(project.size.y)
	if x < 0 or y < 0 or x >= w or y >= h:
		return
	if mode == "subtract":
		project.selection_map.set_pixel(x, y, Color(0, 0, 0, 0))
	else:
		project.selection_map.set_pixel(x, y, Color(1, 1, 1, 1))


func _prepare_selection(project, mode: String) -> void:
	_ensure_selection_map(project)
	if mode == "replace":
		project.selection_map.clear()


func _fill_polygon(project, points: Array, mode: String) -> int:
	if points.size() < 3:
		return 0
	var min_y := int(floor(points[0].y))
	var max_y := int(ceil(points[0].y))
	for p in points:
		min_y = mini(min_y, int(floor(p.y)))
		max_y = maxi(max_y, int(ceil(p.y)))
	var h := int(project.size.y)
	min_y = clampi(min_y, 0, h - 1)
	max_y = clampi(max_y, 0, h - 1)
	var count := 0
	for y in range(min_y, max_y + 1):
		var scan_y := float(y) + 0.5
		var xs: Array[float] = []
		for i in range(points.size()):
			var a: Vector2 = points[i]
			var b: Vector2 = points[(i + 1) % points.size()]
			if (a.y <= scan_y and b.y > scan_y) or (b.y <= scan_y and a.y > scan_y):
				var t := (scan_y - a.y) / (b.y - a.y)
				xs.append(a.x + t * (b.x - a.x))
		xs.sort()
		var pair := 0
		while pair + 1 < xs.size():
			var x0 := int(ceil(xs[pair] - 0.5))
			var x1 := int(floor(xs[pair + 1] - 0.5))
			for x in range(x0, x1 + 1):
				_apply_mode_pixel(project, x, y, mode)
				count += 1
			pair += 2
	# Close the outline with Bresenham so thin edges are not missed.
	for i in range(points.size()):
		var a: Vector2 = points[i]
		var b: Vector2 = points[(i + 1) % points.size()]
		var line: Array = Geometry2D.bresenham_line(Vector2i(int(round(a.x)), int(round(a.y))), Vector2i(int(round(b.x)), int(round(b.y))))
		for p in line:
			_apply_mode_pixel(project, p.x, p.y, mode)
	return count


func _select_from_points(params: Dictionary, min_points: int, action_name: String) -> Dictionary:
	var project = _api().project.current_project
	if project == null:
		return {"success": false, "error": "No active project"}
	var points := _parse_points(params.get("points", []))
	if points.size() < min_points:
		return {"success": false, "error": "%s requires at least %d points" % [action_name, min_points]}
	var mode: String = str(params.get("mode", "replace")).strip_edges().to_lower()
	if mode not in ["replace", "add", "subtract"]:
		return {"success": false, "error": "mode must be replace, add, or subtract"}
	var undo_state := _begin_selection_undo()
	_prepare_selection(project, mode)
	var selected := _fill_polygon(project, points, mode)
	_commit_selection_undo(action_name, undo_state)
	var bounds: Dictionary = host._selection_bounds(project)
	bounds["mode"] = mode
	bounds["filled_pixels"] = selected
	return {"success": true, "data": bounds}


func cmd_select_polygon(params: Dictionary) -> Dictionary:
	return _select_from_points(params, 3, "Select Polygon")


func cmd_select_lasso(params: Dictionary) -> Dictionary:
	return _select_from_points(params, 3, "Select Lasso")


func cmd_select_ellipse(params: Dictionary) -> Dictionary:
	var project = _api().project.current_project
	if project == null:
		return {"success": false, "error": "No active project"}
	var x: int = int(params.get("x", 0))
	var y: int = int(params.get("y", 0))
	var width: int = int(params.get("width", 1))
	var height: int = int(params.get("height", 1))
	if width <= 0 or height <= 0:
		return {"success": false, "error": "width and height must be positive"}
	var mode: String = str(params.get("mode", "replace")).strip_edges().to_lower()
	if mode not in ["replace", "add", "subtract"]:
		return {"success": false, "error": "mode must be replace, add, or subtract"}
	var undo_state := _begin_selection_undo()
	_prepare_selection(project, mode)
	var cx := float(x) + float(width) * 0.5
	var cy := float(y) + float(height) * 0.5
	var rx := maxf(float(width) * 0.5, 0.5)
	var ry := maxf(float(height) * 0.5, 0.5)
	var selected := 0
	for py in range(y, y + height):
		for px in range(x, x + width):
			var nx := (float(px) + 0.5 - cx) / rx
			var ny := (float(py) + 0.5 - cy) / ry
			if nx * nx + ny * ny <= 1.0:
				_apply_mode_pixel(project, px, py, mode)
				selected += 1
	_commit_selection_undo("Select Ellipse", undo_state)
	var bounds: Dictionary = host._selection_bounds(project)
	bounds["mode"] = mode
	bounds["filled_pixels"] = selected
	return {"success": true, "data": bounds}


func _morph_selection(params: Dictionary, expand: bool) -> Dictionary:
	var project = _api().project.current_project
	if project == null:
		return {"success": false, "error": "No active project"}
	if project.has_method("selection_map_changed"):
		project.selection_map_changed()
	var bounds: Dictionary = host._selection_bounds(project)
	if not bool(bounds.get("has_selection", false)):
		return {"success": false, "error": "No active selection"}
	var width: int = maxi(1, int(params.get("width", 1)))
	var brush: int = int(params.get("brush", 1))
	var undo_state := _begin_selection_undo()
	_ensure_selection_map(project)
	if expand and project.selection_map.has_method("expand"):
		project.selection_map.expand(width, brush)
	elif (not expand) and project.selection_map.has_method("shrink"):
		project.selection_map.shrink(width, brush)
	else:
		_fallback_morph(project, width, expand)
	_commit_selection_undo("Expand Selection" if expand else "Contract Selection", undo_state)
	return {"success": true, "data": host._selection_bounds(project)}


func _fallback_morph(project, width: int, expand: bool) -> void:
	var src: Image = project.selection_map.duplicate()
	var w := int(project.size.x)
	var h := int(project.size.y)
	var selected: Array[Vector2i] = []
	for y in range(h):
		for x in range(w):
			if src.get_pixel(x, y).a > 0.1:
				selected.append(Vector2i(x, y))
	if expand:
		project.selection_map.clear()
		for p in selected:
			for oy in range(-width, width + 1):
				for ox in range(-width, width + 1):
					if ox * ox + oy * oy > width * width:
						continue
					var nx := p.x + ox
					var ny := p.y + oy
					if nx >= 0 and ny >= 0 and nx < w and ny < h:
						project.selection_map.set_pixel(nx, ny, Color(1, 1, 1, 1))
	else:
		for p in selected:
			var keep := true
			for oy in range(-width, width + 1):
				for ox in range(-width, width + 1):
					if ox * ox + oy * oy > width * width:
						continue
					var nx := p.x + ox
					var ny := p.y + oy
					if nx < 0 or ny < 0 or nx >= w or ny >= h or src.get_pixel(nx, ny).a <= 0.1:
						keep = false
						break
				if not keep:
					break
			if not keep:
				project.selection_map.set_pixel(p.x, p.y, Color(0, 0, 0, 0))


func cmd_expand_selection(params: Dictionary) -> Dictionary:
	return _morph_selection(params, true)


func cmd_contract_selection(params: Dictionary) -> Dictionary:
	return _morph_selection(params, false)


func cmd_get_cel_offset(params: Dictionary) -> Dictionary:
	var result: Dictionary = host._cmd_get_cel(params)
	if not result.get("success", false):
		return result
	var data: Dictionary = result.get("data", {})
	return {
		"success": true,
		"data": {
			"frame": data.get("frame", 0),
			"layer": data.get("layer", 0),
			"layer_id": data.get("layer_id", ""),
			"offset": data.get("offset", [0, 0]),
		}
	}


func cmd_get_cel_image_size(params: Dictionary) -> Dictionary:
	var result: Dictionary = host._cmd_get_cel(params)
	if not result.get("success", false):
		return result
	var data: Dictionary = result.get("data", {})
	return {
		"success": true,
		"data": {
			"frame": data.get("frame", 0),
			"layer": data.get("layer", 0),
			"layer_id": data.get("layer_id", ""),
			"image_size": data.get("image_size", [0, 0]),
			"offset": data.get("offset", [0, 0]),
		}
	}


func cmd_set_cel_offset(params: Dictionary) -> Dictionary:
	var project = _api().project.current_project
	if project == null:
		return {"success": false, "error": "No active project"}
	var target: Dictionary = host._resolve_cel_target(params, project)
	if target.error != "":
		return {"success": false, "error": target.error}
	var lock_err: String = host._check_layer_unlocked(project, target.layer, params)
	if lock_err != "":
		return {"success": false, "error": lock_err}
	var cel = target.cel
	if not cel.has_method("change_offset"):
		return {"success": false, "error": "This Pixelorama build does not support compact cel offsets"}
	var has_offset_array: bool = params.has("offset") and params["offset"] is Array and params["offset"].size() >= 2
	var has_xy: bool = (params.has("x") or params.has("offset_x")) and (params.has("y") or params.has("offset_y"))
	if not has_offset_array and not has_xy:
		return {"success": false, "error": "set_cel_offset requires offset [x, y] or both x and y"}
	var ox := int(params.get("x", params.get("offset_x", 0)))
	var oy := int(params.get("y", params.get("offset_y", 0)))
	if has_offset_array:
		ox = int(params["offset"][0])
		oy = int(params["offset"][1])
	var new_offset := Vector2i(ox, oy)
	var old_offset: Vector2i = host._get_cel_offset(cel)
	var ur = project.undo_redo
	if ur:
		ur.create_action("Set Cel Offset")
		ur.add_do_method(cel.change_offset.bind(new_offset))
		ur.add_undo_method(cel.change_offset.bind(old_offset))
		ur.commit_action()
	else:
		cel.change_offset(new_offset)
	host._refresh_canvas_full()
	return {
		"success": true,
		"data": {
			"frame": target.frame,
			"layer": target.layer,
			"offset": [new_offset.x, new_offset.y],
			"previous_offset": [old_offset.x, old_offset.y],
		}
	}


func cmd_enable_indexed_mode(_params: Dictionary) -> Dictionary:
	return host._cmd_set_color_mode({"mode": "indexed"})


func cmd_set_indexed_palette(params: Dictionary) -> Dictionary:
	var project = _api().project.current_project
	if project == null:
		return {"success": false, "error": "No active project"}
	var mode_result: Dictionary = host._cmd_set_color_mode({"mode": "indexed"})
	if not mode_result.get("success", false):
		return mode_result
	var name: String = str(params.get("name", params.get("palette", ""))).strip_edges()
	if name != "":
		var switched: Dictionary = host._cmd_switch_palette({"name": name})
		if not switched.get("success", false):
			if params.has("colors"):
				var created: Dictionary = host._cmd_create_palette({
					"name": name,
					"colors": params.get("colors", []),
					"is_global": bool(params.get("is_global", false)),
				})
				if not created.get("success", false):
					return created
			else:
				return switched
	if bool(params.get("remap", false)):
		var remap_params := {}
		if name != "":
			remap_params["palette"] = name
		var remapped: Dictionary = host._cmd_remap_to_palette(remap_params)
		if not remapped.get("success", false):
			return remapped
	return cmd_get_indexed_info({})


func cmd_move_selection(params: Dictionary) -> Dictionary:
	var project = _api().project.current_project
	if project == null:
		return {"success": false, "error": "No active project"}
	if project.has_method("selection_map_changed"):
		project.selection_map_changed()
	var bounds: Dictionary = host._selection_bounds(project)
	if not bool(bounds.get("has_selection", false)):
		return {"success": false, "error": "No active selection"}
	var dx: int = int(params.get("dx", params.get("x", 0)))
	var dy: int = int(params.get("dy", params.get("y", 0)))
	var undo_state := _begin_selection_undo()
	_ensure_selection_map(project)
	var src: Image = project.selection_map.duplicate()
	project.selection_map.clear()
	var w := int(project.size.x)
	var h := int(project.size.y)
	for y in range(h):
		for x in range(w):
			if src.get_pixel(x, y).a > 0.1:
				var nx := x + dx
				var ny := y + dy
				if nx >= 0 and ny >= 0 and nx < w and ny < h:
					project.selection_map.set_pixel(nx, ny, Color(1, 1, 1, 1))
	_commit_selection_undo("Move Selection", undo_state)
	return {"success": true, "data": host._selection_bounds(project)}


func cmd_border_selection(params: Dictionary) -> Dictionary:
	var project = _api().project.current_project
	if project == null:
		return {"success": false, "error": "No active project"}
	if project.has_method("selection_map_changed"):
		project.selection_map_changed()
	var bounds: Dictionary = host._selection_bounds(project)
	if not bool(bounds.get("has_selection", false)):
		return {"success": false, "error": "No active selection"}
	var width: int = maxi(1, int(params.get("width", 1)))
	var brush: int = int(params.get("brush", 1))
	var undo_state := _begin_selection_undo()
	_ensure_selection_map(project)
	if project.selection_map.has_method("border"):
		project.selection_map.border(width, brush)
	else:
		var original: Image = project.selection_map.duplicate()
		_fallback_morph(project, width, false)
		var shrunk: Image = project.selection_map.duplicate()
		project.selection_map.copy_from(original)
		var w := int(project.size.x)
		var h := int(project.size.y)
		for y in range(h):
			for x in range(w):
				var on_outer: bool = original.get_pixel(x, y).a > 0.1
				var on_inner: bool = shrunk.get_pixel(x, y).a > 0.1
				project.selection_map.set_pixel(x, y, Color(1, 1, 1, 1) if on_outer and not on_inner else Color(0, 0, 0, 0))
	_commit_selection_undo("Border Selection", undo_state)
	return {"success": true, "data": host._selection_bounds(project)}


func cmd_get_indexed_info(_params: Dictionary) -> Dictionary:
	var project = _api().project.current_project
	if project == null:
		return {"success": false, "error": "No active project"}
	var indexed := false
	if project.has_method("is_indexed"):
		indexed = bool(project.is_indexed())
	elif "color_mode" in project:
		indexed = int(project.color_mode) == -1
	var palettes_autoload = _api().palette.autoload()
	var palette_name := ""
	var color_count := 0
	if palettes_autoload != null and palettes_autoload.current_palette != null:
		palette_name = str(palettes_autoload.current_palette.name)
		color_count = palettes_autoload.current_palette.colors.size()
	return {
		"success": true,
		"data": {
			"is_indexed": indexed,
			"mode": "indexed" if indexed else "rgba",
			"palette_name": palette_name,
			"color_count": color_count,
		}
	}
