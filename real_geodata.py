"""Read-only loader for the pre-imported real Chennai metropolitan road network."""
import json
from pathlib import Path

DATA_FILE = Path(__file__).resolve().parent / "static" / "data" / "cma_osm_network.json"


def load_real_geodata():
    if not DATA_FILE.exists():
        return None
    try:
        data = json.loads(DATA_FILE.read_text(encoding="utf-8"))
        nodes, edges = data.get("nodes"), data.get("edges")
        if not isinstance(nodes, list) or not isinstance(edges, list) or not nodes or not edges:
            return None
        if len(nodes) < 100 or len(edges) < 100:
            return None
        return data
    except (OSError, ValueError, TypeError):
        return None


def nearest_road_node(network, lon, lat):
    """Return the nearest imported road vertex using a local equirectangular distance."""
    best_id, best_d2 = None, float("inf")
    cos_lat = 0.974
    for node in network["nodes"]:
        dx = (node["lon"] - lon) * cos_lat
        dy = node["lat"] - lat
        d2 = dx * dx + dy * dy
        if d2 < best_d2:
            best_id, best_d2 = node["id"], d2
    return best_id, (best_d2 ** 0.5) * 111.32


def road_graph(network):
    graph = {n["id"]: [] for n in network["nodes"]}
    for edge in network["edges"]:
        a, b, weight = edge["source"], edge["target"], float(edge["length_km"])
        graph[a].append((b, weight))
        if not edge.get("oneway"):
            graph[b].append((a, weight))
    return graph
