(() => {
  const $ = (s, root=document) => root.querySelector(s);
  const $$ = (s, root=document) => [...root.querySelectorAll(s)];
  const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const toast = message => { const el=$('#toast'); if(!el)return; el.textContent=message; el.classList.add('show'); setTimeout(()=>el.classList.remove('show'),2600); };

  const savedTheme = localStorage.getItem('smartcity-theme');
  if(savedTheme) document.documentElement.dataset.theme = savedTheme;
  $('#themeToggle')?.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('smartcity-theme', next);
    if(window.drawCityMap) window.drawCityMap();
  });
  $('#menuToggle')?.addEventListener('click', () => $('#sidebar')?.classList.toggle('open'));

  async function loadMap() {
    const svg = $('#cityMap');
    if(!svg) return;
    try {
      const [data, summary] = await Promise.all([fetch('/api/map').then(r=>r.json()),fetch('/api/summary').then(r=>r.json())]);
      window.cityMapData = data;
      $('#statLocalities').textContent=summary.localities;
      $('#statRoads').textContent=summary.road_links;
      $('#statFacilities').textContent=summary.facilities;
      $('#statUtilities').textContent=summary.utility_segments;
      window.drawCityMap = () => drawMap(data);
      drawMap(data);
    } catch(e) { console.error('Smart City map load/render failed:', e); toast('Map could not be rendered. Open Console for details.'); }
  }
  function drawMap(data) {
    const svg=$('#cityMap'); if(!svg)return;
    const ns='http://www.w3.org/2000/svg';
    const make=(tag,attrs,parent)=>{const el=document.createElementNS(ns,tag);Object.entries(attrs||{}).forEach(([k,v])=>el.setAttribute(k,v));parent.appendChild(el);return el;};
    const layers={grid:$('#mapGrid'),roads:$('#roadLayer'),utilities:$('#utilityLayer'),facilities:$('#facilityLayer'),nodes:$('#nodeLayer')};
    Object.values(layers).forEach(g=>g.replaceChildren());
    const active=$$('input[data-layer]:checked').map(x=>x.dataset.layer);
    const lons=data.nodes.map(n=>n.lon),lats=data.nodes.map(n=>n.lat),minX=Math.min(...lons)-.012,maxX=Math.max(...lons)+.012,minY=Math.min(...lats)-.009,maxY=Math.max(...lats)+.009;
    const xy=(lon,lat)=>({x:65+(lon-minX)/(maxX-minX)*870,y:55+(maxY-lat)/(maxY-minY)*535});
    const sea=make('path',{d:'M0 0 H1000 V650 H0 Z',class:'map-sea'},layers.grid);
    make('path',{d:'M0 0 H1000 V650 H0 Z',class:'map-land'},layers.grid);
    const coastPoints=data.nodes.filter(n=>n.core && n.lon>80.235).sort((a,b)=>a.lat-b.lat).map(n=>xy(n.lon,n.lat));
    if(coastPoints.length>2){const d='M'+coastPoints.map(p=>p.x+','+p.y).join(' L')+' L1000 650 L1000 0 Z';make('path',{d,class:'map-coast-fill'},layers.grid);make('path',{d:'M'+coastPoints.map(p=>p.x+','+p.y).join(' L'),class:'map-coastline'},layers.grid);}
    for(let i=0;i<=10;i++){const x=55+i*89,y=45+i*54;make('line',{x1:x,y1:30,x2:x,y2:620,class:'map-grid-line'},layers.grid);make('line',{x1:35,y1:y,x2:965,y2:y,class:'map-grid-line'},layers.grid);}
    if(active.includes('roads')) data.roads.forEach(edge=>{const a=xy(data.nodes.find(n=>n.id===edge.source).lon,data.nodes.find(n=>n.id===edge.source).lat),b=xy(data.nodes.find(n=>n.id===edge.target).lon,data.nodes.find(n=>n.id===edge.target).lat);const line=make('line',{x1:a.x,y1:a.y,x2:b.x,y2:b.y,class:'map-road map-feature','data-name':edge.id},layers.roads);line.addEventListener('click',()=>inspect({type:'Road link',name:edge.id,from:edge.source,to:edge.target,'Estimated distance':edge.cost+' km'}));});
    Object.entries(data.utilities).forEach(([kind,edges])=>{if(!active.includes(kind.toLowerCase()))return;edges.forEach(edge=>{const a=data.nodes.find(n=>n.id===edge.source),b=data.nodes.find(n=>n.id===edge.target),p=xy(a.lon,a.lat),q=xy(b.lon,b.lat);make('line',{x1:p.x,y1:p.y,x2:q.x,y2:q.y,class:'map-utility map-'+kind.toLowerCase()},layers.utilities);});});
    if(active.includes('facilities'))data.facilities.forEach(f=>{const p=xy(f.lon,f.lat),g=make('g',{class:'map-facility','data-name':f.name},layers.facilities);make('circle',{cx:p.x,cy:p.y,r:5},g);const t=make('text',{x:p.x+8,y:p.y-7},g);t.textContent=f.category;g.addEventListener('click',()=>inspect({type:'Facility',name:f.name,category:f.category,locality:f.locality,coordinates:f.lat.toFixed(4)+', '+f.lon.toFixed(4)}));});
    data.nodes.forEach(n=>{const p=xy(n.lon,n.lat),g=make('g',{class:'map-node','data-name':n.id},layers.nodes);make('circle',{cx:p.x,cy:p.y,r:6},g);if(n.core){const t=make('text',{x:p.x+10,y:p.y+4},g);t.textContent=n.id;}g.addEventListener('click',()=>inspect({type:'Locality',name:n.id,latitude:n.lat,longitude:n.lon,description:'Geographic anchor in the local demonstration dataset.'}));});
  }
  function inspect(item){const box=$('#featureInspector');if(!box)return;box.innerHTML=`<div class="eyebrow">${escapeHTML(item.type)}</div><div class="feature-detail"><b>${escapeHTML(item.name)}</b>${Object.entries(item).filter(([k])=>!['type','name'].includes(k)).map(([k,v])=>`<div class="detail-row"><span>${escapeHTML(k)}</span><b>${escapeHTML(v)}</b></div>`).join('')}</div>`;}
  $$('input[data-layer]').forEach(input=>input.addEventListener('change',()=>window.drawCityMap?.()));
  $$('[data-map-action]').forEach(button=>button.addEventListener('click',()=>{if(button.dataset.mapAction==='reset'){$$('input[data-layer]').forEach(x=>x.checked=['roads','facilities'].includes(x.dataset.layer));window.drawCityMap?.();toast('Map layers reset.');}else{const svg=$('#cityMap');svg?.setAttribute('viewBox','0 0 1000 650');toast('Full local extent displayed.');}}));
  loadMap();

  const form=$('#analysisForm');
  if(form){
    form.addEventListener('submit',async event=>{
      event.preventDefault();const button=$('button[type=submit]',form)||$('button',form);button.disabled=true;button.textContent='Calculating…';
      const fd=new FormData(form), payload={};for(const [k,v] of fd.entries()){if(payload[k]!==undefined){payload[k]=Array.isArray(payload[k])?payload[k].concat(v):[payload[k],v];}else payload[k]=v;}
      try{const response=await fetch(form.dataset.endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});const data=await response.json();if(!response.ok)throw new Error(data.error||'Analysis failed');renderResults(data,form.dataset.endpoint);$('#resultStatus').textContent='COMPLETED';toast('Analysis saved to report history.');}
      catch(error){$('#resultContent').innerHTML=`<div class="error-panel"><b>Analysis could not be completed</b><p>${escapeHTML(error.message)}</p></div>`;$('#resultStatus').textContent='CHECK INPUTS';}
      finally{button.disabled=false;button.innerHTML='Run analysis <span>→</span>';}
    });
  }
  function metric(label,value){return `<div class="result-metric"><span>${escapeHTML(label)}</span><b>${escapeHTML(value)}</b></div>`;}
  function list(title,items){if(!items?.length)return '';return `<div class="result-block"><h3>${escapeHTML(title)}</h3><div class="result-list">${items.map(x=>`<div class="result-list-item">${escapeHTML(x[0])}<span>${escapeHTML(x[1])}</span></div>`).join('')}</div></div>`;}
  function renderResults(d,endpoint){let html='';
    if(endpoint.includes('accessibility')){html=`<div class="result-grid">${metric('Shortest route',d.shortest.distance+' km')}${metric('Estimated time',d.travel_minutes_estimate+' min')}${metric('Within 8 km threshold',d.within_threshold?'Yes':'No')}</div>${list('Shortest path',d.shortest.path.map((x,i)=>['Stop '+(i+1),x]))}${d.alternative?list('Alternative route', [['Path',d.alternative.path.join(' → ')],['Distance',d.alternative.distance+' km']]):''}`;}
    else if(endpoint.includes('optimization')){html=`<div class="result-grid">${metric('Baseline cost',d.baseline_cost_units)}${metric('Optimized cost',d.optimized_cost_units)}${metric('Cost reduction',d.savings_units)}</div>${list('Selected MST connections',d.selected.map(e=>[e.source+' — '+e.target,e.cost+' units']))}`;}
    else if(endpoint.includes('conflicts')){html=`<div class="result-grid">${metric('Candidate segments',d.candidate_segments)}${metric('Detected conflicts',d.conflict_count)}${metric('Clearance threshold',d.clearance_m+' m')}</div>${list('Conflict details',d.conflicts.map(c=>[c.utility_a+' '+c.edge_a+' / '+c.utility_b+' '+c.edge_b,c.type+' · '+c.distance_m+' m']))}`;}
    else{html=`<div class="result-grid">${metric('Flow before failure',d.flow_before)}${metric('Flow after failure',d.flow_after)}${metric('Flow reduction',d.reduction_percent+'%')}</div>${list('Failure details',[['Disabled connection',d.failed_edge],['Network components',d.component_count],['Affected sink component',(d.affected_component||[]).join(', ')]])}`;}
    html+=`<div class="result-note">${escapeHTML(d.note||'Results are based on the local demonstration dataset.')}</div><div class="result-actions"><a class="button button-secondary" href="/reports">Open report generator →</a></div>`;$('#resultContent').innerHTML=html;
  }
})();
