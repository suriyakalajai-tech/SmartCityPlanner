"""Metric spatial conflict screening for projected line geometries.

All input geometries must already be in a projected CRS whose units are metres.
The caller is responsible for transforming geographic coordinates first.
"""
from math import isfinite

from shapely.strtree import STRtree


def detect_line_conflicts(segments, clearance_m):
    """Return cross-utility line conflicts, including close parallel segments.

    Each segment is a mapping with kind, edge and geometry keys.
    STRtree candidate searches use buffered geometries so pairs whose bounding
    boxes do not intersect can still be considered within the configured clearance.
    """
    clearance = float(clearance_m)
    if not isfinite(clearance) or clearance < 0:
        raise ValueError("clearance_m must be a finite non-negative number")

    valid = []
    for segment in segments:
        geometry = segment.get("geometry")
        if geometry is None or geometry.is_empty or not geometry.is_valid:
            continue
        if geometry.geom_type not in ("LineString", "MultiLineString") or geometry.length <= 0:
            continue
        valid.append(segment)

    if len(valid) < 2:
        return []

    geometries = [item["geometry"] for item in valid]
    tree = STRtree(geometries)
    found = []
    seen = set()

    for i, segment in enumerate(valid):
        # Buffering is essential: an unbuffered STRtree query misses nearby
        # parallel lines whose envelopes are disjoint.
        candidates = tree.query(segment["geometry"].buffer(clearance))
        for candidate in candidates:
            j = int(candidate)
            if i >= j or valid[j]["kind"] == segment["kind"]:
                continue
            pair = (i, j)
            if pair in seen:
                continue
            seen.add(pair)

            other = valid[j]
            distance = float(segment["geometry"].distance(other["geometry"]))
            if not isfinite(distance):
                continue
            intersects = segment["geometry"].intersects(other["geometry"])
            if intersects or distance <= clearance:
                found.append({
                    "index_a": i,
                    "index_b": j,
                    "distance_m": distance,
                    "type": "Crossing / overlap" if intersects else "Clearance below threshold",
                })
    return found
