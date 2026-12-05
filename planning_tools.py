"""Integrated planning tools: spatial queries, service coverage, historical flood screening and saved scenarios."""
import gzip
import json
import math
import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

from flask import Blueprint, jsonify, render_template, request

from database import DB_PATH, save_analysis
from simulation_data import NODES, FACILITIES

planning = Blueprint("planning", __name__)

DATA_FILE = Path(__file__).resolve().parent / "static" / "data" / "demo_layers.json.gz"


def _db():
    db = sqlite3.connect(DB_PATH)
    db.row_factory = sqlite3.Row
    db.execute("""CREATE TABLE IF NOT EXISTS planning_scenarios (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        config_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    )""")
    return db


def _load_layers():
    try:
        with gzip.open(DATA_FILE, "rt", encoding="utf-8") as handle:
            payload = json.load(handle)
        return payload.get("layers", {}) if isinstance(payload, dict) else {}
    except (OSError, EOFError, ValueError):
        return {}


def _haversine(lat1, lon1, lat2, lon2):
    rad = math.pi / 180
    dlat, dlon = (lat2-lat1)*rad, (lon2-lon1)*rad
    a = math.sin(dlat/2)**2 + math.cos(lat1*rad)*math.cos(lat2*rad)*math.sin(dlon/2)**2
    return 6371 * 2 * math.atan2(math.sqrt(a), math.sqrt(max(0, 1-a)))


def _point(geometry):
    if not isinstance(geometry, dict):
        return None
    kind, coords = geometry.get("type"), geometry.get("coordinates")
    try:
        if kind == "Point":
            lon, lat = coords[:2]
        elif kind == "MultiPoint":
            lon = sum(p[0] for p in coords)/len(coords); lat = sum(p[1] for p in coords)/len(coords)
        elif kind in ("LineString", "MultiLineString", "Polygon", "MultiPolygon"):
            from shapely.geometry import shape
            centre = shape(geometry).representative_point()
            lon, lat = centre.x, centre.y
        else:
            return None
        if not (-180 <= float(lon) <= 180 and -90 <= float(lat) <= 90):
            return None
        return float(lat), float(lon)
    except (TypeError, ValueError, IndexError, ZeroDivisionError):
        return None


def _feature_record(layer_name, feature, index):
    props = feature.get("properties") or {}
    geometry = feature.get("geometry") or {}
    point = _point(geometry)
    if not point:
        return None
    name = next((props.get(k) for k in ("name", "ref", "wbname", "rivname", "route_name", "Stop Name", "ward", "id", "feature_id") if props.get(k) not in (None, "")), f"{layer_name} feature {index+1}")
    return {
        "id": str(props.get("id") or props.get("osm_id") or f"{layer_name}-{index+1}"),
        "name": str(name), "layer": layer_name, "lat": point[0], "lon": point[1],
        "geometry_type": geometry.get("type", "Unknown"), "properties": props,
        "classification": feature.get("classification") or props.get("classification") or "Supplied sample; see dataset metadata",
        "source": feature.get("source") or props.get("source") or "Bundled GIS showcase"
    }


@planning.get("/planning-tools")
def planning_tools_page():
    localities = [n for n in NODES if n.get("core")]
    categories = sorted({f["category"] for f in FACILITIES})
    return render_template("planning_tools.html", page="planning-tools", localities=localities, categories=categories)


@planning.get("/api/planning/scenarios")
def scenarios_list():
    with _db() as db:
        rows = db.execute("SELECT * FROM planning_scenarios ORDER BY updated_at DESC").fetchall()
    return jsonify({"scenarios": [
        {"id": r["id"], "name": r["name"], "config": json.loads(r["config_json"]),
         "created_at": r["created_at"], "updated_at": r["updated_at"]} for r in rows
    ], "storage_note": "Stored in the application's SQLite database. On the current free Render configuration, this database is temporary and can reset after replacement or redeploy."})


