import csv
import io
import json
import math
import os
from datetime import datetime, timezone
from flask import Flask, jsonify, render_template, request, send_file, abort
from shapely.geometry import LineString
from shapely.strtree import STRtree
from algorithms import dijkstra, alternative_path, kruskal, connected_components, edmonds_karp
from database import init_db, save_analysis, get_analyses, get_analysis
from real_geodata import load_real_geodata, road_graph as real_road_graph, nearest_road_node

app = Flask(__name__)
app.config['MAX_CONTENT_LENGTH'] = 2 * 1024 * 1024
init_db()

# Geographically anchored demonstration localities. All network links, capacities,
# utility alignments and depths below are simulated, not surveyed municipal assets.
from simulation_data import NODES, ROAD_PAIRS, FACILITIES, UTILITY_COSTS, UTILITY_CAPACITY, UTILITY_DEPTH
NODE_BY_ID = {n['id']: n for n in NODES}
REAL_GEODATA = load_real_geodata()


def road_edges():
    return [{'id':f'R{i+1}','source':a,'target':b,'cost':w,'kind':'road'} for i,(a,b,w) in enumerate(ROAD_PAIRS)]


def utility_edges(kind):
    costs = UTILITY_COSTS.get(kind, UTILITY_COSTS['Water'])
    return [{'id':f'U{i+1}','source':a,'target':b,'cost':costs[i],
             'capacity':UTILITY_CAPACITY[kind], 'utility':kind,
             'depth':UTILITY_DEPTH[kind]} for i,(a,b,_) in enumerate(ROAD_PAIRS)]


def graph_from_edges(edges, weight='cost', skip_id=None):
    graph = {n['id']: [] for n in NODES}
    for edge in edges:
        if edge['id'] == skip_id:
            continue
        a,b = edge['source'],edge['target']
        graph[a].append((b,float(edge[weight])))
        graph[b].append((a,float(edge[weight])))
    return graph


def local_map_data():
    return {'nodes':NODES,'roads':road_edges(),'facilities':FACILITIES,
            'utilities':{kind:utility_edges(kind) for kind in UTILITY_COSTS}}


def path_coordinates(path):
    return [[NODE_BY_ID[name]['lon'],NODE_BY_ID[name]['lat']] for name in path if name in NODE_BY_ID]


@app.get('/')
def workspace():
    analyses = get_analyses(6)
    return render_template('workspace.html', page='workspace', analyses=analyses, node_names=[n['id'] for n in NODES])


@app.get('/accessibility')
def accessibility_page():
    return render_template('module.html', page='accessibility', title='Urban accessibility',
        description='Measure how residential locations connect to essential public facilities.',
        nodes=[n['id'] for n in NODES], facilities=FACILITIES)


