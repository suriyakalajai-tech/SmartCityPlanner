import * as THREE from './vendor/three.module.js';

(() => {
  const host = document.getElementById('utilityModel');
  if (!host) return;
  const selection = document.getElementById('modelSelection');
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xeaf0f6);
  scene.fog = new THREE.Fog(0xeaf0f6, 115, 205);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 320);
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  } catch (error) {
    console.error('3D viewer initialization failed:', error);
    host.innerHTML = '<div class="sc-model-fallback">The 3D viewer could not start because WebGL is unavailable or blocked in this browser. Try a browser with hardware acceleration enabled.</div>';
    if (selection) selection.textContent = '3D rendering is unavailable in this browser.';
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  host.replaceChildren(renderer.domElement);
  renderer.domElement.setAttribute('aria-label','Interactive 3D Chennai metropolitan planning model');

  scene.add(new THREE.HemisphereLight(0xf8fbff,0x738395,2.0));
  const sun=new THREE.DirectionalLight(0xffffff,2.0);
  sun.position.set(-65,95,45);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.near=1;sun.shadow.camera.far=260;sun.shadow.bias=-0.00015;scene.add(sun);
  const fill=new THREE.DirectionalLight(0x93c5fd,.7);fill.position.set(65,35,-60);scene.add(fill);

  const material=(color,roughness=.82,metalness=.02)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
  const mats={
    terrain:material(0xcbdccf), water:material(0x38bdf8,.34,.08), road:material(0x64748b),
    majorRoad:material(0xf0a43b), building:material(0xdbe4ee), tall:material(0x9fb7ca),
    residential:material(0xd7e3ef), commercial:material(0x7da6c8,.58,.08),
    industrial:material(0x9aa8b8), civic:material(0x7fb69d), glass:material(0x60a5c8,.3,.12),
    park:material(0x86b99a), facility:material(0x2563eb),
    hospital:material(0xe66b73), education:material(0x8b6bd6), transit:material(0xe3a13b),
    waterPipe:material(0x0ea5e9,.34,.12), power:material(0xf59e0b,.38,.1),
    drain:material(0x14b8a6,.38,.08), white:material(0xffffff)
  };
  const groups={terrain:new THREE.Group(),roads:new THREE.Group(),buildings:new THREE.Group(),
    facilities:new THREE.Group(),water:new THREE.Group(),electricity:new THREE.Group(),
    drainage:new THREE.Group(),context:new THREE.Group()};
  Object.values(groups).forEach(g=>scene.add(g));

  const box=(parent,name,x,y,z,w,h,d,mat,userData={})=>{
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);
    mesh.name=name;mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;
    mesh.userData=userData;parent.add(mesh);return mesh;
  };
  const lineSegments=(parent,name,coords,mat,opacity=1)=>{
    if(!coords.length)return;
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(coords.flat(),3));
    const mesh=new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({color:mat.color,transparent:opacity<1,opacity}));
    mesh.name=name;mesh.userData={kind:name,description:'Generated from the local project planning network; this is a simulated corridor, not a surveyed municipal asset.'};
    parent.add(mesh);return mesh;
  };
  const lineMaterial=(color)=>new THREE.LineBasicMaterial({color,transparent:true,opacity:.9});

  let city=null,projector=null,extent=1,geoTransform=null,terrainGeometry=null,terrainBaseHeights=null;
  const nodePositions=new Map();
  let radius=108,theta=.82,phi=.88,target=new THREE.Vector3(0,0,0);
  function geoToModel(lon,lat){if(!geoTransform)return {x:0,z:0};return {x:(lon-geoTransform.midLon)*111.32*geoTransform.cos*geoTransform.scale,z:-(lat-geoTransform.midLat)*111.32*geoTransform.scale};}
  function cameraUpdate(){
    phi=Math.max(.18,Math.min(1.42,phi));radius=Math.max(30,Math.min(220,radius));
    camera.position.set(target.x+radius*Math.sin(phi)*Math.sin(theta),target.y+radius*Math.cos(phi),target.z+radius*Math.sin(phi)*Math.cos(theta));
    camera.lookAt(target);
  }
  function addRoadNetwork(data){
    const segments=[],major=[];
    data.roads.forEach((edge)=>{
      const a=nodePositions.get(edge.source),b=nodePositions.get(edge.target);if(!a||!b)return;
      const arr=[a.x,.32,a.z,b.x,.32,b.z];
      (edge.cost>12?major:segments).push(arr);
    });
    lineSegments(groups.roads,'Local road connections',segments,mats.road.color,.92);
    lineSegments(groups.roads,'Primary metropolitan connectors',major,mats.majorRoad.color,1);
  }
  function addUtilities(data){
    const configs=[['Water','water',-1.8,0x168fc8],['Electricity','electricity',-1.15,0xd69a28],['Drainage','drainage',-2.55,0x139b83]];
    configs.forEach(([kind,key,y,color])=>{
      const coords=[];
      (data.utilities?.[kind]||[]).forEach(edge=>{
        const a=nodePositions.get(edge.source),b=nodePositions.get(edge.target);if(!a||!b)return;
        coords.push([a.x,y,a.z],[b.x,y,b.z]);
      });
      if(coords.length){
        const geom=new THREE.BufferGeometry().setFromPoints(coords.map(p=>new THREE.Vector3(...p)));
        const pipe=new THREE.LineSegments(geom,lineMaterial(color));pipe.name='Simulated '+kind+' utility corridors';
        pipe.userData={kind:kind+' network',description:'Underground corridor layout generated from the project network graph. Vertical depth is schematic and not a surveyed engineering depth.'};
        groups[key].add(pipe);
      }
    });
  }
  function buildCity(data){
    const core=data.nodes.filter(n=>n.core);
    const lats=data.nodes.map(n=>n.lat),lons=data.nodes.map(n=>n.lon);
    const minLat=Math.min(...lats),maxLat=Math.max(...lats),minLon=Math.min(...lons),maxLon=Math.max(...lons);
    const midLat=(minLat+maxLat)/2,midLon=(minLon+maxLon)/2;
    const cos=Math.cos(midLat*Math.PI/180);
    const raw=data.nodes.map(n=>({id:n.id,core:n.core,x:(n.lon-midLon)*111.32*cos,z:-(n.lat-midLat)*111.32,lat:n.lat,lon:n.lon}));
    const maxX=Math.max(...raw.map(n=>Math.abs(n.x))),maxZ=Math.max(...raw.map(n=>Math.abs(n.z)));
    const scale=78/Math.max(maxX,maxZ,1);
    geoTransform={midLat,midLon,cos,scale};
    raw.forEach(n=>{n.x*=scale;n.z*=scale;nodePositions.set(n.id,n);});
    extent=Math.max(maxX,maxZ)*scale;

    const terrainGeo=new THREE.PlaneGeometry(extent*2.5,extent*2.5,72,72);
    const pos=terrainGeo.attributes.position;
    terrainBaseHeights=new Float32Array(pos.count);
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i),z=pos.getY(i);
      terrainBaseHeights[i]=Math.sin(x*.075)*.55+Math.cos(z*.06)*.38+Math.sin((x+z)*.035)*.22;
      pos.setZ(i,terrainBaseHeights[i]);
    }
    terrainGeometry=terrainGeo;
    terrainGeo.computeVertexNormals();
    const terrain=new THREE.Mesh(terrainGeo,mats.terrain);terrain.rotation.x=-Math.PI/2;terrain.receiveShadow=true;terrain.name='Illustrative terrain surface';
    terrain.userData={kind:'Terrain',description:'Gentle synthetic relief for visual context only. It is not derived from a measured elevation model.'};groups.terrain.add(terrain);
    const grid=new THREE.GridHelper(extent*2.5,32,0x9eafb3,0xc4d0d1);grid.position.y=.08;grid.material.transparent=true;grid.material.opacity=.32;groups.context.add(grid);

    // Draw generated road links from the exact nodes and edges used by the analysis APIs.
    addRoadNetwork(data);
    // Locality anchors are shown without inventing building footprints.
    core.forEach(n=>{
      const p=nodePositions.get(n.id);
      const marker=new THREE.Mesh(new THREE.CylinderGeometry(.48,.48,.2,20),mats.facility);
      marker.position.set(p.x,.48,p.z);marker.name='Locality anchor · '+n.id;
      marker.userData={kind:'Locality anchor',name:n.id,description:'Approximate demonstration locality coordinate; not an official boundary or surveyed centroid.'};
      groups.context.add(marker);
    });
    (data.facilities||[]).forEach(f=>{
      const p=nodePositions.get(f.locality);if(!p)return;
      const h=1.7;
      const category=String(f.category||'').toLowerCase();
      const facilityMat=category.includes('hospital')||category.includes('health')?mats.hospital:category.includes('school')||category.includes('education')?mats.education:category.includes('transport')||category.includes('transit')?mats.transit:mats.facility;
      const marker=box(groups.facilities,'Facility · '+f.name,p.x+.5,h/2+.35,p.z+.5,.9,h,.9,facilityMat,
        {kind:f.category,name:f.name,locality:f.locality,description:'Illustrative facility point from the local academic planning dataset.'});
    });
    addUtilities(data);
    city={nodes:data.nodes.length,core:core.length,roads:data.roads.length,facilities:(data.facilities||[]).length,
      utilities:Object.values(data.utilities||{}).reduce((sum,edges)=>sum+edges.length,0)};
    const put=(id,value)=>{const el=document.getElementById(id);if(el)el.textContent=value;};
    put('modelLocalities',city.core);put('modelNodes',city.nodes);put('modelRoads',city.roads);put('modelFacilities',city.facilities);
    put('modelUtilitySegments',city.utilities);
    target.set(0,0,0);radius=Math.max(72,extent*1.65);cameraUpdate();
    setLayerState();
  }


  function addSuppliedBuildings(layer){
    const features=layer?.features||[];
    let added=0;
    const addPolygon=(ring,properties)=>{
      if(!Array.isArray(ring)||ring.length<4)return;
      const pts=ring.map(c=>geoToModel(Number(c[0]),Number(c[1])));
      if(pts.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.z)))return;
      const shape=new THREE.Shape();
      shape.moveTo(pts[0].x,-pts[0].z);
      pts.slice(1).forEach(p=>shape.lineTo(p.x,-p.z));
      const rawHeight=properties.height??properties['building:levels']??properties.levels;
      const parsed=Number.parseFloat(String(rawHeight??''));
      const hasHeight=Number.isFinite(parsed)&&parsed>0;
      const height=hasHeight?(String(rawHeight).includes('m')?parsed:parsed*.8):.38;
      const geometry=new THREE.ExtrudeGeometry(shape,{depth:Math.max(.2,Math.min(height,12)),bevelEnabled:false});
      const category=String(properties.building||properties.category||properties.type||'').toLowerCase();
      const buildingMat=category.includes('commercial')||category.includes('retail')||category.includes('office')?mats.commercial:category.includes('industrial')||category.includes('warehouse')?mats.industrial:category.includes('civic')||category.includes('public')||category.includes('school')||category.includes('hospital')?mats.civic:mats.residential;
      const mesh=new THREE.Mesh(geometry,buildingMat);
      mesh.rotation.x=-Math.PI/2;mesh.position.y=.34;mesh.castShadow=true;mesh.receiveShadow=true;
      const name=properties.name||properties.building||'Supplied building footprint';
      mesh.name=String(name);
      mesh.userData={kind:'Supplied building footprint',name:String(name),buildingCategory:category||'Not classified',
        classification:layer.classification||'Supplied sample',
        description:hasHeight?'Footprint geometry from the supplied GIS sample. Height attribute is source-provided but should be checked against its metadata.':'Footprint geometry from the supplied GIS sample. No verified height was supplied; the small extrusion is only a visual placeholder.'};
      groups.buildings.add(mesh);added++;
    };
    features.forEach(feature=>{
      const geometry=feature.geometry||{},properties=feature.properties||{};
      if(geometry.type==='Polygon')addPolygon(geometry.coordinates?.[0],properties);
      else if(geometry.type==='MultiPolygon')geometry.coordinates?.forEach(poly=>addPolygon(poly?.[0],properties));
    });
    const status=document.getElementById('modelDataStatus');
    if(status)status.textContent=added+' supplied building footprint sample(s) loaded from the local GIS bundle. Any missing heights use a clearly labelled visual placeholder; terrain remains illustrative.';
    const count=document.getElementById('modelBuildings');if(count)count.textContent=added;
  }

  function setLayerState(){
    document.querySelectorAll('[data-model-layer]').forEach(input=>{
      const group=groups[input.dataset.modelLayer];if(group)group.visible=input.checked;
    });
  }
  document.querySelectorAll('[data-model-layer]').forEach(input=>input.addEventListener('change',setLayerState));
  document.querySelectorAll('[data-model-view]').forEach(button=>button.addEventListener('click',()=>{
    const view=button.dataset.modelView;
    document.querySelectorAll('[data-model-view]').forEach(b=>b.classList.toggle('active',b===button));
    if(view==='surface'){document.querySelectorAll('[data-model-layer]').forEach(x=>x.checked=['terrain','roads','buildings','facilities','context'].includes(x.dataset.modelLayer));}
    else if(view==='underground'){document.querySelectorAll('[data-model-layer]').forEach(x=>x.checked=['roads','water','electricity','drainage','context'].includes(x.dataset.modelLayer));}
    else {document.querySelectorAll('[data-model-layer]').forEach(x=>x.checked=true);}
    setLayerState();
  }));
  document.getElementById('terrainExaggeration')?.addEventListener('input',e=>{if(!terrainGeometry||!terrainBaseHeights)return;const p=terrainGeometry.attributes.position;const factor=Number(e.target.value);for(let i=0;i<p.count;i++)p.setZ(i,terrainBaseHeights[i]*factor);p.needsUpdate=true;terrainGeometry.computeVertexNormals();const out=document.getElementById('terrainExaggerationValue');if(out)out.textContent=factor.toFixed(2)+'×';});
  document.getElementById('resetModel')?.addEventListener('click',()=>{
    theta=.82;phi=.88;radius=Math.max(72,extent*1.65);target.set(0,0,0);cameraUpdate();
  });

  let pointer=null,moved=false;
  renderer.domElement.addEventListener('pointerdown',e=>{
    pointer={x:e.clientX,y:e.clientY,theta,phi};moved=false;renderer.domElement.setPointerCapture(e.pointerId);
  });
  renderer.domElement.addEventListener('pointermove',e=>{
    if(!pointer)return;const dx=e.clientX-pointer.x,dy=e.clientY-pointer.y;
    if(Math.abs(dx)+Math.abs(dy)>3)moved=true;theta=pointer.theta-dx*.006;phi=pointer.phi+dy*.005;cameraUpdate();
  });
  const end=()=>{pointer=null;};
  renderer.domElement.addEventListener('pointerup',end);renderer.domElement.addEventListener('pointercancel',end);
  renderer.domElement.addEventListener('wheel',e=>{e.preventDefault();radius*=e.deltaY>0?1.08:.92;cameraUpdate();},{passive:false});

  const ray=new THREE.Raycaster(),mouse=new THREE.Vector2();
  renderer.domElement.addEventListener('click',e=>{
    if(moved)return;
    const r=renderer.domElement.getBoundingClientRect();
    mouse.set((e.clientX-r.left)/r.width*2-1,-((e.clientY-r.top)/r.height)*2+1);
    ray.setFromCamera(mouse,camera);
    const targets=Object.values(groups).filter(g=>g.visible);
    const hit=ray.intersectObjects(targets,true).find(h=>h.object.userData?.kind||h.object.userData?.description);
    if(hit&&selection){
      const d=hit.object.userData;try{localStorage.setItem('smartcity-selected-feature',JSON.stringify({name:d.name||hit.object.name,type:d.kind||'3D feature',locality:d.locality,lat:d.lat,lon:d.lon}));}catch(e){}selection.innerHTML='<b>'+String(d.name||d.kind||hit.object.name).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))+'</b><p>'+String(d.description||'Project demonstration geometry.').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))+'</p>';
    }
  });

  async function init(){
    try{
      const response=await fetch('/api/map');
      if(!response.ok)throw new Error('Local planning API returned '+response.status);
      const data=await response.json();
      if(!Array.isArray(data.nodes)||!Array.isArray(data.roads))throw new Error('Planning data is incomplete.');
      buildCity(data);
      try{const geoResponse=await fetch('/api/demo-layers');if(geoResponse.ok){const geo=await geoResponse.json();addSuppliedBuildings(geo.layers?.buildings);}}catch(e){console.warn('Supplied building footprints unavailable',e);}
      try{const selected=JSON.parse(localStorage.getItem('smartcity-selected-feature')||'null');const key=selected?.locality||selected?.name;const p=nodePositions.get(key);if(p){target.set(p.x,0,p.z);radius=Math.max(18,extent*.42);cameraUpdate();if(selection)selection.innerHTML='<b>'+String(selected.name||key).replace(/[&<>\"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;'}[c]))+'</b><p>Map selection synchronised. Coordinates and attributes remain subject to the selected feature classification.</p>';}}catch(e){}
      const status=document.getElementById('modelDataStatus');
      if(status)status.textContent='Loaded from the same local node and network dataset used by the analysis modules. Geometry and building masses are illustrative.';
    }catch(error){
      console.error('3D city model failed:',error);
      if(selection)selection.textContent='3D model could not load the project dataset: '+error.message;
    }
  }
  const resize=()=>{
    const w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight);
    renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
  };
  if('ResizeObserver'in window)new ResizeObserver(resize).observe(host);
  window.addEventListener('resize',resize);resize();cameraUpdate();
  function render(){renderer.render(scene,camera);requestAnimationFrame(render);}
  render();init();
})();
