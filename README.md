# Smart City Navigation & Utility Network Planner

A GIS-first local-data planning demonstrator for urban accessibility, multi-utility corridor optimization, spatial conflict analysis, network resilience, report generation and interactive 3D utility visualization.

## Product design
- Map-first workspace with a compact feature inspector and dedicated analysis pages.
- Searchable locality anchors, map pan/zoom, selectable GIS features with attribute inspection, nearby-facility and accessibility actions, overlay opacity, and toggleable road, facility and utility layers.
- Data Centre catalogue generated from the same local GIS bundle, with record counts, geometry types, source/classification metadata, CRS and validation caveats.
- Separate pages for accessibility, utility optimization, conflict analysis, resilience, reports and the 3D viewer.
- Responsive light/dark interface with a restrained engineering-oriented visual system.
- Real OpenStreetMap basemap tiles via Leaflet (requires internet); all planning overlays and simulation calculations are generated locally and do not depend on live municipal APIs.
- Three.js is bundled locally for the 3D viewer and is distributed under its MIT licence.

## Expanded Chennai Metropolitan Area demonstration

The local demonstration inventory covers approximately 80 named locality anchors across the wider Chennai Metropolitan Area, with two generated planning cells around each named locality. Simulated facilities are distributed across northern, western, central, southern and coastal growth corridors.

