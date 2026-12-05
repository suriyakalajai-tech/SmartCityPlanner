#!/usr/bin/env python3
"""One-time OpenStreetMap road-network import clipped to an authoritative CMA boundary.

Usage:
  python tools/import_osm.py path/to/expanded_cma_boundary.geojson

The boundary must be a GeoJSON Polygon/MultiPolygon for the expanded 5,904 km²
CMA. This script deliberately refuses to substitute a rectangular bounding box
or the older 1,189 km² CMA boundary.
"""
import json
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

from shapely.geometry import LineString, shape, mapping
from shapely.prepared import prep

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "static" / "data"
OVERPASS = "https://ovp.dresel.systems/api-as/interpreter"
USER_AGENT = "SmartCityPlanner/1.0 (academic Chennai metropolitan GIS project)"
HIGHWAYS = {
    "motorway", "motorway_link", "trunk", "trunk_link", "primary",
    "primary_link", "secondary", "secondary_link", "tertiary",
    "tertiary_link", "unclassified", "residential", "living_street",
    "service"
}


def load_boundary(path):
    raw = json.loads(Path(path).read_text(encoding="utf-8"))
    if raw.get("type") == "FeatureCollection":
        geoms = [shape(f["geometry"]) for f in raw.get("features", []) if f.get("geometry")]
        from shapely.ops import unary_union
        polygon = unary_union(geoms)
    elif raw.get("type") == "Feature":
        polygon = shape(raw["geometry"])
    else:
        polygon = shape(raw)
    if polygon.geom_type not in ("Polygon", "MultiPolygon") or polygon.is_empty or not polygon.is_valid:
        raise ValueError("Boundary must be a valid GeoJSON Polygon or MultiPolygon.")
    area_km2 = polygon.area * 111.0 * 111.0
    if not 4500 <= area_km2 <= 7500:
        raise ValueError(
            f"Boundary area is approximately {area_km2:.0f} km², not the expanded CMA "
            "(expected roughly 5,904 km²). Refusing to import the wrong boundary."
        )
    return polygon, raw


def query_overpass(bounds):
    minx, miny, maxx, maxy = bounds
    query = f"""[out:json][timeout:240];
(
  way[highway~"^(motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|unclassified|residential|living_street|service)$"]({miny},{minx},{maxy},{maxx});
);
out body geom;"""
    request = urllib.request.Request(
        OVERPASS,
        data=urllib.parse.urlencode({"data": query}).encode(),
        headers={"User-Agent": USER_AGENT, "Content-Type": "application/x-www-form-urlencoded"}
    )
    with urllib.request.urlopen(request, timeout=300) as response:
        return json.loads(response.read().decode("utf-8"))


def main():
    if len(sys.argv) != 2:
        raise SystemExit("Pass the official expanded CMA boundary GeoJSON as the only argument.")
    polygon, boundary_raw = load_boundary(sys.argv[1])
    prepared = prep(polygon)
    print("Requesting mapped road geometry within the expanded CMA boundary…")
    data = query_overpass(polygon.bounds)
    ways = data.get("elements", [])
    nodes, edges, features = {}, [], []
    seen = set()
    for way in ways:
        tags = way.get("tags", {})
        highway = tags.get("highway")
        if highway not in HIGHWAYS:
            continue
        geom = way.get("geometry", [])
        refs = way.get("nodes", [])
        if len(geom) < 2 or len(refs) != len(geom):
            continue
        coords = [(p["lon"], p["lat"]) for p in geom]
        line = LineString(coords)
        if line.is_empty or not prepared.intersects(line):
            continue
        clipped = line.intersection(polygon)
        if clipped.is_empty:
            continue
        segments = []
        for part in ([clipped] if clipped.geom_type == "LineString" else
                     list(clipped.geoms) if clipped.geom_type == "MultiLineString" else []):
            if len(part.coords) >= 2:
                segments.append(list(part.coords))
        for segment in segments:
            for lon, lat in segment:
                # Keep a stable coordinate-key node when the clipped line has no OSM ref.
                key = f"{lon:.7f},{lat:.7f}"
                nodes[key] = {"id": key, "lon": lon, "lat": lat}
            for a, b in zip(segment, segment[1:]):
                ka, kb = f"{a[0]:.7f},{a[1]:.7f}", f"{b[0]:.7f},{b[1]:.7f}"
                if ka == kb:
                    continue
                pair = tuple(sorted((ka, kb)))
                if pair in seen:
                    continue
                seen.add(pair)
                dx = (b[0] - a[0]) * 111.32 * 0.974
                dy = (b[1] - a[1]) * 111.32
                length_km = (dx * dx + dy * dy) ** 0.5
                if length_km <= 0:
                    continue
                edges.append({
                    "source": ka, "target": kb, "length_km": round(length_km, 5),
                    "highway": highway, "name": tags.get("name", ""),
                    "oneway": tags.get("oneway") in ("yes", "1", "true")
                })
        features.append({
            "type": "Feature",
            "properties": {"osm_way_id": way.get("id"), "highway": highway,
                           "name": tags.get("name", ""), "ref": tags.get("ref", "")},
            "geometry": mapping(line.intersection(polygon))
        })
    if len(nodes) < 100 or len(edges) < 100:
        raise RuntimeError(f"Import returned too little usable road data ({len(nodes)} nodes, {len(edges)} edges).")
    OUT.mkdir(parents=True, exist_ok=True)
    payload = {
        "source": "OpenStreetMap contributors",
        "license": "ODbL 1.0",
        "imported_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "boundary_area_reference_km2": 5904,
        "node_count": len(nodes), "edge_count": len(edges),
        "nodes": list(nodes.values()), "edges": edges,
        "road_features": {"type": "FeatureCollection", "features": features}
    }
    (OUT / "cma_osm_network.json").write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    (OUT / "cma_boundary.geojson").write_text(json.dumps(boundary_raw, separators=(",", ":")), encoding="utf-8")
    print(f"Imported {len(nodes):,} road nodes and {len(edges):,} road segments.")
    print(f"Saved to {OUT / 'cma_osm_network.json'}")


if __name__ == "__main__":
    main()
