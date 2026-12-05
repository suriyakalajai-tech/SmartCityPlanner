(() => {
  const $ = (s, root=document) => root.querySelector(s);
  const $$ = (s, root=document) => [...root.querySelectorAll(s)];
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const toast = message => { const el=$('#toast'); if(!el)return; el.textContent=message; el.classList.add('show'); setTimeout(()=>el.classList.remove('show'),2600); };
  const savedTheme=localStorage.getItem('smartcity-theme');
  if(savedTheme)document.documentElement.dataset.theme=savedTheme;
  $('#themeToggle')?.addEventListener('click',()=>{const next=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=next;localStorage.setItem('smartcity-theme',next);window.drawCityMap?.();});
  $('#menuToggle')?.addEventListener('click',()=>$('#sidebar')?.classList.toggle('open'));

  let mapData=null,leafletMap=null,selectedNode=null,leafletLayers={};
  function featureInfo(item){
    selectedNode=item.name||null;
    const box=$('#featureInspector');if(!box)return;
    box.innerHTML='<div class="eyebrow">'+esc(item.type)+'</div><div class="feature-detail"><b>'+esc(item.name)+'</b>'+
      Object.entries(item).filter(([k])=>!['type','name'].includes(k)).map(([k,v])=>'<div class="detail-row"><span>'+esc(k)+'</span><b>'+esc(v)+'</b></div>').join('')+'</div>';
  }
  function fitMap(){
    if(!leafletMap||!mapData)return;
    const pts=mapData.nodes.filter(n=>n.core).map(n=>[n.lat,n.lon]);
    if(pts.length)leafletMap.fitBounds(L.latLngBounds(pts).pad(.10),{animate:true});
  }
  function drawMap(){
    if(!leafletMap||!mapData)return;
    Object.values(leafletLayers).forEach(layer=>layer.clearLayers());
    const active=new Set($$('input[data-layer]:checked').map(x=>x.dataset.layer));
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
      const [mr,sr]=await Promise.all([fetch('/api/map'),fetch('/api/summary')]);
      if(!mr.ok||!sr.ok)throw new Error('Map service returned '+mr.status+'/'+sr.status);
      mapData=await mr.json();const summary=await sr.json();
      if(!Array.isArray(mapData.nodes)||!Array.isArray(mapData.roads)||!mapData.nodes.length)throw new Error('Local simulation data is empty or malformed');
      $('#statLocalities').textContent=summary.localities;const cells=$('#statPlanningCells');if(cells)cells.textContent=summary.planning_cells??0;$('#statRoads').textContent=summary.road_links;$('#statFacilities').textContent=summary.facilities;$('#statUtilities').textContent=summary.utility_segments;
      leafletMap=L.map('cityLeafletMap',{preferCanvas:true,scrollWheelZoom:true,zoomControl:true}).setView([13.05,80.15],9);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>'}).addTo(leafletMap);
      leafletLayers={roads:L.layerGroup().addTo(leafletMap),utilities:L.layerGroup().addTo(leafletMap),facilities:L.layerGroup().addTo(leafletMap),localities:L.layerGroup().addTo(leafletMap)};
      window.cityMapData=mapData;window.drawCityMap=drawMap;
      leafletMap.on('zoomend',drawMap);fitMap();drawMap();
      setTimeout(()=>leafletMap.invalidateSize(),180);
    }catch(e){console.error('CMA basemap loading failed:',e);toast('Map could not be loaded: '+e.message);}
  }
  $$('input[data-layer]').forEach(x=>x.addEventListener('change',drawMap));
  $$('[data-map-action]').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.mapAction==='reset'){$$('input[data-layer]').forEach(x=>x.checked=['roads','facilities','labels'].includes(x.dataset.layer));}fitMap();drawMap();}));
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
  async function renderAnalysisMap(result,endpoint){
    const panel=$('#analysisMap'),base=$('#analysisBase'),overlay=$('#analysisOverlay');if(!panel||!base||!overlay)return;
    try{
      if(!mapData){const response=await fetch('/api/map');if(!response.ok)throw new Error('Map data unavailable');mapData=await response.json();}
      base.replaceChildren();overlay.replaceChildren();
      const ns='http://www.w3.org/2000/svg',make=(tag,attrs,parent)=>{const el=document.createElementNS(ns,tag);Object.entries(attrs||{}).forEach(([k,v])=>el.setAttribute(k,v));parent.appendChild(el);return el;};
      const lons=mapData.nodes.map(n=>n.lon),lats=mapData.nodes.map(n=>n.lat),minLon=Math.min(...lons),maxLon=Math.max(...lons),minLat=Math.min(...lats),maxLat=Math.max(...lats);
      const xy=(lon,lat)=>[35+(lon-minLon)/(maxLon-minLon)*930,25+(maxLat-lat)/(maxLat-minLat)*370];
      make('rect',{x:0,y:0,width:1000,height:420,class:'analysis-map-land'},base);
      mapData.roads.forEach(e=>{const a=mapData.nodes.find(n=>n.id===e.source),b=mapData.nodes.find(n=>n.id===e.target);if(!a||!b)return;const p=xy(a.lon,a.lat),q=xy(b.lon,b.lat);make('line',{x1:p[0],y1:p[1],x2:q[0],y2:q[1],class:'analysis-road'},base);});
      mapData.nodes.filter(n=>n.core).forEach(n=>{const p=xy(n.lon,n.lat);make('circle',{cx:p[0],cy:p[1],r:2.2,class:'analysis-node'},base);});
      const segment=(coords,cls)=>{if(!coords||coords.length<2)return;const p=coords.map(c=>xy(c[0],c[1]));make('polyline',{points:p.map(v=>v.join(',')).join(' '),class:cls},overlay);};
      if(endpoint.includes('accessibility'))segment(result.route_coordinates,'analysis-route');
      else if(endpoint.includes('optimization'))(result.selected_coordinates||[]).forEach(a=>segment([[a[0],a[1]],[a[2],a[3]]],'analysis-optimized'));
      else if(endpoint.includes('conflicts'))(result.conflicts||[]).slice(0,120).forEach(c=>{segment(c.coordinates_a,'analysis-conflict');segment(c.coordinates_b,'analysis-conflict');});
      else if(endpoint.includes('resilience')){const a=result.failed_edge_coordinates?.[0];if(a)segment([[a[0],a[1]],[a[2],a[3]]],'analysis-failed');}
      panel.hidden=false;$('#analysisMapCaption').textContent=endpoint.includes('accessibility')?'Shortest path highlighted':endpoint.includes('optimization')?'Selected minimum-cost utility corridors highlighted':endpoint.includes('conflicts')?'Detected conflict candidate corridors highlighted':'Disabled network connection highlighted';
    }catch(error){console.error('Analysis map preview failed:',error);panel.hidden=true;}
  }
  function metric(label,value){return '<div class="result-metric"><span>'+esc(label)+'</span><b>'+esc(value)+'</b></div>';}
  function list(title,items){if(!items?.length)return '';return '<div class="result-block"><h3>'+esc(title)+'</h3><div class="result-list">'+items.map(x=>'<div class="result-list-item">'+esc(x[0])+'<span>'+esc(x[1])+'</span></div>').join('')+'</div></div>';}
  function renderResults(d,endpoint){let html='';
    if(endpoint.includes('accessibility'))html='<div class="result-grid">'+metric('Shortest route',d.shortest.distance+' km')+metric('Estimated time',d.travel_minutes_estimate+' min')+metric('Within 8 km threshold',d.within_threshold?'Yes':'No')+'</div>'+list('Shortest path',d.shortest.path.map((x,i)=>['Stop '+(i+1),x]))+(d.alternative?list('Alternative route',[['Path',d.alternative.path.join(' → ')],['Distance',d.alternative.distance+' km']]):'');
    else if(endpoint.includes('optimization'))html='<div class="result-grid">'+metric('Baseline cost',d.baseline_cost_units)+metric('Optimized cost',d.optimized_cost_units)+metric('Cost reduction',d.savings_units)+'</div>'+list('Selected MST connections',d.selected.map(e=>[e.source+' — '+e.target,e.cost+' units']));
    else if(endpoint.includes('conflicts'))html='<div class="result-grid">'+metric('Candidate segments',d.candidate_segments)+metric('Detected conflicts',d.conflict_count)+metric('Clearance threshold',d.clearance_m+' m')+'</div>'+list('Conflict details',d.conflicts.map(c=>[c.utility_a+' '+c.edge_a+' / '+c.utility_b+' '+c.edge_b,c.type+' · '+c.distance_m+' m']));
    else html='<div class="result-grid">'+metric('Flow before failure',d.flow_before)+metric('Flow after failure',d.flow_after)+metric('Flow reduction',d.reduction_percent+'%')+'</div>'+list('Failure details',[['Disabled connection',d.failed_edge],['Network components',d.component_count],['Affected sink component',(d.affected_component||[]).join(', ')]]);
    html+='<div class="result-note">'+esc(d.note||'Results use local demonstration data.')+'</div><div class="result-actions"><a class="button button-secondary" href="/reports">Open report generator →</a></div>';$('#resultContent').innerHTML=html;
  }
})();