The official expanded Chennai Metropolitan Area is reported as **5,904 km²** and includes parts of Chennai, Tiruvallur, Kancheepuram, Chengalpattu and Ranipet districts. Reference documents:
- [CMDA policy note](https://www.cmdachennai.gov.in/pdfs/TNBudgetAnnouncement2023/CMDAPolicyNoteEnglish.pdf)
- [CMRL Phase II EIA report](https://wcag.chennaimetrorail.org/wp-content/uploads/2024/07/08.-Updated-Environmental-Impact-Assessment-Report-for-CMRL-Phase-II-Balance-Corridor-5.pdf)

**Data limitations:** locality coordinates are approximate geographic anchors. Generated sector nodes, candidate road links, facility locations, utility alignments, capacities, depths and costs are simulated for academic demonstration. They are not official ward boundaries, a surveyed road network, verified municipal assets or an engineering design. The map is locally rendered and does not depend on live map services.

## Interface structure
- City overview with dataset metrics and recent analysis history.
- Data Centre with a searchable catalogue of supplied GIS extracts and generated planning datasets.
- Geographic explorer with feature inspection and independently toggleable planning layers.
- Consistent four-step analysis navigation and parameter/result workflow.
- Dedicated 3D infrastructure studio and searchable report library.

## Modules
1. **Accessibility:** Dijkstra shortest route and an edge-avoidance alternative route, with a route preview.
2. **Utility optimization:** Kruskal minimum-cost spanning tree/forest for water, electricity and drainage, with connectivity diagnostics and a map preview.
3. **Conflict detection:** Shapely STRtree candidate lookup, geometry intersection and clearance screening with metre-consistent thresholds and corridor offsets.
4. **Resilience:** Edmonds–Karp maximum flow before and after disabling a selected connection, plus connected-component diagnostics and a failure preview.
5. **Reports:** downloadable PDF per analysis and a CSV history export.
6. **3D utility viewer:** locally bundled Three.js WebGL cutaway with road surface, buildings, underground service corridors, layer toggles, orbit/zoom and selectable elements.

All calculations use project assumptions. Results are demonstrations, not operational advice or certified engineering outputs.


## Supplied GIS showcase bundle

The map explorer includes a compact, locally bundled subset derived from the eight user-supplied ZIP archives. It contains 60 generalized sample GCC ward polygons, an approximate expanded-CMA outline, sampled OSM roads, rivers, lakes, historical flood-risk points, metro lines, bus stops, healthcare points, selected stormwater and power-line features, proposed-water scenarios, and a small building-footprint sample.

- The compressed map-ready bundle is served locally by `/api/demo-layers`; the demo does not need to download these overlays from an external GIS API.
- The original archives are the provenance reference; the website bundle is deliberately simplified and sampled for fast loading on a free web service. The full ZIP archives are not included in the deployment.
- The expanded CMA outline is a derived approximate 6,712 km² geometry, not a legal boundary and not the stated official 5,904 km² boundary.
- Flood points are historical observations, not a live flood forecast or modelled inundation depth.
- Mapped utility features are incomplete. Proposed water routes, generated planning cells, network capacities and analysis costs remain simulations.
- Building footprints are sampled; height fields are estimates, not surveyed measurements.
- Dataset source, classification, coverage and limitations are returned in the manifest. Review each original source's licence before redistribution.

The GIS explorer keeps the existing Dijkstra, Kruskal, Shapely conflict screening, Edmonds–Karp, report generation and Three.js modules. The existing graph-analysis endpoints continue to use the documented local planning network unless a separately imported connected road graph is available; displaying an OSM road layer does not silently change routing to that layer.

## Run locally
```bash
python -m venv .venv
# Windows: .venv\\Scripts\\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python app.py
```
Open http://127.0.0.1:5000.

## Automated tests
```bash
pip install -r requirements.txt pytest
pytest -q
```
The automated suite covers graph algorithms, map dataset integrity, every named-locality-to-facility accessibility pairing, all three utility optimization types, every two-utility and three-utility conflict combination, cross-metropolitan resilience cases, input validation, and PDF/CSV exports for all four modules.

## Render
The included `render.yaml` describes a free Python web service in Singapore. Its SQLite data directory is temporary on the free service, so analysis history can reset after instance replacement or redeploy. Persistent disk storage requires a paid Render service; review current pricing before choosing it.

## Privacy
The application does not request names, student IDs, email addresses or personal profiles. Avoid placing personal information in analysis titles or notes.


## Transition to real mapped road geography

- The Leaflet basemap uses OpenStreetMap tiles and the overview can display a separately imported OSM road layer and expanded-CMA boundary.
- A one-time importer is provided in `tools/import_osm.py`. It requires an authoritative expanded 5,904 km² CMA GeoJSON boundary and refuses to accept an area consistent with the older 1,189 km² planning area.
- After importing, commit `static/data/cma_osm_network.json` and `static/data/cma_boundary.geojson`. The app then serves the imported road layer and uses the OSM road graph for accessibility routing, snapping approximate locality/facility anchors to nearby mapped road vertices.
- Until those files are installed, the website deliberately falls back to its labelled demonstration network. The presence of OpenStreetMap raster tiles alone does not mean the analysis is using real road data.
- Utility optimization, underground utility conflict screening and network-capacity resilience still use simulated utility alignments/capacities. They must not be presented as verified underground infrastructure.
- Import instructions and provenance: [REAL_DATA_IMPORT.md](REAL_DATA_IMPORT.md). OSM data is licensed under ODbL 1.0; attribution is displayed in the map.


## Demo walkthrough

1. Open the Geographic Explorer and fit the approximate CMA extent.
2. Toggle the supplied ward, road, river, lake, flood-risk, metro, bus-stop, healthcare, stormwater, power-line and building layers to show the locally bundled geographic context.
3. Select a road, building, facility, flood record, waterbody, metro/bus feature, utility or boundary to inspect available attributes, provenance and classification. Use the inspector actions to zoom, find nearby facilities or open accessibility analysis from a locality.
4. Open the Data Centre to review record counts, metadata and validation caveats for the exact bundled layers used by the map.
4. Open Accessibility to demonstrate shortest-path and service-reach analysis on the project's local planning graph.
5. Open Utility Optimization to demonstrate minimum-cost simulated corridor planning.
6. Open Conflict Detection to show metre-based spatial clearance screening of simulated utility alignments.
7. Open Network Resilience to demonstrate connectivity and flow changes under a failure scenario.
8. Open the 3D viewer and the report generator to present the visual and reporting outputs.

For an honest demo, explain that the supplied map overlays are sampled extracts, the approximate CMA outline is not a legal boundary, and the network algorithms still operate on the local planning graph rather than treating every displayed OSM line as a surveyed network.