@app.post('/api/accessibility')
def accessibility_run():
    data = request.get_json(silent=True) or request.form
    origin, facility_id = data.get('origin'), data.get('facility')
    facility = next((f for f in FACILITIES if f['id'] == facility_id), None)
    if origin not in NODE_BY_ID or not facility:
        return jsonify({'error':'Choose a valid origin and facility.'}), 400
    target = facility['locality']
    if REAL_GEODATA:
        graph = real_road_graph(REAL_GEODATA)
        start_id, start_snap_km = nearest_road_node(REAL_GEODATA, NODE_BY_ID[origin]['lon'], NODE_BY_ID[origin]['lat'])
        end_id, end_snap_km = nearest_road_node(REAL_GEODATA, facility['lon'], facility['lat'])
        best = dijkstra(graph, start_id, end_id)
        alt = alternative_path(graph, start_id, end_id)
        road_nodes = {n['id']: n for n in REAL_GEODATA['nodes']}
        if not best:
            return jsonify({'error':'No connected mapped road route exists for this selection.'}), 422
        best = dict(best)
        best['road_distance_km'] = best['distance']
        best['distance'] = round(best['distance'] + start_snap_km + end_snap_km, 3)
        if alt:
            alt = dict(alt)
            alt['road_distance_km'] = alt['distance']
            alt['distance'] = round(alt['distance'] + start_snap_km + end_snap_km, 3)
        route = [[NODE_BY_ID[origin]['lon'],NODE_BY_ID[origin]['lat']]]
        route += [[road_nodes[n]['lon'],road_nodes[n]['lat']] for n in best['path'] if n in road_nodes]
        route += [[facility['lon'],facility['lat']]]
        route_note = 'Route follows imported OpenStreetMap road geometry. Origin locality and facility points are approximate demonstration anchors snapped to the nearest mapped road vertex; travel time remains an indicative estimate, not live traffic.'
    else:
        graph = graph_from_edges(road_edges())
        best = dijkstra(graph, origin, target)
        alt = alternative_path(graph, origin, target)
        route = path_coordinates(best['path']) if best else []
        route_note = 'Road links and travel weights are simulated demonstration data. Import the expanded CMA OSM road network to enable mapped-road routing.'
    if not best:
        return jsonify({'error':'No connected route exists for this selection.'}), 422
    result = {'origin':origin,'destination':facility['name'],'destination_locality':target,
        'facility_category':facility['category'],'shortest':best,'alternative':alt,
        'travel_minutes_estimate':round(best['distance']*2.4,1),
        'coverage_threshold_km':8,'within_threshold':best['distance'] <= 8,
        'route_coordinates':route,'road_data_mode':'OpenStreetMap' if REAL_GEODATA else 'Simulation',
        'note':route_note}
    analysis_id = save_analysis('Accessibility','Accessibility: '+origin+' to '+facility['name'],dict(data),result)
    result['analysis_id'] = analysis_id
    return jsonify(result)


@app.get('/optimization')
def optimization_page():
    return render_template('module.html', page='optimization', title='Utility corridor optimization',
        description='Compare a candidate utility network with a minimum-cost spanning design.',
        utilities=list(UTILITY_COSTS), nodes=[n['id'] for n in NODES], edge_count=len(ROAD_PAIRS))


@app.post('/api/optimization')
def optimization_run():
    data = request.get_json(silent=True) or request.form
    kind = data.get('utility','Water')
    if kind not in UTILITY_COSTS:
        return jsonify({'error':'Choose a valid utility type.'}), 400
    edges = utility_edges(kind)
    chosen, total = kruskal(list(NODE_BY_ID), edges)
    baseline = sum(float(e['cost']) for e in edges)
    selected_graph = {n: [] for n in NODE_BY_ID}
    for edge in chosen:
        selected_graph[edge['source']].append((edge['target'], edge['cost']))
        selected_graph[edge['target']].append((edge['source'], edge['cost']))
    components = connected_components(selected_graph)
    result = {'utility':kind,'baseline_cost_units':round(baseline,2),
        'optimized_cost_units':round(total,2),'savings_units':round(baseline-total,2),
        'baseline_edges':len(edges),'selected_edges':len(chosen),'selected':chosen,
        'selected_coordinates':[[NODE_BY_ID[e['source']]['lon'],NODE_BY_ID[e['source']]['lat'],
                                 NODE_BY_ID[e['target']]['lon'],NODE_BY_ID[e['target']]['lat']] for e in chosen],
        'connected_nodes':sum(len(group) for group in components),
        'component_count':len(components),'is_spanning_tree':len(components) == 1 and len(chosen) == len(NODE_BY_ID)-1,
        'components':components,
        'note':'Cost units are relative simulated planning weights, not quoted construction prices. If the candidate graph is disconnected, Kruskal returns a minimum spanning forest rather than claiming a full spanning tree.'}
    result['analysis_id'] = save_analysis('Optimization',kind+' network optimization',dict(data),result)
    return jsonify(result)


@app.get('/conflicts')
def conflicts_page():
    return render_template('module.html', page='conflicts', title='Spatial conflict analysis',
        description='Screen local utility alignments for crossings and insufficient separation.',
        utilities=list(UTILITY_COSTS))


