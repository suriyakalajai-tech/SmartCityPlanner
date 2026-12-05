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

app = Flask(__name__)
app.config['MAX_CONTENT_LENGTH'] = 2 * 1024 * 1024
init_db()

# Geographically anchored demonstration localities. All network links, capacities,
# utility alignments and depths below are simulated, not surveyed municipal assets.
NODES = [
    {'id':'Adyar','lat':13.0012,'lon':80.2565},
    {'id':'Mylapore','lat':13.0368,'lon':80.2676},
    {'id':'T. Nagar','lat':13.0418,'lon':80.2341},
    {'id':'Guindy','lat':13.0067,'lon':80.2206},
    {'id':'Velachery','lat':12.9750,'lon':80.2210},
    {'id':'Perungudi','lat':12.9600,'lon':80.2430},
    {'id':'Anna Nagar','lat':13.0850,'lon':80.2101},
    {'id':'Egmore','lat':13.0732,'lon':80.2609},
    {'id':'Tambaram','lat':12.9249,'lon':80.1000}
]
NODE_BY_ID = {n['id']: n for n in NODES}
ROAD_PAIRS = [
    ('Adyar','Mylapore',4.6),('Adyar','Guindy',5.0),('Adyar','Velachery',4.2),
    ('Adyar','Perungudi',5.4),('Mylapore','T. Nagar',4.4),('Mylapore','Egmore',5.2),
    ('T. Nagar','Guindy',4.1),('T. Nagar','Anna Nagar',6.8),('Guindy','Velachery',4.7),
    ('Guindy','Tambaram',15.0),('Velachery','Perungudi',3.5),('Anna Nagar','Egmore',5.1),
    ('Egmore','T. Nagar',4.8),('Perungudi','Tambaram',14.2)
]
FACILITIES = [
    {'id':'F1','name':'Adyar Health Centre','category':'Hospital','locality':'Adyar','lat':13.0067,'lon':80.2410},
    {'id':'F2','name':'Central City Hospital','category':'Hospital','locality':'Egmore','lat':13.0785,'lon':80.2785},
    {'id':'F3','name':'South Emergency Station','category':'Fire Station','locality':'Guindy','lat':13.0060,'lon':80.2170},
    {'id':'F4','name':'Anna Nagar Public School','category':'School','locality':'Anna Nagar','lat':13.0858,'lon':80.2105},
    {'id':'F5','name':'Velachery Community School','category':'School','locality':'Velachery','lat':12.9780,'lon':80.2250},
    {'id':'F6','name':'Perungudi Transit Hub','category':'Transit','locality':'Perungudi','lat':12.9605,'lon':80.2450}
]
UTILITY_COSTS = {
    'Water': [12,8,18,7,10,20,9,11,14,13,6,9,7,16],
    'Electricity': [10,9,16,8,12,18,11,10,13,12,7,8,9,15],
    'Drainage': [14,7,20,6,9,22,8,12,15,14,5,10,8,18]
}
UTILITY_CAPACITY = {'Water':80,'Electricity':65,'Drainage':55}
UTILITY_DEPTH = {'Water':2.2,'Electricity':1.1,'Drainage':2.8}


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
    graph = graph_from_edges(road_edges())
    target = facility['locality']
    best = dijkstra(graph, origin, target)
    alt = alternative_path(graph, origin, target)
    if not best:
        return jsonify({'error':'No connected route exists for this selection.'}), 422
    result = {'origin':origin,'destination':facility['name'],'destination_locality':target,
        'facility_category':facility['category'],'shortest':best,'alternative':alt,
        'travel_minutes_estimate':round(best['distance']*2.4,1),
        'coverage_threshold_km':8,'within_threshold':best['distance'] <= 8,
        'route_coordinates':path_coordinates(best['path']),
        'note':'Road links and travel weights are simulated demonstration data.'}
    analysis_id = save_analysis('Accessibility','Accessibility: '+origin+' to '+facility['name'],dict(data),result)
    result['analysis_id'] = analysis_id
    return jsonify(result)


