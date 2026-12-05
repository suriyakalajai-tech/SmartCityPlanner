# Smart City Navigation & Utility Network Planner

A GIS-first local-data planning demonstrator for urban accessibility, multi-utility corridor optimization, spatial conflict analysis, network resilience, report generation and interactive 3D utility visualization.

## Product design
- Map-first workspace with a compact feature inspector and dedicated analysis pages.
- Searchable locality anchors, map pan/zoom, selectable features and toggleable road, facility and utility layers.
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