@app.post('/api/conflicts')
def conflicts_run():
    from shapely.geometry import LineString
    from shapely.strtree import STRtree
    data = request.get_json(silent=True) or request.form
    try:
        clearance = float(data.get('clearance',1.5))
    except (TypeError,ValueError):
        return jsonify({'error':'Clearance must be a number between 0.1 and 10 metres.'}), 400
    if not math.isfinite(clearance) or not 0.1 <= clearance <= 10:
        return jsonify({'error':'Clearance must be between 0.1 and 10 metres.'}), 400
    kinds = data.get('utilities', ['Water','Electricity','Drainage'])
    if isinstance(kinds,str):
        kinds = [kinds]
    if not isinstance(kinds,list):
        return jsonify({'error':'Choose at least two valid utility networks.'}), 400
    kinds = list(dict.fromkeys(kinds))
    if len(kinds) < 2 or any(k not in UTILITY_COSTS for k in kinds):
        return jsonify({'error':'Choose at least two valid utility networks.'}), 400
    segments = []
    for kind in kinds:
        for edge in utility_edges(kind):
            a,b = NODE_BY_ID[edge['source']],NODE_BY_ID[edge['target']]
            # Local planar approximation in kilometres for this demonstration geometry.
            # Each simulated service is placed in a distinct corridor lane (km offsets).
            # This avoids the previous false result where all three networks occupied
            # identical geometry and every shared segment was reported as a conflict.
            lateral_offset_km = {'Water': -0.004, 'Electricity': 0.004, 'Drainage': 0.008}[kind]
            line = LineString([(a['lon']*111.0*math.cos(math.radians(13))+lateral_offset_km,a['lat']*111.0),
                               (b['lon']*111.0*math.cos(math.radians(13))+lateral_offset_km,b['lat']*111.0)])
            segments.append({'kind':kind,'edge':edge,'geometry':line})
    geometries = [s['geometry'] for s in segments]
    index = STRtree(geometries) if geometries else None
    # STRtree geometry uses kilometres in this local projected approximation.
    # Convert the user-facing clearance threshold from metres to kilometres before comparison.
    clearance_km = clearance / 1000.0
    conflicts, seen = [], set()
    for i, segment in enumerate(segments):
        for candidate in index.query(segment['geometry']) if index is not None else []:
            j = int(candidate)
            if i >= j:
                continue
            other = segments[j]
            if segment['kind'] == other['kind']:
                continue
            key = (i,j)
            if key in seen:
                continue
            seen.add(key)
            geometry_a, geometry_b = segment['geometry'], other['geometry']
            # Reject degenerate or invalid candidate segments before GEOS measurements.
            if (geometry_a.is_empty or geometry_b.is_empty or
                not geometry_a.is_valid or not geometry_b.is_valid or
                geometry_a.length <= 1e-9 or geometry_b.length <= 1e-9):
                continue
            distance = geometry_a.distance(geometry_b)
            if not math.isfinite(distance):
                continue
            intersects = geometry_a.intersects(geometry_b)
            if intersects or distance < clearance_km:
                distance_m = distance * 1000.0
                conflicts.append({'utility_a':segment['kind'],'edge_a':segment['edge']['id'],
                    'utility_b':other['kind'],'edge_b':other['edge']['id'],
                    'type':'Crossing / overlap' if intersects else 'Clearance below threshold',
                    'distance_m':round(distance_m,2),'severity':'High' if intersects or distance < clearance_km*0.5 else 'Review',
                    'coordinates_a':[[NODE_BY_ID[segment['edge']['source']]['lon'],NODE_BY_ID[segment['edge']['source']]['lat']],
                                    [NODE_BY_ID[segment['edge']['target']]['lon'],NODE_BY_ID[segment['edge']['target']]['lat']]],
                    'coordinates_b':[[NODE_BY_ID[other['edge']['source']]['lon'],NODE_BY_ID[other['edge']['source']]['lat']],
                                    [NODE_BY_ID[other['edge']['target']]['lon'],NODE_BY_ID[other['edge']['target']]['lat']] ]})
    result = {'clearance_m':clearance,'candidate_segments':len(segments),
        'conflict_count':len(conflicts),'conflicts':conflicts,
        'index':'Shapely STRtree spatial candidate index',
        'note':'Clearance checks use simulated local utility alignments and a local planar approximation; validate survey coordinates before engineering use.'}
    result['analysis_id'] = save_analysis('Conflict detection','Utility spatial conflict scan',dict(data),result)
    return jsonify(result)


