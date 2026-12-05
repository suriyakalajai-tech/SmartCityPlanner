# Chennai 3D source model asset

The 3D Studio automatically requests this bundled file:

`static/models/chennai.glb.gz`

Place the gzip-compressed original GLB at that exact path. The browser decompresses it locally with the Web Streams `DecompressionStream('gzip')` API and then imports the GLB. Do not commit the uncompressed 33 MB source file.

The source GLB includes:
- Chennai centre: 13.08784, 80.27847
- Geographic bounds: west 80.26002, south 13.06975, east 80.29692, north 13.10593
- Terrain, buildings, water, roads, rail and other named meshes
- Attribution: Map data © OpenStreetMap contributors (ODbL). Elevation: Copernicus DEM GLO-30 (© DLR e.V. & Airbus) and Mapzen Terrain Tiles. Made with TerraPrinter.

The viewer maps the source model's embedded bounds into the project's local map coordinate frame. This is bounds-based placement, not survey-grade control-point registration.
