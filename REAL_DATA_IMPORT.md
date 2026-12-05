# Real Chennai Metropolitan Area road data import

The app already uses real OpenStreetMap raster basemap tiles. The analysis overlays have historically used a generated local graph. This importer is the controlled transition to mapped road geometry.

## Boundary requirement

Provide an authoritative GeoJSON Polygon/MultiPolygon for the **expanded 5,904 km² Chennai Metropolitan Area**. The importer validates approximate polygon area and intentionally rejects the older 1,189 km² Chennai planning area and rectangular bounding-box substitutes.

## Import

```bash
pip install -r requirements.txt
python tools/import_osm.py /path/to/expanded_cma_boundary.geojson
```

The importer makes one cached regional query to the Asia Overpass mirror, clips mapped roads to the supplied boundary, and writes:
- `static/data/cma_osm_network.json` — routable road vertices and segments
- `static/data/cma_boundary.geojson` — the boundary used for clipping

The output should be committed to the repository so Render does not download regional data on every restart. The Overpass service is a community resource; do not run this importer on every page view or on every app startup.

## Provenance and limits

Road geometry and road names are from OpenStreetMap contributors (ODbL 1.0). OSM completeness varies by locality. Road attributes do not imply traffic speed or access permission; one-way tags are respected when present. Use the exact boundary's original publisher attribution and licence when redistributing it.

Real road geometry does not make underground utility locations, pipe diameters, power capacity, drainage depth or service reliability real. Those remain separate simulated planning attributes until authoritative records are obtained.