@app.get('/resilience')
def resilience_page():
    return render_template('module.html', page='resilience', title='Network resilience simulator',
        description='Disable a selected connection and measure the remaining network service flow.',
        utilities=list(UTILITY_COSTS), nodes=[n['id'] for n in NODES],
        edge_count=len(ROAD_PAIRS))


@app.post('/api/resilience')
def resilience_run():
    data = request.get_json(silent=True) or request.form
    kind = data.get('utility','Water')
    source, sink, failed = data.get('source'), data.get('sink'), data.get('failed_edge')
    if kind not in UTILITY_COSTS or source not in NODE_BY_ID or sink not in NODE_BY_ID or source == sink:
        return jsonify({'error':'Choose a valid utility, distinct source and sink.'}), 400
    edges = utility_edges(kind)
    if failed not in {e['id'] for e in edges}:
        return jsonify({'error':'Choose a valid network connection to disable.'}), 400
    def capacity_graph(skip=None):
        cap = {n['id']:{} for n in NODES}
        for edge in edges:
            if edge['id'] == skip:
                continue
            a,b,c = edge['source'],edge['target'],float(edge['capacity'])
            cap[a][b] = cap[a].get(b,0)+c
            cap[b][a] = cap[b].get(a,0)+c
        return cap
    before, _ = edmonds_karp(capacity_graph(),source,sink)
    after, residual = edmonds_karp(capacity_graph(failed),source,sink)
    adj = {n['id']:[] for n in NODES}
    for edge in edges:
        if edge['id'] != failed:
            adj[edge['source']].append((edge['target'],1))
            adj[edge['target']].append((edge['source'],1))
    groups = connected_components(adj)
    result = {'utility':kind,'source':source,'sink':sink,'failed_edge':failed,
        'flow_before':before,'flow_after':after,'flow_reduction':round(before-after,2),
        'reduction_percent':round((before-after)/before*100,1) if before else 0,
        'components_after_failure':groups,'component_count':len(groups),
        'affected_component':next((g for g in groups if sink in g),[]),
        'failed_edge_coordinates':[[NODE_BY_ID[next(e for e in edges if e['id']==failed)['source']]['lon'],
                                    NODE_BY_ID[next(e for e in edges if e['id']==failed)['source']]['lat'],
                                    NODE_BY_ID[next(e for e in edges if e['id']==failed)['target']]['lon'],
                                    NODE_BY_ID[next(e for e in edges if e['id']==failed)['target']]['lat']]],
        'note':'Capacity values and failure scenarios are simulated planning assumptions, not live utility telemetry.'}
    result['analysis_id'] = save_analysis('Resilience','Failure simulation: '+failed,dict(data),result)
    return jsonify(result)


@app.get('/reports')
def reports_page():
    return render_template('reports.html', page='reports', analyses=get_analyses(100))


@app.post('/reports/pdf/<int:analysis_id>')
def report_pdf(analysis_id):
    from reportlab.lib.pagesizes import A4
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
    from reportlab.lib import colors
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.lib.units import mm
    from xml.sax.saxutils import escape
    item = get_analysis(analysis_id)
    if not item:
        abort(404)
    inputs, result = json.loads(item['input_json']), json.loads(item['result_json'])
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(buffer,pagesize=A4,rightMargin=18*mm,leftMargin=18*mm,topMargin=18*mm,bottomMargin=18*mm)
    styles = getSampleStyleSheet()
    story = [Paragraph('SMART CITY PLANNING',styles['Title']),
        Paragraph('Analysis report · '+escape(item['module']),styles['Heading2']),
        Paragraph(escape(item['title']),styles['Heading1']),
        Paragraph('Generated '+escape(item['created_at']),styles['Normal']),Spacer(1,8)]
    rows = [['Field','Value']]
    for key,value in inputs.items():
        rows.append([str(key).replace('_',' ').title(),str(value)[:220]])
    story += [Paragraph('Analysis inputs',styles['Heading2']),Table(rows,repeatRows=1,style=TableStyle([
        ('BACKGROUND',(0,0),(-1,0),colors.HexColor('#e9eef2')),('GRID',(0,0),(-1,-1),0.4,colors.HexColor('#cbd5df')),
        ('VALIGN',(0,0),(-1,-1),'TOP'),('PADDING',(0,0),(-1,-1),6)])),Spacer(1,10),
        Paragraph('Calculated results',styles['Heading2'])]
    for key,value in result.items():
        if key in ('analysis_id','route_coordinates','selected_coordinates'):
            continue
        text = json.dumps(value,ensure_ascii=False) if isinstance(value,(dict,list)) else str(value)
        story.append(Paragraph('<b>'+escape(str(key).replace('_',' ').title())+':</b> '+escape(text[:1200]),styles['BodyText']))
        story.append(Spacer(1,4))
    story += [Spacer(1,10),Paragraph('Data and interpretation note',styles['Heading2']),
        Paragraph('This report uses locally bundled demonstration geography and simulated road or utility network attributes. It is an academic planning prototype, not a verified municipal asset inventory or certified engineering assessment.',styles['BodyText'])]
    doc.build(story)
    buffer.seek(0)
    return send_file(buffer,mimetype='application/pdf',as_attachment=True,download_name=f'smart-city-analysis-{analysis_id}.pdf')