@planning.post("/api/planning/scenarios")
def scenarios_save():
    data = request.get_json(silent=True) or {}
    name = str(data.get("name") or "Untitled planning scenario").strip()[:100]
    config = data.get("config") or {}
    if not isinstance(config, dict):
        return jsonify({"error": "Scenario configuration must be an object."}), 400
    now = datetime.now(timezone.utc).isoformat()
    with _db() as db:
        cur = db.execute("INSERT INTO planning_scenarios(name,config_json,created_at,updated_at) VALUES(?,?,?,?)",
                         (name, json.dumps(config, ensure_ascii=False), now, now))
        scenario_id = cur.lastrowid
    return jsonify({"id": scenario_id, "name": name, "config": config, "created_at": now, "updated_at": now}), 201


@planning.delete("/api/planning/scenarios/<int:scenario_id>")
def scenarios_delete(scenario_id):
    with _db() as db:
        cur = db.execute("DELETE FROM planning_scenarios WHERE id=?", (scenario_id,))
    if not cur.rowcount:
        return jsonify({"error": "Scenario not found."}), 404
    return jsonify({"deleted": scenario_id})


@planning.post("/api/planning/spatial-query")
def spatial_query():
    data = request.get_json(silent=True) or {}
    try:
        lat, lon = float(data["lat"]), float(data["lon"])
        radius = float(data.get("radius_km", 2))
    except (KeyError, TypeError, ValueError):
        return jsonify({"error": "Provide valid latitude, longitude and radius."}), 400
    if not (-90 <= lat <= 90 and -180 <= lon <= 180 and 0.1 <= radius <= 25):
        return jsonify({"error": "Coordinates or radius are outside supported limits (radius 0.1–25 km)."}), 400
    selected = set(data.get("layers") or [])
    layers = _load_layers()
    records = []
    for layer_name, layer in layers.items():
        if selected and layer_name not in selected:
            continue
        for index, feature in enumerate(layer.get("features") or []):
            record = _feature_record(layer_name, feature, index)
            if record:
                distance = _haversine(lat, lon, record["lat"], record["lon"])
                if distance <= radius:
                    record["distance_km"] = round(distance, 3)
                    records.append(record)
    for facility in FACILITIES:
        distance = _haversine(lat, lon, facility["lat"], facility["lon"])
        if distance <= radius and (not selected or "demo_facilities" in selected):
            records.append({"id": facility["id"], "name": facility["name"], "layer": "demo_facilities",
                "lat": facility["lat"], "lon": facility["lon"], "geometry_type": "Point",
                "properties": {"category": facility["category"], "locality": facility["locality"]},
                "classification": "Simulated", "source": "simulation_data.py", "distance_km": round(distance, 3)})
    records.sort(key=lambda x: x["distance_km"])
    result = {"centre": {"lat": lat, "lon": lon}, "radius_km": radius,
              "count": len(records), "features": records[:250],
              "method": "Haversine distance to point or representative point of supplied geometry",
              "note": "Line and polygon distances use a representative point, not exact nearest-edge geometry. Results are exploratory screening, not a cadastral spatial predicate."}
    return jsonify(result)


