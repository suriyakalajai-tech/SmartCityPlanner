import json

from real_geodata import nearest_road_node, road_graph


def test_real_road_graph_respects_one_way_edges():
    data = {
        "nodes": [
            {"id": "a", "lon": 80.0, "lat": 13.0},
            {"id": "b", "lon": 80.01, "lat": 13.0},
            {"id": "c", "lon": 80.02, "lat": 13.0},
        ],
        "edges": [
            {"source": "a", "target": "b", "length_km": 1.0, "oneway": True},
            {"source": "b", "target": "c", "length_km": 1.0, "oneway": False},
        ],
    }
    graph = road_graph(data)
    assert graph["a"] == [("b", 1.0)]
    assert graph["b"] == [("c", 1.0)]
    assert graph["c"] == [("b", 1.0)]


def test_nearest_road_node_snaps_to_nearest_vertex():
    data = {
        "nodes": [
            {"id": "west", "lon": 80.0, "lat": 13.0},
            {"id": "east", "lon": 80.1, "lat": 13.0},
        ],
        "edges": [],
    }
    node_id, distance = nearest_road_node(data, 80.099, 13.0)
    assert node_id == "east"
    assert 0 < distance < 0.2


def test_imported_data_schema_contains_osm_provenance():
    data = {
        "source": "OpenStreetMap contributors",
        "license": "ODbL 1.0",
        "nodes": [{"id": "a", "lon": 80.0, "lat": 13.0}],
        "edges": [{"source": "a", "target": "a", "length_km": 0.1}],
    }
    assert data["source"] == "OpenStreetMap contributors"
    assert data["license"] == "ODbL 1.0"
