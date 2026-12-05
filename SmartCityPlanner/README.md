# Smart City Navigation & Utility Network Planner

A GIS-first local-data planning demonstrator for urban accessibility, multi-utility corridor optimization, spatial conflict analysis, resilience simulation, report generation and a conceptual interactive 3D utility schematic.

## Product design
- Map-first workspace with left navigation, a compact right inspector and a small bottom status strip.
- Dedicated pages for each analysis module, reports and 3D visualization; the map page is not overloaded.
- Restrained neutral visual system with light and dark themes.
- No external map tile, geocoding, analytics or live-data API dependency.
- No personal/student identity fields or public user profiles.

## Run locally
```bash
python -m venv .venv
# Windows: .venv\\Scripts\\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python app.py
```
Open http://127.0.0.1:5000.

## Modules
1. Accessibility: Dijkstra shortest path and an edge-avoidance alternative route.
2. Utility optimization: Kruskal minimum spanning tree for water, electricity and drainage candidate networks.
3. Conflict detection: Shapely STRtree candidate lookup, geometric intersection and clearance checks.
4. Resilience: Edmonds-Karp maximum flow before and after disabling a selected connection, plus connected components.
5. Reports: downloadable PDF for each saved run and a CSV history export.
6. 3D utility model: interactive, rotatable canvas schematic of road surface, buildings and underground corridors.

## Data limitations
Included Chennai-area localities and facility points are illustrative geographic anchors. Road links, utility alignments, capacities, costs and underground depths are simulated project data, not verified municipal asset records. The map is drawn from local project records and does not load external map tiles. The 3D viewer is conceptual and not to scale. This is an academic prototype, not a certified engineering decision-support system.

## Render
The included `render.yaml` describes a free Python web service in Singapore. Its SQLite data directory is temporary on the free service, so analysis history can reset after instance replacement or redeploy. Persistent disk storage requires a paid Render service; do not approve a paid resource without reviewing its current price and explicitly deciding to use it.

## Privacy
The application does not request names, student IDs, email addresses or personal profiles. Avoid placing personal information in analysis titles or notes.
