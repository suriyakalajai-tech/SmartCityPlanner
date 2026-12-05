"""Metric spatial conflict screening for projected line geometries.

All input geometries must already be in a projected CRS whose units are metres.
The caller is responsible for transforming geographic coordinates first.
"""
from math import isfinite

from shapely.strtree import STRtree


def detect_line_conflicts(segments, clearance_m):
    """Return cross-utility line conflicts, including close parallel segments.

    Result indices always refer to the original input list, even when invalid or
    degenerate geometries are skipped. This keeps result metadata aligned with
    the caller's segment records.
    """
    clearance = float(clearance_m)
    if not isfinite(clearance) or clearance < 0:
        raise ValueError("clearance_m must be a finite non-negative number")

    valid = []
    for original_index, segment in enumerate(segments):
        geometry = segment.get("geometry")
        if geometry is None or geometry.is_empty or not geometry.is_valid:
            continue
        if geometry.geom_type not in ("LineString", "MultiLineString") or geometry.length <= 0:
            continue
        valid.append((original_index, segment))

    if len(valid) < 2:
        return []

    geometries = [item[1]["geometry"] for item in valid]
    tree = STRtree(geometries)
    found = []
    seen = set()

    for i, (_, segment) in enumerate(valid):
        candidates = tree.query(segment["geometry"].buffer(clearance))
        for candidate in candidates:
            j = int(candidate)
            if i >= j or valid[j][1]["kind"] == segment["kind"]:
                continue
            pair = (i, j)
            if pair in seen:
                continue
            seen.add(pair)

            other = valid[j][1]
            distance = float(segment["geometry"].distance(other["geometry"]))
            if not isfinite(distance):
                continue
            intersects = segment["geometry"].intersects(other["geometry"])
            if intersects or distance <= clearance:
                found.append({
                    "index_a": valid[i][0],
                    "index_b": valid[j][0],
                    "distance_m": distance,
                    "type": "Crossing / overlap" if intersects else "Clearance below threshold",
                })
    return found
