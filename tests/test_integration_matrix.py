"""Cross-module integration matrix for all supported utility combinations and geography."""
from itertools import combinations

import pytest

from app import app, NODES, FACILITIES, ROAD_PAIRS
from simulation_data import UTILITY_COSTS


@pytest.fixture()
def client():
    return app.test_client()


@pytest.mark.parametrize("utility", sorted(UTILITY_COSTS))
def test_each_utility_optimization_is_consistent(client, utility):
    payload = client.post("/api/optimization", json={"utility": utility})
    assert payload.status_code == 200
    result = payload.get_json()
    assert result["baseline_edges"] == len(ROAD_PAIRS)
    assert result["selected_edges"] == len(result["selected"])
    assert result["optimized_cost_units"] <= result["baseline_cost_units"]
    assert result["component_count"] >= 1
    assert result["selected_edges"] == len(NODES) - result["component_count"]
    assert result["is_spanning_tree"] == (result["component_count"] == 1)


@pytest.mark.parametrize("utilities", [
    list(pair) for pair in combinations(sorted(UTILITY_COSTS), 2)
] + [sorted(UTILITY_COSTS)])
def test_conflict_scan_for_every_network_combination(client, utilities):
    response = client.post("/api/conflicts", json={
        "clearance": 1.5, "utilities": utilities
    })
    assert response.status_code == 200
    result = response.get_json()
    assert result["candidate_segments"] == len(ROAD_PAIRS) * len(utilities)
    assert result["conflict_count"] == len(result["conflicts"])
    for conflict in result["conflicts"]:
        assert conflict["utility_a"] in utilities
        assert conflict["utility_b"] in utilities
        assert conflict["utility_a"] != conflict["utility_b"]
        assert 0 <= conflict["distance_m"] <= 1.5
        assert len(conflict["coordinates_a"]) == 2
        assert len(conflict["coordinates_b"]) == 2


@pytest.mark.parametrize("utility", sorted(UTILITY_COSTS))
@pytest.mark.parametrize("source,sink", [
    ("Thiruvottiyur", "Mamallapuram"),
    ("Tiruttani", "Chengalpattu"),
    ("Ponneri", "Tambaram"),
])
def test_resilience_for_cross_metropolitan_pairs(client, utility, source, sink):
    edge_count = len(ROAD_PAIRS)
    failed_edge = "U" + str(max(1, edge_count // 2))
    response = client.post("/api/resilience", json={
        "utility": utility, "source": source, "sink": sink,
        "failed_edge": failed_edge,
    })
    assert response.status_code == 200
    result = response.get_json()
    assert result["flow_before"] >= result["flow_after"] >= 0
    assert result["flow_reduction"] == pytest.approx(
        result["flow_before"] - result["flow_after"]
    )
    assert result["component_count"] >= 1
    assert len(result["failed_edge_coordinates"]) == 1


def test_accessibility_all_named_localities_reach_all_facility_records(client):
    origins = [node["id"] for node in NODES if node.get("core")]
    failures = []
    for origin in origins:
        for facility in FACILITIES:
            response = client.post("/api/accessibility", json={
                "origin": origin, "facility": facility["id"]
            })
            if response.status_code != 200:
                failures.append((origin, facility["id"], response.status_code,
                                 response.get_json().get("error")))
                continue
            result = response.get_json()
            assert result["shortest"]["path"][0] == origin
            assert result["shortest"]["path"][-1] == facility["locality"]
            assert result["shortest"]["distance"] >= 0
            assert result["route_coordinates"]
    assert not failures, f"Unreachable locality/facility combinations: {failures[:20]}"


def test_map_dataset_has_unique_ids_and_valid_geographic_values(client):
    payload = client.get("/api/map")
    assert payload.status_code == 200
    data = payload.get_json()
    ids = [node["id"] for node in data["nodes"]]
    assert len(ids) == len(set(ids))
    assert all(-90 <= node["lat"] <= 90 and -180 <= node["lon"] <= 180
               for node in data["nodes"])
    assert all(edge["source"] in set(ids) and edge["target"] in set(ids)
               for edge in data["roads"])
    assert all(facility["locality"] in set(ids) for facility in data["facilities"])


def test_conflict_validation_rejects_incomplete_or_invalid_inputs(client):
    assert client.post("/api/conflicts", json={
        "clearance": 1.5, "utilities": ["Water"]
    }).status_code == 400
    assert client.post("/api/conflicts", json={
        "clearance": 0, "utilities": ["Water", "Electricity"]
    }).status_code == 400
    assert client.post("/api/conflicts", json={
        "clearance": "not-a-number", "utilities": ["Water", "Electricity"]
    }).status_code == 400
    assert client.post("/api/conflicts", json={
        "clearance": 1.5, "utilities": ["Water", "Gas"]
    }).status_code == 400