@app.get('/reports/csv')
def reports_csv():
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(['id','module','title','created_at','inputs_json','results_json'])
    for item in get_analyses(1000):
        writer.writerow([item['id'],item['module'],item['title'],item['created_at'],item['input_json'],item['result_json']])
    output.seek(0)
    return send_file(io.BytesIO(output.getvalue().encode('utf-8')),mimetype='text/csv',as_attachment=True,download_name='smart-city-analysis-history.csv')


@app.get('/model')
def model_page():
    return render_template('model.html',page='model')


@app.get('/api/map')
def map_api():
    return jsonify(local_map_data())


@app.get('/api/geodata')
def geodata_api():
    if not REAL_GEODATA:
        return jsonify({'available':False,'source':'OpenStreetMap','message':'Expanded CMA road-network import has not been installed yet.'})
    boundary_path = os.path.join(os.path.dirname(__file__),'static','data','cma_boundary.geojson')
    try:
        with open(boundary_path,encoding='utf-8') as handle:
            boundary = json.load(handle)
    except (OSError,ValueError):
        boundary = None
    return jsonify({'available':True,'source':REAL_GEODATA.get('source','OpenStreetMap contributors'),
        'license':REAL_GEODATA.get('license','ODbL 1.0'),'imported_at':REAL_GEODATA.get('imported_at'),
        'node_count':REAL_GEODATA.get('node_count',len(REAL_GEODATA['nodes'])),
        'edge_count':REAL_GEODATA.get('edge_count',len(REAL_GEODATA['edges'])),
        'boundary':boundary,'roads':REAL_GEODATA.get('road_features',{'type':'FeatureCollection','features':[]})})


@app.get('/api/summary')
def summary_api():
    named_localities = sum(1 for node in NODES if node.get('core'))
    return jsonify({'localities':named_localities,'planning_cells':len(NODES)-named_localities,
        'road_links':len(ROAD_PAIRS),'facilities':len(FACILITIES),
        'utility_segments':sum(len(utility_edges(k)) for k in UTILITY_COSTS),
        'dataset_nodes':len(NODES),'dataset_facilities':len(FACILITIES),
        'simulation_edges':len(ROAD_PAIRS),'analyses':len(get_analyses(10000)),
        'cma_area_sq_km':5904,
        'data_mode':'OpenStreetMap road network imported' if REAL_GEODATA else 'Expanded offline CMA demonstration dataset','real_road_nodes':REAL_GEODATA.get('node_count',0) if REAL_GEODATA else 0,'real_road_segments':REAL_GEODATA.get('edge_count',0) if REAL_GEODATA else 0})


@app.get('/healthz')
def health():
    return jsonify({'status':'ok','service':'smart-city-planner'})


@app.errorhandler(404)
def not_found(_error):
    return render_template('error.html',page='error',code=404,message='The requested page was not found.'),404


@app.errorhandler(500)
def server_error(_error):
    return render_template('error.html',page='error',code=500,message='The application encountered an unexpected error.'),500


if __name__ == '__main__':
    app.run(host='0.0.0.0',port=int(os.environ.get('PORT',5000)),debug=False)
