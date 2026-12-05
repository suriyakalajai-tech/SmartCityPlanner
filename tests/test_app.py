from app import app, NODES, FACILITIES, ROAD_PAIRS


def test_map_and_summary_cover_expanded_cma_dataset():
    client = app.test_client()
    data = client.get('/api/map').get_json()
    summary = client.get('/api/summary').get_json()
    assert len(data['nodes']) == len(NODES)
    assert len(data['nodes']) >= 200
    assert len(data['facilities']) == len(FACILITIES)
    assert summary['localities'] == sum(1 for node in NODES if node['core'])
    assert summary['planning_cells'] == len(NODES) - summary['localities']
    assert summary['cma_area_sq_km'] == 5904
    assert summary['road_links'] == len(ROAD_PAIRS)


def test_accessibility_endpoint_validates_and_calculates():
    client = app.test_client()
    response = client.post('/api/accessibility', json={
        'origin': 'Adyar', 'facility': FACILITIES[0]['id']
    })
    assert response.status_code == 200
    result = response.get_json()
    assert result['shortest']['distance'] >= 0
    assert result['shortest']['path'][0] == 'Adyar'
    assert result['route_coordinates']


def test_optimization_returns_component_diagnostics():
    client = app.test_client()
    response = client.post('/api/optimization', json={'utility': 'Water'})
    assert response.status_code == 200
    result = response.get_json()
    assert result['selected_edges'] <= len(NODES) - 1
    assert result['component_count'] >= 1
    assert result['is_spanning_tree'] == (result['component_count'] == 1 and result['selected_edges'] == len(NODES)-1)


def test_conflict_clearance_is_consistently_reported_in_metres():
    client = app.test_client()
    response = client.post('/api/conflicts', json={
        'clearance': 1.5, 'utilities': ['Water', 'Electricity', 'Drainage']
    })
    assert response.status_code == 200
    result = response.get_json()
    assert result['clearance_m'] == 1.5
    assert result['conflict_count'] == len(result['conflicts'])
    assert all(0 <= item['distance_m'] <= 1.5 for item in result['conflicts'])
    assert all(len(item['coordinates_a']) == 2 and len(item['coordinates_b']) == 2 for item in result['conflicts'])


def test_resilience_failure_simulation_returns_flow_and_components():
    client = app.test_client()
    response = client.post('/api/resilience', json={
        'utility': 'Water', 'source': 'Adyar', 'sink': 'Tambaram', 'failed_edge': 'U1'
    })
    assert response.status_code == 200
    result = response.get_json()
    assert result['flow_before'] >= result['flow_after'] >= 0
    assert result['component_count'] >= 1
    assert len(result['failed_edge_coordinates'][0]) == 4


def test_invalid_module_inputs_return_client_errors():
    client = app.test_client()
    assert client.post('/api/accessibility', json={'origin': 'Unknown', 'facility': 'F1'}).status_code == 400
    assert client.post('/api/optimization', json={'utility': 'Gas'}).status_code == 400
    assert client.post('/api/resilience', json={'utility': 'Water', 'source': 'Adyar', 'sink': 'Adyar', 'failed_edge': 'U1'}).status_code == 400



def test_pdf_and_csv_exports_are_available():
    client = app.test_client()
    created = client.post('/api/optimization', json={'utility': 'Electricity'})
    assert created.status_code == 200
    analysis_id = created.get_json()['analysis_id']
    pdf = client.post(f'/reports/pdf/{analysis_id}')
    assert pdf.status_code == 200
    assert pdf.mimetype == 'application/pdf'
    csv = client.get('/reports/csv')
    assert csv.status_code == 200
    assert csv.mimetype == 'text/csv'


def test_saved_analysis_comparison_requires_same_module_and_returns_metric_deltas():
    client = app.test_client()
    first = client.post('/api/optimization', json={'utility':'Water'}).get_json()
    second = client.post('/api/optimization', json={'utility':'Electricity'}).get_json()
    compared = client.post('/api/reports/compare', json={
        'baseline_id':first['analysis_id'],'scenario_id':second['analysis_id']
    })
    assert compared.status_code == 200
    payload = compared.get_json()
    assert payload['module'] == 'Optimization'
    assert any(metric['label'] == 'Optimized cost' for metric in payload['comparisons'])
    same_module_error = client.post('/api/reports/compare', json={
        'baseline_id':first['analysis_id'],'scenario_id':first['analysis_id']
    })
    assert same_module_error.status_code == 400
    other_module = client.post('/api/accessibility', json={
        'origin':'Adyar','facility':FACILITIES[0]['id']
    }).get_json()
    mismatch = client.post('/api/reports/compare', json={
        'baseline_id':first['analysis_id'],'scenario_id':other_module['analysis_id']
    })
    assert mismatch.status_code == 400


def test_data_centre_and_dataset_catalogue_use_bundled_manifest():
    client = app.test_client()
    page = client.get('/data-centre')
    assert page.status_code == 200
    assert b'Data centre' in page.data
    response = client.get('/api/datasets')
    assert response.status_code == 200
    payload = response.get_json()
    assert payload['available'] is True
    assert payload['datasets']
    assert payload['totals']['datasets'] == len(payload['datasets'])
    assert any(item['id'] == 'planning-nodes' and item['classification'] == 'Approximate + simulated'
               for item in payload['datasets'])
    assert all('source' in item and 'validation' in item and 'record_count' in item
               for item in payload['datasets'])


def test_integrated_planning_tools_spatial_query_coverage_and_scenarios():
    client = app.test_client()
    page = client.get('/planning-tools')
    assert page.status_code == 200
    assert b'URBAN SERVICE COVERAGE' in page.data
    query = client.post('/api/planning/spatial-query', json={'lat': 13.0012, 'lon': 80.2565, 'radius_km': 5})
    assert query.status_code == 200
    assert query.get_json()['radius_km'] == 5
    coverage = client.post('/api/planning/facility-coverage', json={'category': 'All', 'threshold_km': 5})
    assert coverage.status_code == 200
    assert coverage.get_json()['locality_count'] > 0
    saved = client.post('/api/planning/scenarios', json={'name': 'Test scenario', 'config': {'notes': 'unit test'}})
    assert saved.status_code == 201
    scenario_id = saved.get_json()['id']
    listed = client.get('/api/planning/scenarios').get_json()['scenarios']
    assert any(item['id'] == scenario_id for item in listed)
    assert client.delete(f'/api/planning/scenarios/{scenario_id}').status_code == 200


def test_integrated_planning_tools_validate_inputs_and_feature_scenario():
    client = app.test_client()
    assert client.post('/api/planning/spatial-query', json={'lat': 999, 'lon': 0, 'radius_km': 2}).status_code == 400
    assert client.post('/api/planning/facility-coverage', json={'category': 'Hospital', 'threshold_km': 0}).status_code == 400
    feature = client.post('/api/planning/feature-scenario', json={'feature': {'name': 'Tambaram', 'type': 'Locality', 'lat': 12.9249, 'lon': 80.1}})
    assert feature.status_code == 201
    assert feature.get_json()['config']['selected_feature']['name'] == 'Tambaram'
