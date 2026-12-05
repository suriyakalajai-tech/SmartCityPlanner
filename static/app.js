(() => {
  const $ = (s, root=document) => root.querySelector(s);
  const $$ = (s, root=document) => [...root.querySelectorAll(s)];
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const toast = message => { const el=$('#toast'); if(!el)return; el.textContent=message; el.classList.add('show'); setTimeout(()=>el.classList.remove('show'),2600); };
  const savedTheme=localStorage.getItem('smartcity-theme');
  if(savedTheme)document.documentElement.dataset.theme=savedTheme;
  $('#themeToggle')?.addEventListener('click',()=>{const next=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=next;localStorage.setItem('smartcity-theme',next);window.drawCityMap?.();});
  $('#menuToggle')?.addEventListener('click',()=>$('#sidebar')?.classList.toggle('open'));

  let mapData=null,realGeoData=null,demoLayersData=null,leafletMap=null,selectedNode=null,leafletLayers={};
  function featureInfo(item){
    selectedNode=item.name||null;
    const box=$('#featureInspector');if(!box)return;
    box.innerHTML='<div class="eyebrow">'+esc(item.type)+'</div><div class="feature-detail"><b>'+esc(item.name)+'</b>'+
      Object.entries(item).filter(([k])=>!['type','name'].includes(k)).map(([k,v])=>'<div class="detail-row"><span>'+esc(k)+'</span><b>'+esc(v)+'</b></div>').join('')+'</div>';
  }
  function fitMap(){
    if(!leafletMap||!mapData)return;
    const suppliedBounds=leafletLayers.cma?.getBounds?.();
    const importedBounds=leafletLayers.boundary?.getBounds?.();
    const bounds=suppliedBounds?.isValid?.()?suppliedBounds:importedBounds;
    if(bounds?.isValid?.())leafletMap.fitBounds(bounds.pad(.06),{animate:true});
    else {const pts=mapData.nodes.filter(n=>n.core).map(n=>[n.lat,n.lon]);if(pts.length)leafletMap.fitBounds(L.latLngBounds(pts).pad(.10),{animate:true});}
  }
  function drawSuppliedLayers(active){
    const layers=demoLayersData?.layers;if(!layers)return;
    const definitions=[
      ['cma','cma',{color:'#0c756d',weight:3,fillColor:'#54b9a5',fillOpacity:.025,dashArray:'8 5'}],
      ['wards','wards',{color:'#536f87',weight:.75,opacity:.72,fillColor:'#83a9c8',fillOpacity:.035}],
      ['supplied-roads','roads',feature=>{const h=feature.properties?.highway;const major=['motorway','trunk','primary','secondary'].includes(h);return {color:major?'#d58a36':'#718796',weight:major?2.1:1,opacity:major ? 0.88 : 0.55};}],
      ['rivers','rivers',{color:'#168fc4',weight:2.8,opacity:.88}],
      ['lakes','lakes',{color:'#2b9ac5',weight:1,fillColor:'#55b6d5',fillOpacity:.32}],
      ['flood-risk','flood_risk',{color:'#b83c47',weight:1,fillColor:'#e35a62',fillOpacity:.78}],
      ['metro','metro',{color:'#7d5ac7',weight:3.2,opacity:.9}],
      ['bus-stops','bus_stops',{color:'#fff',weight:1,fillColor:'#178b70',fillOpacity:.9}],
      ['public-facilities','facilities',{color:'#fff',weight:1,fillColor:'#326db2',fillOpacity:.92}],
      ['stormwater-mapped','stormwater',{color:'#0b9b91',weight:2.2,opacity:.78}],
      ['power-lines','electricity',{color:'#d49a27',weight:2.4,opacity:.9}],
      ['proposed-water','proposed_water',{color:'#168fd0',weight:3,opacity:.9,dashArray:'7 6'}],
      ['buildings','buildings',{color:'#6d7d8b',weight:.55,fillColor:'#9caab4',fillOpacity:.22}]
    ];
    definitions.forEach(([toggle,dataKey,style])=>{
      if(!active.has(toggle))return;
      const fc=layers[dataKey];const groupMap={roads:leafletLayers.roadsOsm,flood_risk:leafletLayers.floodRisk,bus_stops:leafletLayers.busStops,facilities:leafletLayers.facilitiesSupplied,proposed_water:leafletLayers.proposedWater};const group=groupMap[dataKey]||leafletLayers[dataKey];if(!fc||!group)return;
      L.geoJSON(fc,{
        style,
        pointToLayer:(feature,latlng)=>L.circleMarker(latlng,{radius:dataKey==='flood_risk'?5:dataKey==='bus_stops'?3.5:5,color:'#fff',weight:1,fillColor:dataKey==='flood_risk'?'#d94c58':dataKey==='bus_stops'?'#178b70':'#326db2',fillOpacity:.9}),
        onEachFeature:(feature,layer)=>{
          const p=feature.properties||{};
          const name=p.name||p.rivname||p.wbname||p.route_name||p['Stop Name']||p.cond_id||p.feature_id||p.ward||p.id||dataKey;
          const details=Object.entries(p).filter(([k,v])=>v!==null&&v!==''&&k!=='height_source').slice(0,7);
          const html='<b>'+esc(name)+'</b><br>'+details.map(([k,v])=>'<span>'+esc(k.replaceAll('_',' '))+': '+esc(v)+'</span>').join('<br>')+'<br><small>'+esc(fc.classification||'supplied dataset')+'</small>';
          layer.bindPopup(html);
          layer.on('click',()=>featureInfo({type:dataKey.replaceAll('_',' '),name,...Object.fromEntries(details)}));
        }
      }).addTo(group);
    });
  }
  function drawMap(){
    if(!leafletMap||!mapData)return;
    Object.values(leafletLayers).forEach(layer=>layer.clearLayers());
    const active=new Set($$('input[data-layer]:checked').map(x=>x.dataset.layer));
    drawSuppliedLayers(active);
    if(realGeoData?.available){
      if(active.has('boundary')&&realGeoData.boundary)L.geoJSON(realGeoData.boundary,{style:{color:'#167b74',weight:3,opacity:.95,fillColor:'#45a99b',fillOpacity:.055,dashArray:'7 5'}}).addTo(leafletLayers.boundary);
      if(active.has('real-roads')&&realGeoData.roads?.features?.length)L.geoJSON(realGeoData.roads,{style:feature=>{const h=feature.properties?.highway;const major=['motorway','trunk','primary'].includes(h);return {color:major?'#d18a35':'#547c88',weight:major ? 2.4 : 1.1,opacity:major ? 0.9 : 0.56};}}).addTo(leafletLayers.realRoads);
    }
    const nodes=new Map(mapData.nodes.map(n=>[n.id,n]));
    if(active.has('roads'))mapData.roads.forEach(e=>{
      const a=nodes.get(e.source),b=nodes.get(e.target);if(!a||!b)return;
      L.polyline([[a.lat,a.lon],[b.lat,b.lon]],{color:'#8796a4',weight:2,opacity:.48,interactive:true})
       .bindPopup('<b>Simulated planning link</b><br>'+esc(e.source)+' ↔ '+esc(e.target)+'<br>Model distance: '+esc(e.cost)+' km').addTo(leafletLayers.roads);
    });
    Object.entries(mapData.utilities).forEach(([kind,edges])=>{
      const key=kind.toLowerCase();if(!active.has(key))return;
      const colors={water:'#159bd0',electricity:'#d69a22',drainage:'#079b83'};
      edges.forEach(e=>{const a=nodes.get(e.source),b=nodes.get(e.target);if(!a||!b)return;
        L.polyline([[a.lat,a.lon],[b.lat,b.lon]],{color:colors[key]||'#168b9d',weight:3,opacity:.82})
         .bindPopup('<b>Simulated '+esc(kind)+' corridor</b><br>'+esc(e.source)+' ↔ '+esc(e.target)).addTo(leafletLayers.utilities);
      });
    });
    if(active.has('facilities'))mapData.facilities.forEach(f=>{
      L.circleMarker([f.lat,f.lon],{radius:6,color:'#fff',weight:1.5,fillColor:'#326db2',fillOpacity:.95})
       .bindPopup('<b>'+esc(f.name)+'</b><br>'+esc(f.category)+'<br>'+esc(f.locality))
       .on('click',()=>featureInfo({type:'Facility',name:f.name,category:f.category,locality:f.locality,coordinates:f.lat.toFixed(5)+', '+f.lon.toFixed(5)}))
       .addTo(leafletLayers.facilities);
    });
    mapData.nodes.filter(n=>n.core).forEach(n=>{
      const marker=L.circleMarker([n.lat,n.lon],{radius:4,color:'#fff',weight:1.2,fillColor:'#244f7d',fillOpacity:1});
      marker.bindPopup('<b>'+esc(n.id)+'</b><br>Approximate locality anchor<br>Planning links are simulated');
      marker.on('click',()=>featureInfo({type:'Locality',name:n.id,latitude:n.lat.toFixed(5),longitude:n.lon.toFixed(5),classification:'Approximate demonstration anchor'}));
      marker.addTo(leafletLayers.localities);
      if(active.has('labels')&&leafletMap.getZoom()>=10)marker.bindTooltip(esc(n.id),{direction:'top',offset:[0,-5],opacity:.9});
    });
  }
  async function loadMap(){
    if(!$('#cityLeafletMap'))return;
    try{
      if(!window.L)throw new Error('The map library did not load. Check your internet connection and refresh.');
      const [mr,sr,gr,dr]=await Promise.all([fetch('/api/map'),fetch('/api/summary'),fetch('/api/geodata'),fetch('/api/demo-layers')]);
      if(!mr.ok||!sr.ok)throw new Error('Map service returned '+mr.status+'/'+sr.status);
      mapData=await mr.json();const summary=await sr.json();realGeoData=gr.ok?await gr.json():{available:false};
      demoLayersData=dr.ok?await dr.json():{available:false,layers:{}};
      if(!demoLayersData.available)console.warn('Supplied GIS demo bundle unavailable:',demoLayersData.error||dr.status);
      if(!Array.isArray(mapData.nodes)||!Array.isArray(mapData.roads)||!mapData.nodes.length)throw new Error('Local simulation data is empty or malformed');
      $('#statLocalities').textContent=summary.localities;const cells=$('#statPlanningCells');if(cells)cells.textContent=summary.planning_cells??0;$('#statRoads').textContent=summary.road_links;$('#statFacilities').textContent=summary.facilities;$('#statUtilities').textContent=summary.utility_segments;
      leafletMap=L.map('cityLeafletMap',{preferCanvas:true,scrollWheelZoom:true,zoomControl:true}).setView([13.05,80.15],9);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>'}).addTo(leafletMap);
      leafletLayers={
        boundary:L.layerGroup().addTo(leafletMap),realRoads:L.layerGroup().addTo(leafletMap),
        cma:L.layerGroup().addTo(leafletMap),wards:L.layerGroup().addTo(leafletMap),
        roadsOsm:L.layerGroup().addTo(leafletMap),rivers:L.layerGroup().addTo(leafletMap),
        lakes:L.layerGroup().addTo(leafletMap),floodRisk:L.layerGroup().addTo(leafletMap),
        metro:L.layerGroup().addTo(leafletMap),busStops:L.layerGroup().addTo(leafletMap),
        facilitiesSupplied:L.layerGroup().addTo(leafletMap),stormwater:L.layerGroup().addTo(leafletMap),
        electricity:L.layerGroup().addTo(leafletMap),proposedWater:L.layerGroup().addTo(leafletMap),
        buildings:L.layerGroup().addTo(leafletMap),roads:L.layerGroup().addTo(leafletMap),
        utilities:L.layerGroup().addTo(leafletMap),facilities:L.layerGroup().addTo(leafletMap),
        localities:L.layerGroup().addTo(leafletMap)
      };
      window.cityMapData=mapData;window.realGeoData=realGeoData;window.demoLayersData=demoLayersData;window.drawCityMap=drawMap;
      leafletMap.on('zoomend',drawMap);drawMap();fitMap();
      if(!realGeoData?.available){const realRoadToggle=$('input[data-layer="real-roads"]');if(realRoadToggle)realRoadToggle.checked=false;const demoRoadToggle=$('input[data-layer="roads"]');if(demoRoadToggle)demoRoadToggle.checked=true;drawMap();}
      const status=$('.data-provenance');if(status){const supplied=Object.values(demoLayersData?.layers||{}).reduce((n,x)=>n+(x.features?.length||0),0);status.textContent=`SUPPLIED GIS · ${Object.keys(demoLayersData?.layers||{}).length} LAYERS · ${supplied.toLocaleString()} FEATURES`;}const note=$('#datasetStatus');if(note)note.textContent=demoLayersData?.manifest?.notice||'Supplied GIS data is a compact, partial demonstration subset.';
      setTimeout(()=>leafletMap.invalidateSize(),180);
    }catch(e){console.error('CMA basemap loading failed:',e);toast('Map could not be loaded: '+e.message);}
  }
  $$('input[data-layer]').forEach(x=>x.addEventListener('change',drawMap));
  $$('[data-map-action]').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.mapAction==='reset'){$$('input[data-layer]').forEach(x=>x.checked=['cma','wards','rivers','roads','facilities','labels'].includes(x.dataset.layer));}fitMap();drawMap();}));
  $('#localitySearch')?.addEventListener('change',e=>{
    if(!mapData||!leafletMap)return;
    const n=mapData.nodes.find(x=>x.id.toLowerCase()===e.target.value.trim().toLowerCase());
    if(!n){toast('Choose a locality from the list.');return;}
    leafletMap.flyTo([n.lat,n.lon],13,{duration:.8});
    const marker=L.circleMarker([n.lat,n.lon],{radius:8,color:'#f0a52b',weight:3,fillColor:'#fff',fillOpacity:1}).addTo(leafletMap);
    marker.bindPopup('<b>'+esc(n.id)+'</b><br>Approximate locality anchor').openPopup();
    featureInfo({type:'Locality',name:n.id,latitude:n.lat.toFixed(5),longitude:n.lon.toFixed(5),classification:'Approximate demonstration anchor'});
    setTimeout(()=>leafletMap.removeLayer(marker),5000);
  });
  loadMap();
  const form=$('#analysisForm');
  if(form)form.addEventListener('submit',async event=>{
    event.preventDefault();const button=$('button[type=submit]',form)||$('button',form);button.disabled=true;const original=button.innerHTML;button.textContent='Calculating…';
    const fd=new FormData(form),payload={};for(const [k,v] of fd.entries()){if(payload[k]!==undefined)payload[k]=Array.isArray(payload[k])?payload[k].concat(v):[payload[k],v];else payload[k]=v;}
    try{const response=await fetch(form.dataset.endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});const data=await response.json();if(!response.ok)throw new Error(data.error||'Analysis failed');renderResults(data,form.dataset.endpoint);await renderAnalysisMap(data,form.dataset.endpoint);$('#resultStatus').textContent='COMPLETED';toast('Analysis saved to report history.');}
    catch(error){$('#resultContent').innerHTML='<div class="error-panel"><b>Analysis could not be completed</b><p>'+esc(error.message)+'</p></div>';$('#resultStatus').textContent='CHECK INPUTS';}
    finally{button.disabled=false;button.innerHTML=original;}
  });
  let analysisMapInstance=null,analysisGeoData=null;
  async function renderAnalysisMap(result,endpoint){
    const panel=$('#analysisMap'),host=$('#analysisLeafletMap');if(!panel||!host)return;
    try{
      if(!window.L)throw new Error('Leaflet did not load. Check your internet connection.');
      if(!mapData){const response=await fetch('/api/map');if(!response.ok)throw new Error('Geographic data unavailable');mapData=await response.json();}
      if(analysisMapInstance){analysisMapInstance.remove();analysisMapInstance=null;}
      analysisMapInstance=L.map(host,{preferCanvas:true,scrollWheelZoom:false}).setView([13.05,80.15],9);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>'}).addTo(analysisMapInstance);
      if(!analysisGeoData){const gr=await fetch('/api/geodata');analysisGeoData=gr.ok?await gr.json():{available:false};}
      if(analysisGeoData.available){
        if(analysisGeoData.boundary)L.geoJSON(analysisGeoData.boundary,{style:{color:'#167b74',weight:2,fillOpacity:.025,dashArray:'6 5'}}).addTo(analysisMapInstance);
        if(analysisGeoData.roads?.features?.length)L.geoJSON(analysisGeoData.roads,{style:feature=>({color:['motorway','trunk','primary'].includes(feature.properties?.highway)?'#b47b35':'#66838a',weight:['motorway','trunk','primary'].includes(feature.properties?.highway)?2:1,opacity:.48})}).addTo(analysisMapInstance);
      }
      const nodes=new Map(mapData.nodes.map(n=>[n.id,n])),bounds=[];
      const line=(coords,style)=>{if(!Array.isArray(coords)||coords.length<2)return;const pts=coords.map(p=>[p[1],p[0]]);pts.forEach(p=>bounds.push(p));L.polyline(pts,style).addTo(analysisMapInstance);};
      const point=(name,color)=>{const n=nodes.get(name);if(!n)return;L.circleMarker([n.lat,n.lon],{radius:7,color:'#fff',weight:2,fillColor:color,fillOpacity:1}).bindTooltip(esc(name)).addTo(analysisMapInstance);bounds.push([n.lat,n.lon]);};
      mapData.nodes.filter(n=>n.core).forEach(n=>L.circleMarker([n.lat,n.lon],{radius:2.5,color:'#fff',weight:1,fillColor:'#607d8b',fillOpacity:.7,interactive:false}).addTo(analysisMapInstance));
      if(endpoint.includes('accessibility')){line(result.route_coordinates,{color:'#e58a2b',weight:6,opacity:.95});point(result.origin,'#147d64');point(result.destination_locality,'#d65b50');}
      else if(endpoint.includes('optimization'))(result.selected_coordinates||[]).forEach(a=>line([[a[0],a[1]],[a[2],a[3]]],{color:'#168fa9',weight:3.5,opacity:.88}));
      else if(endpoint.includes('conflicts'))(result.conflicts||[]).slice(0,250).forEach(x=>{line(x.coordinates_a,{color:'#d94f54',weight:4,opacity:.9});line(x.coordinates_b,{color:'#e69a39',weight:4,opacity:.9});});
      else {const a=result.failed_edge_coordinates?.[0];if(a)line([[a[0],a[1]],[a[2],a[3]]],{color:'#d34450',weight:7,dashArray:'9 7'});point(result.source,'#147d64');point(result.sink,'#d65b50');}
      if(!bounds.length)mapData.nodes.filter(n=>n.core).forEach(n=>bounds.push([n.lat,n.lon]));
      if(bounds.length)analysisMapInstance.fitBounds(L.latLngBounds(bounds).pad(.18),{maxZoom:13});
      panel.hidden=false;
      $('#analysisMapCaption').textContent=endpoint.includes('accessibility')?'Shortest path shown over OpenStreetMap.':endpoint.includes('optimization')?'Selected utility corridors shown over OpenStreetMap; alignments are simulated.':endpoint.includes('conflicts')?(result.conflict_count===0?'No conflicts detected at this clearance. The map shows the checked study area.':'Detected candidate corridors shown over OpenStreetMap; alignments are simulated.'):'Disabled connection and endpoints shown over OpenStreetMap; capacities are simulated.';
      setTimeout(()=>analysisMapInstance?.invalidateSize(),120);
    }catch(error){console.error('Analysis geographic map failed:',error);panel.hidden=false;host.innerHTML='<div class="map-load-message">Geographic map unavailable: '+esc(error.message)+'</div>';}
  }
  function metric(label,value){return '<div class="result-metric"><span>'+esc(label)+'</span><b>'+esc(value)+'</b></div>';}
  function list(title,items,emptyMessage='No matching records were returned.'){return '<div class="result-block"><h3>'+esc(title)+'</h3>'+(items?.length?'<div class="result-list">'+items.map(x=>'<div class="result-list-item">'+esc(x[0])+'<span>'+esc(x[1])+'</span></div>').join('')+'</div>':'<p class="result-empty">'+esc(emptyMessage)+'</p>')+'</div>';}
  function visualBars(title,items){
    const max=Math.max(1,...items.map(x=>Number(x.value)||0));
    return '<div class="result-visual"><div class="result-visual-title">'+esc(title)+'</div>'+items.map(x=>{
      const value=Math.max(0,Number(x.value)||0),width=Math.max(value>0?2:0,Math.min(100,value/max*100));
      return '<div class="result-bar-row"><div><span>'+esc(x.label)+'</span><b>'+esc(x.display??value)+'</b></div><div class="result-bar-track"><i class="'+esc(x.kind||'')+'" style="width:'+width.toFixed(1)+'%"></i></div></div>';
    }).join('')+'</div>';
  }
  function routeStrip(path){
    return '<div class="result-visual"><div class="result-visual-title">Route sequence · '+path.length+' stops</div><div class="route-strip">'+path.map((name,i)=>'<span class="route-step"><i>'+ (i+1) +'</i>'+esc(name)+'</span>').join('<b class="route-arrow">→</b>')+'</div></div>';
  }
  function renderResults(d,endpoint){let html='';
    if(endpoint.includes('accessibility')){
      const path=d.shortest?.path||[];
      html='<div class="result-grid">'+metric('Shortest route',d.shortest.distance+' km')+metric('Estimated time',d.travel_minutes_estimate+' min')+metric('Within 8 km threshold',d.within_threshold?'Yes':'No')+'</div>'+routeStrip(path)+list('Alternative route',d.alternative?[['Path',d.alternative.path.join(' → ')],['Distance',d.alternative.distance+' km']]:[],'No distinct alternative route was found.');
    }else if(endpoint.includes('optimization')){
      const baseline=Number(d.baseline_cost_units)||0,optimized=Number(d.optimized_cost_units)||0;
      html='<div class="result-grid">'+metric('Baseline cost',d.baseline_cost_units)+metric('Optimized cost',d.optimized_cost_units)+metric('Cost reduction',d.savings_units)+'</div>'+visualBars('Candidate design vs optimized network',[{label:'Baseline candidate',value:baseline,display:baseline+' units',kind:'baseline'},{label:'Optimized connection set',value:optimized,display:optimized+' units',kind:'optimized'}])+list('Selected MST connections',(d.selected||[]).slice(0,30).map(e=>[e.source+' — '+e.target,e.cost+' units']));
    }else if(endpoint.includes('conflicts')){
      const high=(d.conflicts||[]).filter(x=>x.severity==='High').length,review=(d.conflicts||[]).filter(x=>x.severity!=='High').length;
      html='<div class="result-grid">'+metric('Candidate segments',d.candidate_segments)+metric('Detected conflicts',d.conflict_count)+metric('Clearance threshold',d.clearance_m+' m')+'</div>'+visualBars('Screening results',[{label:'High severity',value:high,display:high,kind:'high'},{label:'Review required',value:review,display:review,kind:'review'}])+list('Conflict details',(d.conflicts||[]).slice(0,40).map(x=>[x.utility_a+' '+x.edge_a+' / '+x.utility_b+' '+x.edge_b,x.severity+' · '+x.distance_m+' m']),'No conflicts detected at this clearance. Zero is a valid checked result.');
    }else{
      const before=Number(d.flow_before)||0,after=Number(d.flow_after)||0;
      html='<div class="result-grid">'+metric('Flow before failure',d.flow_before)+metric('Flow after failure',d.flow_after)+metric('Flow reduction',d.reduction_percent+'%')+'</div>'+visualBars('Network capacity comparison',[{label:'Before selected link failure',value:before,display:before,kind:'baseline'},{label:'After selected link failure',value:after,display:after,kind:'high'}])+list('Failure details',[['Disabled connection',d.failed_edge],['Network components',d.component_count],['Affected sink component',(d.affected_component||[]).join(', ')||'None reported']]);
    }
    html+='<div class="result-note">0 means the analysis ran and found none; an em dash means a value is unavailable. '+esc(d.note||'Results use local demonstration data.')+'</div><div class="result-actions"><a class="button button-secondary" href="/reports">Open report generator →</a></div>';$('#resultContent').innerHTML=html;
  }
})();