@planning.post("/api/planning/facility-coverage")
def facility_coverage():
    data = request.get_json(silent=True) or {}
    category = str(data.get("category") or "Hospital")
    try:
        threshold = float(data.get("threshold_km", 5))
    except (TypeError, ValueError):
        return jsonify({"error": "Coverage threshold must be numeric."}), 400
    if not 0.5 <= threshold <= 30:
        return jsonify({"error": "Coverage threshold must be between 0.5 and 30 km."}), 400
    available = [f for f in FACILITIES if category == "All" or f["category"] == category]
    if not available:
        return jsonify({"error": "No facilities match this category in the demonstration dataset."}), 404
    rows = []
    for node in NODES:
        if not node.get("core"):
            continue
        distances = sorted(((_haversine(node["lat"], node["lon"], f["lat"], f["lon"]), f) for f in available), key=lambda item: item[0])
        distance, nearest = distances[0]
        rows.append({"locality": node["id"], "lat": node["lat"], "lon": node["lon"],
                     "nearest_facility": nearest["name"], "distance_km": round(distance, 2),
                     "within_threshold": distance <= threshold})
    underserved = [r for r in rows if not r["within_threshold"]]
    return jsonify({"category": category, "threshold_km": threshold, "locality_count": len(rows),
        "covered_count": len(rows)-len(underserved), "underserved_count": len(underserved),
        "coverage_percent": round((len(rows)-len(underserved))/len(rows)*100, 1) if rows else 0,
        "localities": rows, "underserved": underserved,
        "method": "Straight-line Haversine proximity from approximate locality anchors to illustrative facility points",
        "note": "This is not road-network travel distance, population-weighted coverage or a verified public-service directory. Facility locations are simulated."})


@planning.post("/api/planning/flood-exposure")
def flood_exposure():
    data = request.get_json(silent=True) or {}
    try:
        threshold = float(data.get("buffer_km", 0.5))
    except (TypeError, ValueError):
        return jsonify({"error": "Exposure buffer must be numeric."}), 400
    if not 0.1 <= threshold <= 5:
        return jsonify({"error": "Exposure buffer must be between 0.1 and 5 km."}), 400
    layers = _load_layers()
    flood_layer = layers.get("flood_risk") or {}
    flood_points = []
    for i, feature in enumerate(flood_layer.get("features") or []):
        record = _feature_record("flood_risk", feature, i)
        if record:
            flood_points.append(record)
    if not flood_points:
        return jsonify({"error": "No historical flood-risk records are available in the bundled dataset."}), 503
    exposed = []
    for layer_name in ("buildings", "facilities"):
        layer = layers.get(layer_name) or {}
        for i, feature in enumerate(layer.get("features") or []):
            record = _feature_record(layer_name, feature, i)
            if not record:
                continue
            nearest = min(((_haversine(record["lat"], record["lon"], p["lat"], p["lon"]), p) for p in flood_points), key=lambda item: item[0])
            if nearest[0] <= threshold:
                exposed.append({"feature": record["name"], "layer": layer_name,
                    "distance_km": round(nearest[0], 3), "nearest_record": nearest[1]["name"],
                    "classification": record["classification"]})
    result = {"buffer_km": threshold, "historical_records": len(flood_points),
        "screened_features": sum(len((layers.get(k) or {}).get("features") or []) for k in ("buildings", "facilities")),
        "potential_exposure_count": len(exposed), "exposed_features": exposed[:500],
        "method": "Proximity screening against supplied historical flood-risk points using a Haversine distance threshold",
        "note": "Historical exposure screening only. This is not a live flood forecast, hydraulic inundation model, water-depth estimate or proof of damage. Building/facility geometry and source coverage may be sampled."}
    analysis_id = save_analysis("Flood exposure", "Historical flood exposure screening", data, result)
    result["analysis_id"] = analysis_id
    return jsonify(result)


@planning.post("/api/planning/feature-scenario")
def feature_to_scenario():
    data = request.get_json(silent=True) or {}
    feature = data.get("feature") or {}
    if not isinstance(feature, dict) or not feature.get("name"):
        return jsonify({"error": "A selected feature with a name is required."}), 400
    config = {"selected_feature": feature, "intent": "Feature added from the geographic explorer"}
    now = datetime.now(timezone.utc).isoformat()
    name = ("Explore: " + str(feature["name"]))[:100]
    with _db() as db:
        cur = db.execute("INSERT INTO planning_scenarios(name,config_json,created_at,updated_at) VALUES(?,?,?,?)",
                         (name, json.dumps(config, ensure_ascii=False), now, now))
        scenario_id = cur.lastrowid
    return jsonify({"id": scenario_id, "name": name, "config": config, "created_at": now}), 201
