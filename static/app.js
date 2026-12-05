(() => {
  const $ = (s, root=document) => root.querySelector(s);
  const $$ = (s, root=document) => [...root.querySelectorAll(s)];
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const toast = message => { const el=$('#toast'); if(!el)return; el.textContent=message; el.classList.add('show'); setTimeout(()=>el.classList.remove('show'),2600); };
  const savedTheme=localStorage.getItem('smartcity-theme');
  if(savedTheme)document.documentElement.dataset.theme=savedTheme;
  $('#themeToggle')?.addEventListener('click',()=>{const next=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=next;localStorage.setItem('smartcity-theme',next);window.drawCityMap?.();});
  $('#menuToggle')?.addEventListener('click',()=>$('#sidebar')?.classList.toggle('open'));

  let mapData=null, baseBounds={x:0,y:0,w:1000,h:650}, currentBounds={...baseBounds}, panStart=null, selectedNode=null;
  const svgNS='http://www.w3.org/2000/svg';
  const make=(tag,attrs,parent)=>{const el=document.createElementNS(svgNS,tag);Object.entries(attrs||{}).forEach(([k,v])=>el.setAttribute(k,v));parent.appendChild(el);return el;};
  const setBounds=b=>{currentBounds=b;$('#cityMap')?.setAttribute('viewBox',[b.x,b.y,b.w,b.h].join(' '));};
  function fitMap(){setBounds({...baseBounds});}
  function xy(lon,lat){
    const nodes=mapData.nodes, lons=nodes.map(n=>n.lon), lats=nodes.map(n=>n.lat);
    const minLon=Math.min(...lons)-.035,maxLon=Math.max(...lons)+.035,minLat=Math.min(...lats)-.045,maxLat=Math.max(...lats)+.045;
    const aspect=Math.cos(12.95*Math.PI/180);
    return {x:70+((lon-minLon)*aspect)/((maxLon-minLon)*aspect)*860,y:48+(maxLat-lat)/(maxLat-minLat)*550};
  }
  function featureInfo(item){
    selectedNode=item.name||null;
    const box=$('#featureInspector');if(!box)return;
    box.innerHTML='<div class="eyebrow">'+esc(item.type)+'</div><div class="feature-detail"><b>'+esc(item.name)+'</b>'+
      Object.entries(item).filter(([k])=>!['type','name'].includes(k)).map(([k,v])=>'<div class="detail-row"><span>'+esc(k)+'</span><b>'+esc(v)+'</b></div>').join('')+'</div>';
    if(mapData)drawMap();
  }
  function drawMap(){
    if(!mapData)return;
    const layers={grid:$('#mapGrid'),roads:$('#roadLayer'),utilities:$('#utilityLayer'),facilities:$('#facilityLayer'),nodes:$('#nodeLayer')};
    Object.values(layers).forEach(g=>g?.replaceChildren());
    const active=new Set($$('input[data-layer]:checked').map(x=>x.dataset.layer));
    // A geographic reference canvas, not a falsely precise CMA boundary.
    make('rect',{x:0,y:0,width:1000,height:650,class:'map-sea'},layers.grid);
    make('path',{d:'M0 0 H1000 V650 H0 Z',class:'map-land'},layers.grid);
    // Draw a derived locality-coverage envelope, explicitly not an official CMA boundary.
    const points=mapData.nodes.filter(n=>n.core).map(n=>[n.lon,n.lat]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    const cross=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
    const lower=[],upper=[];
    for(const p of points){while(lower.length>=2&&cross(lower[lower.length-2],lower[lower.length-1],p)<=0)lower.pop();lower.push(p);}
    for(const p of [...points].reverse()){while(upper.length>=2&&cross(upper[upper.length-2],upper[upper.length-1],p)<=0)upper.pop();upper.push(p);}
    const hull=lower.slice(0,-1).concat(upper.slice(0,-1)).map(p=>xy(p[0],p[1]));
    if(hull.length>2)make('path',{d:'M'+hull.map(p=>p.x+','+p.y).join(' L')+' Z',class:'map-coverage-envelope'},layers.grid);
    const coast=[[80.32,13.30],[80.305,13.18],[80.292,13.08],[80.276,13.00],[80.265,12.93],[80.247,12.86],[80.225,12.78],[80.205,12.70],[80.19,12.62],[80.17,12.53]].map(p=>xy(p[0],p[1]));
    const coastD='M'+coast.map(p=>p.x+','+p.y).join(' L');
    make('path',{d:coastD+' L1000 650 L1000 0 Z',class:'map-water-fill'},layers.grid);
    make('path',{d:coastD,class:'map-coastline'},layers.grid);
    for(let i=0;i<=10;i++){const x=60+i*88,y=36+i*57;make('line',{x1:x,y1:25,x2:x,y2:625,class:'map-grid-line'},layers.grid);make('line',{x1:35,y1:y,x2:965,y2:y,class:'map-grid-line'},layers.grid);}
    make('text',{x:825,y:82,class:'map-region-label'},layers.grid).textContent='BAY OF BENGAL';
    [['RANIPET',175,115],['TIRUVALLUR',300,225],['CHENNAI',665,320],['KANCHEEPURAM',310,500],['CHENGALPATTU',590,535]].forEach(([t,x,y])=>{const e=make('text',{x,y,class:'map-district-label'},layers.grid);e.textContent=t;});
    const nodes=new Map(mapData.nodes.map(n=>[n.id,n]));
    if(active.has('roads'))mapData.roads.forEach(e=>{const a=nodes.get(e.source),b=nodes.get(e.target);if(!a||!b)return;const p=xy(a.lon,a.lat),q=xy(b.lon,b.lat);const line=make('line',{x1:p.x,y1:p.y,x2:q.x,y2:q.y,class:'map-road map-feature','data-name':e.id},layers.roads);line.addEventListener('click',()=>featureInfo({type:'Road link',name:e.id,from:e.source,to:e.target,'Estimated distance':e.cost+' km'}));});
    Object.entries(mapData.utilities).forEach(([kind,edges])=>{if(!active.has(kind.toLowerCase()))return;edges.forEach(e=>{const a=nodes.get(e.source),b=nodes.get(e.target);if(!a||!b)return;const p=xy(a.lon,a.lat),q=xy(b.lon,b.lat);make('line',{x1:p.x,y1:p.y,x2:q.x,y2:q.y,class:'map-utility map-'+kind.toLowerCase()},layers.utilities);});});
    if(active.has('facilities'))mapData.facilities.forEach(f=>{const p=xy(f.lon,f.lat),g=make('g',{class:'map-facility','data-name':f.name},layers.facilities);make('circle',{cx:p.x,cy:p.y,r:5},g);g.addEventListener('click',()=>featureInfo({type:'Facility',name:f.name,category:f.category,locality:f.locality,coordinates:f.lat.toFixed(4)+', '+f.lon.toFixed(4)}));});
    const priorityLabels=new Set(['Tiruvottiyur','Avadi','Ponneri','Gummidipoondi','Tiruvallur','Tiruttani','Arakkonam','Kanchipuram','Sriperumbudur','Poonamallee','Chengalpattu','Maraimalai Nagar','Guduvancheri','Mamallapuram','Kelambakkam','Tambaram','Thiruvanmiyur','Adyar','Guindy','Anna Nagar','Ambattur','Porur','Koyambedu']);
    const showAllLabels=currentBounds.w<560;
    mapData.nodes.forEach(n=>{const p=xy(n.lon,n.lat),g=make('g',{class:'map-node'+(selectedNode===n.id?' selected':''),'data-name':n.id},layers.nodes);make('circle',{cx:p.x,cy:p.y,r:n.core?4.2:2.2},g);if(n.core&&active.has('labels')&&(showAllLabels||priorityLabels.has(n.id))){const t=make('text',{x:p.x+7,y:p.y-6,class:'map-node-label'},g);t.textContent=n.id;}g.addEventListener('click',()=>featureInfo({type:'Locality',name:n.id,latitude:n.lat.toFixed(5),longitude:n.lon.toFixed(5),classification:n.core?'Named locality':'Synthetic planning sector'}));});
  }
  async function loadMap(){
    if(!$('#cityMap'))return;
    try{
      const [mr,sr]=await Promise.all([fetch('/api/map'),fetch('/api/summary')]);
      if(!mr.ok||!sr.ok)throw new Error('Map service returned '+mr.status+'/'+sr.status);
      mapData=await mr.json();const summary=await sr.json();
      if(!Array.isArray(mapData.nodes)||!Array.isArray(mapData.roads)||!mapData.nodes.length)throw new Error('Map dataset is empty or malformed');
      $('#statLocalities').textContent=summary.localities;$('#statRoads').textContent=summary.road_links;$('#statFacilities').textContent=summary.facilities;$('#statUtilities').textContent=summary.utility_segments;
      window.cityMapData=mapData;window.drawCityMap=drawMap;fitMap();drawMap();
    }catch(e){console.error('CMA map loading/rendering failed:',e);toast('Map could not be rendered: '+e.message);}
  }
  $$('input[data-layer]').forEach(x=>x.addEventListener('change',drawMap));
  $$('[data-map-action]').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.mapAction==='reset'){$$('input[data-layer]').forEach(x=>x.checked=['roads','facilities','labels'].includes(x.dataset.layer));}fitMap();drawMap();}));
  $('#localitySearch')?.addEventListener('change',e=>{if(!mapData)return;const n=mapData.nodes.find(x=>x.id.toLowerCase()===e.target.value.trim().toLowerCase());if(!n){toast('Choose a locality from the list.');return;}const p=xy(n.lon,n.lat),w=260,h=190;setBounds({x:Math.max(0,Math.min(1000-w,p.x-w/2)),y:Math.max(0,Math.min(650-h,p.y-h/2)),w,h});featureInfo({type:'Locality',name:n.id,latitude:n.lat.toFixed(5),longitude:n.lon.toFixed(5),classification:n.core?'Named locality':'Synthetic planning sector'});});
  const mapSvg=$('#cityMap');
  mapSvg?.addEventListener('wheel',e=>{e.preventDefault();const factor=e.deltaY<0?.82:1.22,w=Math.min(1000,currentBounds.w*factor),h=Math.min(650,currentBounds.h*factor),cx=currentBounds.x+currentBounds.w/2,cy=currentBounds.y+currentBounds.h/2;setBounds({x:Math.max(0,Math.min(1000-w,cx-w/2)),y:Math.max(0,Math.min(650-h,cy-h/2)),w,h});},{passive:false});
  mapSvg?.addEventListener('pointerdown',e=>{if(e.target.closest('.map-node,.map-facility,.map-feature'))return;panStart={x:e.clientX,y:e.clientY,b:{...currentBounds}};mapSvg.setPointerCapture(e.pointerId);});
  mapSvg?.addEventListener('pointermove',e=>{if(!panStart)return;const r=mapSvg.getBoundingClientRect(),dx=(e.clientX-panStart.x)/r.width*panStart.b.w,dy=(e.clientY-panStart.y)/r.height*panStart.b.h;setBounds({x:Math.max(0,Math.min(1000-panStart.b.w,panStart.b.x-dx)),y:Math.max(0,Math.min(650-panStart.b.h,panStart.b.y-dy)),w:panStart.b.w,h:panStart.b.h});});
  ['pointerup','pointercancel','lostpointercapture'].forEach(ev=>mapSvg?.addEventListener(ev,()=>panStart=null));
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