@app.get('/optimization')
def optimization_page():
    return render_template('module.html', page='optimization', title='Utility corridor optimization',
        description='Compare a candidate utility network with a minimum-cost spanning design.',
        utilities=list(UTILITY_COSTS), nodes=[n['id'] for n in NODES])


@app.post('/api/optimization')
def optimization_run():
    data = request.get_json(silent=True) or request.form
    kind = data.get('utility','Water')
    if kind not in UTILITY_COSTS:
        return jsonify({'error':'Choose a valid utility type.'}), 400
    edges = utility_edges(kind)
    chosen, total = kruskal(list(NODE_BY_ID), edges)
    baseline = sum(float(e['cost']) for e in edges)
    result = {'utility':kind,'baseline_cost_units':round(baseline,2),
        'optimized_cost_units':round(total,2),'savings_units':round(baseline-total,2),
        'baseline_edges':len(edges),'selected_edges':len(chosen),'selected':chosen,
        'selected_coordinates':[[NODE_BY_ID[e['source']]['lon'],NODE_BY_ID[e['source']]['lat'],
                                 NODE_BY_ID[e['target']]['lon'],NODE_BY_ID[e['target']]['lat']] for e in chosen],
        'connected_nodes':len({x for e in chosen for x in (e['source'],e['target'])}),
        'note':'Cost units are relative simulated planning weights, not quoted construction prices.'}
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
    clearance = max(0.1, min(float(data.get('clearance',1.5)), 10.0))
    kinds = data.get('utilities') or ['Water','Electricity','Drainage']
    if isinstance(kinds,str):
        kinds = [kinds]
    kinds = [k for k in kinds if k in UTILITY_COSTS]
    segments = []
    for kind in kinds:
        for edge in utility_edges(kind):
            a,b = NODE_BY_ID[edge['source']],NODE_BY_ID[edge['target']]
            # Local planar approximation in kilometres for this demonstration geometry.
            line = LineString([(a['lon']*111.0*math.cos(math.radians(13)),a['lat']*111.0),
                               (b['lon']*111.0*math.cos(math.radians(13)),b['lat']*111.0)])
            segments.append({'kind':kind,'edge':edge,'geometry':line})
    geometries = [s['geometry'] for s in segments]
    index = STRtree(geometries) if geometries else None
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
            distance = segment['geometry'].distance(other['geometry'])
            intersects = segment['geometry'].intersects(other['geometry'])
            if intersects or distance < clearance:
                conflicts.append({'utility_a':segment['kind'],'edge_a':segment['edge']['id'],
                    'utility_b':other['kind'],'edge_b':other['edge']['id'],
                    'type':'Crossing / overlap' if intersects else 'Clearance below threshold',
                    'distance_m':round(distance,2),'severity':'High' if intersects or distance < clearance*0.5 else 'Review'})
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
        utilities=list(UTILITY_COSTS), nodes=[n['id'] for n in NODES])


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
    item = get_analysis(analysis_id)
    if not item:
        abort(404)
    inputs, result = json.loads(item['input_json']), json.loads(item['result_json'])
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(buffer,pagesize=A4,rightMargin=18*mm,leftMargin=18*mm,topMargin=18*mm,bottomMargin=18*mm)
    styles = getSampleStyleSheet()
    story = [Paragraph('SMART CITY PLANNING',styles['Title']),
        Paragraph('Analysis report · '+item['module'],styles['Heading2']),
        Paragraph(item['title'],styles['Heading1']),
        Paragraph('Generated '+item['created_at'],styles['Normal']),Spacer(1,8)]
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
        story.append(Paragraph('<b>'+str(key).replace('_',' ').title()+':</b> '+text[:1200],styles['BodyText']))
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


@app.get('/api/summary')
def summary_api():
    return jsonify({'localities':len(NODES),'road_links':len(ROAD_PAIRS),'facilities':len(FACILITIES),
        'utility_segments':sum(len(utility_edges(k)) for k in UTILITY_COSTS),'analyses':len(get_analyses(10000)),
        'data_mode':'Local demonstration dataset'})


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
