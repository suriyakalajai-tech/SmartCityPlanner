from shapely.geometry import LineString, Point

from spatial_analysis import detect_line_conflicts


def segment(kind, coords, edge_id):
    return {"kind": kind, "edge": {"id": edge_id}, "geometry": LineString(coords)}


def test_detects_nearby_parallel_segments_with_disjoint_envelopes():
    result = detect_line_conflicts([
        segment("Water", [(0, 0), (20, 0)], "W1"),
        segment("Electricity", [(0, 1), (20, 1)], "E1"),
    ], 1.5)
    assert len(result) == 1
    assert result[0]["type"] == "Clearance below threshold"
    assert result[0]["distance_m"] == 1.0


def test_detects_crossing_segments():
    result = detect_line_conflicts([
        segment("Water", [(0, 0), (10, 10)], "W1"),
        segment("Drainage", [(0, 10), (10, 0)], "D1"),
    ], 1.5)
    assert len(result) == 1
    assert result[0]["type"] == "Crossing / overlap"
    assert result[0]["distance_m"] == 0


def test_detects_overlapping_geometries():
    result = detect_line_conflicts([
        segment("Water", [(0, 0), (10, 0)], "W1"),
        segment("Electricity", [(4, 0), (14, 0)], "E1"),
    ], 1.5)
    assert len(result) == 1
    assert result[0]["type"] == "Crossing / overlap"


def test_ignores_segments_outside_clearance_and_same_utility():
    result = detect_line_conflicts([
        segment("Water", [(0, 0), (10, 0)], "W1"),
        segment("Water", [(0, 0.5), (10, 0.5)], "W2"),
        segment("Electricity", [(0, 5), (10, 5)], "E1"),
    ], 1.5)
    assert result == []


def test_result_indices_refer_to_original_segments_when_invalid_geometry_is_skipped():
    result = detect_line_conflicts([
        {"kind": "Ignore", "edge": {"id": "P0"}, "geometry": Point(1, 1)},
        segment("Water", [(0, 0), (10, 0)], "W1"),
        segment("Electricity", [(0, 1), (10, 1)], "E1"),
    ], 1.5)
    assert len(result) == 1
    assert result[0]["index_a"] == 1
    assert result[0]["index_b"] == 2
