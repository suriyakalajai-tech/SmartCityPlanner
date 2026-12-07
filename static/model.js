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
  renderer.localClippingEnabled = true;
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
  const importedRoot=new THREE.Group();importedRoot.name='Imported Chennai source model';importedRoot.visible=false;scene.add(importedRoot);
  const importedGroups={terrain:new THREE.Group(),buildings:new THREE.Group(),water:new THREE.Group(),roads:new THREE.Group(),rail:new THREE.Group(),facilities:new THREE.Group(),utilities:new THREE.Group(),environment:new THREE.Group(),recreation:new THREE.Group()};
  Object.entries(importedGroups).forEach(([key,g])=>{g.name='Imported '+key;importedRoot.add(g);});
  const integratedUtilityGroups={water:new THREE.Group(),electricity:new THREE.Group(),drainage:new THREE.Group()};
  Object.entries(integratedUtilityGroups).forEach(([key,g])=>{g.name='Integrated underground '+key+' network';importedRoot.add(g);});
  let importedLoaded=false,importedBounds=null,projectData=null;
  let undergroundMode='hidden';
  let undergroundDepthExaggeration=120;
  const undergroundCutPlane=new THREE.Plane(new THREE.Vector3(1,0,0),0);
  let undergroundCutX=0;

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
    phi=Math.max(.12,Math.min(1.48,phi));radius=Math.max(2.5,Math.min(5000,radius));
    camera.near=Math.max(.02,radius/5000);camera.far=Math.max(1200,radius*14+extent*8);camera.updateProjectionMatrix();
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
    projectData=data;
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


  const importedPalette={
    Terrain:0x8db79a,Buildings:0xd6e0e9,Water:0x279fdf,Trails:0xa5b6c6,Roads:0x66798d,
    Rail:0xd79a35,Airports:0xe3ad4c,Piers:0xb8895d,'Sports fields':0x75a981,
    'Sports courts':0x8b7ac6,'Swimming pools':0x35aee0,'Running tracks':0xd58a5b,
    'Power lines':0xe3a12c,Cranes:0xe3a12c,'Tanks and chimneys':0x8799ad,
    Wetlands:0x4e9b87,'Sand and beaches':0xe5c58d,Landfills:0x8c9b91,
    'Slipways and marinas':0x268bb3,Substations:0xdba13b,'Dog parks and riding arenas':0x78a987
  };
  function importedLayerFor(name){
    if(name==='Terrain')return 'terrain';if(name==='Buildings')return 'buildings';if(name==='Water'||name==='Piers'||name==='Slipways and marinas')return 'water';
    if(name==='Trails'||name==='Roads')return 'roads';if(name==='Rail')return 'rail';if(name==='Power lines')return 'utilities';
    if(['Wetlands','Sand and beaches','Landfills'].includes(name))return 'environment';
    if(['Sports fields','Sports courts','Swimming pools','Running tracks','Dog parks and riding arenas'].includes(name))return 'recreation';
    return 'facilities';
  }
  function glbAccessor(json,bin,index){
    const a=json.accessors[index],v=json.bufferViews[a.bufferView],offset=(v.byteOffset||0)+(a.byteOffset||0),count=a.count;
    const components={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type]||3;
    const bytes={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4}[a.componentType];
    const Ctor={5120:Int8Array,5121:Uint8Array,5122:Int16Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array}[a.componentType];
    if(!Ctor||!bytes)throw new Error('Unsupported GLB accessor component type.');
    const stride=v.byteStride||components*bytes;
    if(stride===components*bytes)return new Ctor(bin,offset,count*components);
    const out=new Ctor(count*components);const view=new DataView(bin);
    for(let i=0;i<count;i++)for(let c=0;c<components;c++){
      const at=offset+i*stride+c*bytes;
      const value=a.componentType===5126?view.getFloat32(at,true):a.componentType===5125?view.getUint32(at,true):a.componentType===5123?view.getUint16(at,true):a.componentType===5121?view.getUint8(at):a.componentType===5122?view.getInt16(at,true):view.getInt8(at);
      out[i*components+c]=value;
    }
    return out;
  }
  function parseGlb(arrayBuffer){
    const view=new DataView(arrayBuffer);if(view.getUint32(0,true)!==0x46546c67)throw new Error('This file is not a valid GLB model.');
    let offset=12,json=null,bin=null;
    while(offset+8<=arrayBuffer.byteLength){const length=view.getUint32(offset,true),type=view.getUint32(offset+4,true);offset+=8;
      if(type===0x4e4f534a)json=JSON.parse(new TextDecoder().decode(new Uint8Array(arrayBuffer,offset,length)));
      else if(type===0x004e4942)bin=arrayBuffer.slice(offset,offset+length);offset+=length;}
    if(!json||!bin)throw new Error('The GLB file is missing its JSON or geometry data.');
    if((json.asset?.version||'')!=='2.0')throw new Error('Only GLB 2.0 models are supported.');
    return {json,bin};
  }
  function importedVertexColors(name,source,positions){
    const colors=new Float32Array(source.length);
    const baseHex={
      Terrain:0xffffff,Buildings:0xffffff,Water:0xffffff,Trails:0xffffff,Roads:0xffffff,
      Rail:0xffffff,Airports:0xffffff,Piers:0xffffff,'Sports fields':0xffffff,
      'Sports courts':0xffffff,'Swimming pools':0xffffff,'Running tracks':0xffffff,
      'Power lines':0xffffff,Cranes:0xffffff,'Tanks and chimneys':0xffffff,
      Wetlands:0xffffff,'Sand and beaches':0xffffff,Landfills:0xffffff,
      'Slipways and marinas':0xffffff,Substations:0xffffff,'Dog parks and riding arenas':0xffffff
    };
    const ramps={
      Terrain:[0x648c70,0x91ad7d,0xc5c49a,0xe0d3b2],
      Buildings:[0xb9c4ce,0xd5d9d8,0xe7e3d8,0xf3eee3],
      Water:[0x176f9d,0x258db7,0x48afd0],
      Roads:[0x3e4d5b,0x566574,0x71808b],
      Trails:[0x98704f,0xb18a63,0xc7a47b],
      Rail:[0x354b60,0x536b7e],
      'Sports fields':[0x4f8d62,0x77a878,0x9bbd83],
      'Sports courts':[0x536f9e,0x748cb4],
      'Swimming pools':[0x1c91bd,0x55c0dc],
      Wetlands:[0x397e70,0x64a08a,0x9ab99a],
      'Sand and beaches':[0xc9ad78,0xe0c99a,0xeee0bd],
      'Dog parks and riding arenas':[0x65936d,0x91b17e]
    };
    const hex=ramps[name]||[0x8396a5,0xaab7bf];
    const palette=hex.map(v=>new THREE.Color(v));
    let min=Infinity,max=-Infinity;
    for(let i=1;i<source.length;i+=3){min=Math.min(min,source[i]);max=Math.max(max,source[i]);}
    const range=Math.max(1e-8,max-min);
    for(let i=0;i<source.length;i+=3){
      const y=source[i+1],t=Math.max(0,Math.min(1,(y-min)/range));
      let c;
      if(name==='Terrain'){
        const q=t*(palette.length-1),idx=Math.min(palette.length-2,Math.floor(q));
        c=palette[idx].clone().lerp(palette[idx+1],q-idx);
      }else if(name==='Buildings'){
        // Restrained stone-to-slate elevation tint keeps dense blocks legible.
        const q=Math.min(1,t*.72+.12);
        c=palette[0].clone().lerp(palette[1],q*.42).lerp(palette[2],Math.max(0,t-.45)*.45);
        if(t>.94)c.lerp(palette[3],.24);
      }else{
        const spatial=.94+((Math.sin(source[i]*31.7+source[i+2]*17.3)+1)*.03);
        const q=t*(palette.length-1),idx=Math.min(palette.length-2,Math.floor(q));
        c=palette[idx].clone().lerp(palette[idx+1],q-idx);
        c.multiplyScalar(spatial);
      }
      colors[i]=c.r;colors[i+1]=c.g;colors[i+2]=c.b;
    }
    return colors;
  }
  function loadImportedGlb(arrayBuffer,fileName='Chennai GLB'){
    const {json,bin}=parseGlb(arrayBuffer);
    const rootNode=(json.nodes||[]).find(n=>n.name==='Chennai')||(json.nodes||[]).find(n=>n.extras?.bounds);
    const meta=rootNode?.extras||{};
    const bounds=meta.bounds,mapBox=meta.mapBoxInModel;
    if(!bounds||!mapBox||!geoTransform)throw new Error('The Chennai model is missing its geographic bounds or the planning map has not finished loading.');
    Object.values(importedGroups).forEach(g=>{while(g.children.length){const child=g.children[0];g.remove(child);child.geometry?.dispose?.();if(Array.isArray(child.material))child.material.forEach(x=>x.dispose?.());else child.material?.dispose?.();}});
    const nodes=json.nodes||[],meshes=json.meshes||[];
    const verticalMetresPerUnit=13336.7;
    const unitsPerMetre=geoTransform.scale/1000;
    const projectPoint=(x,y,z)=>{
      const lon=bounds.west+((x-mapBox.xWest)/(mapBox.xEast-mapBox.xWest))*(bounds.east-bounds.west);
      const lat=bounds.north-((z-mapBox.zNorth)/(mapBox.zSouth-mapBox.zNorth))*(bounds.north-bounds.south);
      const p=geoToModel(lon,lat);
      return [p.x,y*verticalMetresPerUnit*unitsPerMetre,p.z];
    };
    let meshCount=0,vertexCount=0;
    nodes.forEach(node=>{
      if(node.mesh===undefined)return;
      const meshDef=meshes[node.mesh],name=String(node.name||meshDef?.name||'Imported geometry');
      const layer=importedLayerFor(name),parent=importedGroups[layer];
      (meshDef.primitives||[]).forEach((primitive,pi)=>{
        if(primitive.mode!==undefined&&primitive.mode!==4)return;
        const posIndex=primitive.attributes?.POSITION;if(posIndex===undefined)return;
        const source=glbAccessor(json,bin,posIndex),positions=new Float32Array(source.length);
        let minY=Infinity,maxY=-Infinity;
        for(let i=0;i<source.length;i+=3){const y=source[i+1];minY=Math.min(minY,y);maxY=Math.max(maxY,y);const p=projectPoint(source[i],y,source[i+2]);positions[i]=p[0];positions[i+1]=p[1];positions[i+2]=p[2];}
        const geometry=new THREE.BufferGeometry();
        geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
        if(primitive.attributes.NORMAL!==undefined)geometry.setAttribute('normal',new THREE.BufferAttribute(glbAccessor(json,bin,primitive.attributes.NORMAL),3));
        if(primitive.indices!==undefined)geometry.setIndex(new THREE.BufferAttribute(glbAccessor(json,bin,primitive.indices),1));
        else geometry.setDrawRange(0,positions.length/3);
        if(!geometry.attributes.normal)geometry.computeVertexNormals();
        const vertexColors=importedVertexColors(name,source,positions);
        if(vertexColors)geometry.setAttribute('color',new THREE.BufferAttribute(vertexColors,3));
        geometry.computeBoundingSphere();
        const palette={
          Terrain:0xffffff,Buildings:0xe4ebf2,Water:0x258fc8,Trails:0xb47a53,Roads:0x526477,
          Rail:0x283b4e,Airports:0x647b8c,Piers:0xb69b78,'Sports fields':0x6d9f72,
          'Sports courts':0x627fa9,'Swimming pools':0x36a9d8,'Running tracks':0xd87855,
          'Power lines':0xe3a12c,Cranes:0xe3a12c,'Tanks and chimneys':0x8799ad,
          Wetlands:0x4e9986,'Sand and beaches':0xe3c58d,Landfills:0x8c9b91,
          'Slipways and marinas':0x268bb3,Substations:0xdba13b,'Dog parks and riding arenas':0x78a987
        };
        const mat=new THREE.MeshStandardMaterial({color:vertexColors?0xffffff:(palette[name]||0x9aaabd),vertexColors:!!vertexColors,roughness:name==='Water'||name==='Swimming pools'?.48:name==='Buildings'?.76:.9,metalness:name==='Water'||name==='Swimming pools'?.035:0,side:THREE.DoubleSide});
        const object=new THREE.Mesh(geometry,mat);object.castShadow=false;object.receiveShadow=false;object.name=name+(meshDef.primitives.length>1?' · '+(pi+1):'');
        object.userData={kind:'Imported Chennai model layer',name,layer,classification:'TerraPrinter GLB source mesh',sourceAttribution:meta.attribution||'TerraPrinter',geographicBounds:bounds,description:name==='Buildings'?'Building footprint and extrusion geometry from the supplied Chennai 3D model. Building heights are model-derived and are not certified survey or engineering measurements.':name==='Terrain'?'Terrain mesh derived from the elevation sources identified in the GLB metadata. Vertical display exaggeration is controlled in the viewer.':'Imported '+name.toLowerCase()+' geometry from the supplied Chennai 3D model, geographically positioned from the embedded model bounds.'};
        parent.add(object);meshCount++;vertexCount+=source.length/3;
      });
    });
    importedRoot.position.set(0,0,0);importedRoot.visible=true;importedRoot.updateMatrixWorld(true);
    importedBounds=new THREE.Box3().setFromObject(importedRoot);
    if(importedBounds.isEmpty())throw new Error('The GLB did not contain any supported triangle meshes.');
    importedLoaded=true;
    buildIntegratedUtilities(projectData);
    importedBounds.setFromObject(importedRoot);
    document.querySelectorAll('[data-import-layer]').forEach(input=>{input.disabled=false;const group=importedGroups[input.dataset.importLayer];if(group)group.visible=input.checked;});
    activateImportedBase(false);
    const button=document.getElementById('importedSceneButton');if(button)button.disabled=false;
    document.querySelectorAll('[data-underground-mode]').forEach(control=>control.disabled=false);
    updateUndergroundCut(document.getElementById('undergroundCutPosition')?.value||50);
    applyUndergroundMode('hidden');
    document.querySelectorAll('[data-model-view]').forEach(b=>b.classList.toggle('active',b.dataset.modelView==='imported'));
    fitImportedModel();
    const status=document.getElementById('modelDataStatus');
    if(status)status.textContent='Loaded '+meshCount+' named layers and '+vertexCount.toLocaleString()+' vertices. Geographic placement uses the GLB centre and bounds ('+Number(meta.centre?.lat||0).toFixed(5)+', '+Number(meta.centre?.lon||0).toFixed(5)+'). '+(meta.attribution||'TerraPrinter source attribution')+'.';
    const sceneStatus=document.getElementById('modelSceneStatus');if(sceneStatus)sceneStatus.textContent='CHENNAI SOURCE MODEL · GEOREFERENCED';
    const loadStatus=document.getElementById('modelLoadStatus');if(loadStatus)loadStatus.textContent='Chennai source model loaded · '+meshCount+' layers';
    const importedHeading=document.getElementById('importedLayersStatus');if(importedHeading)importedHeading.textContent='Loaded · '+meshCount+' source layers';
    if(selection)selection.innerHTML='<b>'+String(fileName).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))+'</b><p>Geographically positioned using the centre and bounds embedded in the source GLB. Vertical display exaggeration: '+Number(document.getElementById('terrainExaggeration')?.value||4).toFixed(1)+'×. Source: '+String(meta.madeWith||'TerraPrinter')+'.</p>';
  }
  function buildIntegratedUtilities(data){
    if(!data||(!importedLoaded&&importedGroups.terrain.children.length===0))return;
    Object.values(integratedUtilityGroups).forEach(group=>{
      while(group.children.length){const child=group.children[0];group.remove(child);child.geometry?.dispose?.();child.material?.dispose?.();}
    });
    importedRoot.updateMatrixWorld(true);
    const terrainMeshes=importedGroups.terrain.children;
    const terrainRay=new THREE.Raycaster();
    const surfaceYAt=(x,z)=>{
      if(!terrainMeshes.length)return 0;
      const originY=importedBounds&&!importedBounds.isEmpty()?Math.max(100,importedBounds.max.y/Math.max(.0001,importedRoot.scale.y)+100):1000;
      terrainRay.set(new THREE.Vector3(x,originY,z),new THREE.Vector3(0,-1,0));
      const hits=terrainRay.intersectObjects(terrainMeshes,true);
      return hits.length?hits[0].point.y/Math.max(.0001,importedRoot.scale.y):0;
    };
    const configs=[
      {key:'water',name:'Water',color:0x1598df,radius:.045},
      {key:'electricity',name:'Electricity',color:0xf2a51a,radius:.03},
      {key:'drainage',name:'Drainage',color:0x16a085,radius:.05}
    ];
    configs.forEach(config=>{
      const edges=data.utilities?.[config.name]||[];
      if(!edges.length)return;
      const geometry=new THREE.CylinderGeometry(config.radius,config.radius,1,9,1,false);
      const material=new THREE.MeshStandardMaterial({color:config.color,roughness:.48,metalness:.12});
      const pipes=new THREE.InstancedMesh(geometry,material,edges.length);
      pipes.name='Underground '+config.name+' pipes';
      pipes.castShadow=false;pipes.receiveShadow=false;
      const dummy=new THREE.Object3D();
      const direction=new THREE.Vector3();
      const records=new Array(edges.length);
      let instance=0;
      edges.forEach(edge=>{
        const a=nodePositions.get(edge.source),b=nodePositions.get(edge.target);
        if(!a||!b)return;
        const depthMetres=Number(edge.depth)||({Water:2.2,Electricity:1.1,Drainage:2.8}[config.name]);
        const depthUnits=depthMetres*undergroundDepthExaggeration*(geoTransform?.scale||1)/1000;
        const start=new THREE.Vector3(a.x,surfaceYAt(a.x,a.z)-depthUnits,a.z);
        const end=new THREE.Vector3(b.x,surfaceYAt(b.x,b.z)-depthUnits,b.z);
        direction.subVectors(end,start);
        const length=direction.length();
        if(length<.0001)return;
        dummy.position.copy(start).add(end).multiplyScalar(.5);
        dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),direction.normalize());
        dummy.scale.set(1,length,1);dummy.updateMatrix();
        pipes.setMatrixAt(instance,dummy.matrix);
        records[instance]={id:edge.id,from:edge.source,to:edge.target,depth:depthMetres,cost:edge.cost,capacity:edge.capacity};
        instance++;
      });
      if(instance===0){geometry.dispose();material.dispose();return;}
      pipes.count=instance;pipes.instanceMatrix.needsUpdate=true;
      pipes.userData={kind:'Underground utility network',utility:config.name,edges:records,
        description:'Simulated '+config.name.toLowerCase()+' infrastructure routed along the project graph and placed below the imported terrain. Depth is schematic, not surveyed.'};
      integratedUtilityGroups[config.key].add(pipes);
    });
    Object.values(integratedUtilityGroups).forEach(group=>group.visible=undergroundMode!=='hidden');
  }

  function applyUndergroundMode(mode){
    undergroundMode=mode;
    importedGroups.terrain.traverse(object=>{
      if(!object.isMesh||!object.material)return;
      const materials=Array.isArray(object.material)?object.material:[object.material];
      materials.forEach(material=>{
        material.transparent=mode==='transparent';
        material.opacity=mode==='transparent'?.28:1;
        material.depthWrite=mode!=='transparent';
        material.clippingPlanes=mode==='cutaway'?[undergroundCutPlane]:[];
        material.clipShadows=mode==='cutaway';
        material.needsUpdate=true;
      });
    });
    Object.values(integratedUtilityGroups).forEach(group=>group.visible=mode!=='hidden');
    document.querySelectorAll('[data-underground-mode]').forEach(button=>{
      button.classList.toggle('active',button.dataset.undergroundMode===mode);
      button.disabled=!importedLoaded;
    });
    const status=document.getElementById('undergroundModeStatus');
    if(status)status.textContent=mode==='hidden'?'Underground networks hidden':mode==='transparent'?'Transparent terrain · underground networks visible':'Terrain cutaway · move the slice control to inspect below ground';
  }
  function updateUndergroundCut(value){
    if(!importedLoaded||!importedBounds)return;
    // Lock the cut plane to the imported GLB's actual X bounds, not the
    // separate project simulation's extent.
    importedBounds.setFromObject(importedRoot);
    const minX=importedBounds.min.x,maxX=importedBounds.max.x;
    if(!Number.isFinite(minX)||!Number.isFinite(maxX)||maxX<=minX)return;
    const slider=document.getElementById('undergroundCutPosition');
    const minLabel=document.getElementById('undergroundCutMinLabel');
    const maxLabel=document.getElementById('undergroundCutMaxLabel');
    if(slider){slider.min='0';slider.max='100';slider.step='0.1';}
    if(minLabel)minLabel.textContent='Model edge A';
    if(maxLabel)maxLabel.textContent='Model edge B';
    const percent=THREE.MathUtils.clamp(Number(value)/100,0,1);
    undergroundCutX=THREE.MathUtils.lerp(minX,maxX,percent);
    undergroundCutPlane.set(new THREE.Vector3(1,0,0),-undergroundCutX);
    importedGroups.terrain.traverse(object=>{
      if(object.isMesh&&object.material){
        const materials=Array.isArray(object.material)?object.material:[object.material];
        materials.forEach(material=>{if(material.clippingPlanes?.length)material.clippingPlanes=[undergroundCutPlane];});
      }
    });
    const status=document.getElementById('undergroundModeStatus');
    if(status&&undergroundMode==='cutaway')status.textContent='Cutaway position locked to imported model bounds · '+Math.round(percent*100)+'% across model';
  }

  function fitImportedModel(){
    if(!importedLoaded||!importedBounds)return;
    importedBounds.setFromObject(importedRoot);
    const size=importedBounds.getSize(new THREE.Vector3());
    target.copy(importedBounds.getCenter(new THREE.Vector3()));
    const span=Math.max(size.x,size.z,size.y*1.4);
    radius=Math.max(5,span*1.35/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2))));
    theta=.72;phi=.92;cameraUpdate();
  }
  const MODEL_DB='smartcityplanner-model-cache';
  const MODEL_STORE='models';
  function openModelStore(){
    return new Promise((resolve,reject)=>{
      if(!('indexedDB'in window)){reject(new Error('Browser storage is unavailable.'));return;}
      const request=indexedDB.open(MODEL_DB,1);
      request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(MODEL_STORE))request.result.createObjectStore(MODEL_STORE);};
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error||new Error('Could not open browser model storage.'));
    });
  }
  async function saveModelInBrowser(buffer,fileName){
    const db=await openModelStore();
    try{
      await new Promise((resolve,reject)=>{
        const tx=db.transaction(MODEL_STORE,'readwrite');
        tx.objectStore(MODEL_STORE).put({buffer,fileName,savedAt:new Date().toISOString()},'chennai-main-model');
        tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error('Could not save the model.'));
        tx.onabort=()=>reject(tx.error||new Error('Model storage was interrupted.'));
      });
    }finally{db.close();}
  }
  async function readModelFromBrowser(){
    const db=await openModelStore();
    try{
      return await new Promise((resolve,reject)=>{
        const request=db.transaction(MODEL_STORE,'readonly').objectStore(MODEL_STORE).get('chennai-main-model');
        request.onsuccess=()=>resolve(request.result||null);
        request.onerror=()=>reject(request.error||new Error('Could not read the saved model.'));
      });
    }finally{db.close();}
  }
  function activateImportedBase(fit=true){
    if(!importedLoaded)return;
    importedRoot.visible=true;
    const overlayKeys=['roads','facilities','water','electricity','drainage','context'];
    document.querySelectorAll('[data-model-layer]').forEach(input=>{
      const key=input.dataset.modelLayer,allowed=overlayKeys.includes(key);
      input.disabled=!allowed;
      if(['water','electricity','drainage'].includes(key)){
        if(groups[key])groups[key].visible=false;
        if(integratedUtilityGroups[key])integratedUtilityGroups[key].visible=allowed&&input.checked&&undergroundMode!=='hidden';
      }else{const group=groups[key];if(group)group.visible=allowed&&input.checked;}
    });
    document.querySelectorAll('[data-model-view]').forEach(b=>b.classList.toggle('active',b.dataset.modelView==='imported'));
    const status=document.getElementById('modelSceneStatus');if(status)status.textContent='CHENNAI SOURCE MAP · INTEGRATED UTILITIES';
    if(fit)fitImportedModel();
  }
  async function loadBundledChennaiModel(){
    const status=document.getElementById('modelLoadStatus');
    if(status)status.textContent='Checking for a bundled Chennai model…';
    try{
      const response=await fetch('/static/models/chennai.glb.gz',{cache:'force-cache'});
      if(!response.ok)throw new Error('No bundled model asset is installed.');
      if(!('DecompressionStream'in window))throw new Error('This browser cannot decompress the bundled model.');
      const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
      const buffer=await new Response(stream).arrayBuffer();
      loadImportedGlb(buffer,'Chennai source model · bundled');
      return true;
    }catch(error){
      console.info('No bundled Chennai model available:',error.message);
      return false;
    }
  }
  async function restoreSavedChennaiModel(){
    try{
      const saved=await readModelFromBrowser();
      if(!saved?.buffer)return false;
      loadImportedGlb(saved.buffer,saved.fileName||'Chennai source model · saved in this browser');
      const status=document.getElementById('modelLoadStatus');
      if(status)status.textContent='Main Chennai map restored from this browser · no re-upload needed';
      const note=document.getElementById('modelDataStatus');
      if(note)note.textContent='Your Chennai GLB was restored from this browser’s local storage. Project roads, facilities and proposed utility corridors are displayed as overlays. The file is stored only in this browser profile and is not synced to other devices.';
      return true;
    }catch(error){
      console.warn('Saved Chennai model could not be restored:',error);
      return false;
    }
  }
  document.getElementById('glbModelFile')?.addEventListener('change',async e=>{
    const file=e.target.files?.[0];if(!file)return;
    const loadStatus=document.getElementById('modelLoadStatus');if(loadStatus)loadStatus.textContent='Loading and validating '+file.name+'…';
    try{
      const buffer=await file.arrayBuffer();
      loadImportedGlb(buffer,file.name);
      try{
        await saveModelInBrowser(buffer,file.name);
        if(loadStatus)loadStatus.textContent='Main Chennai map loaded and saved in this browser · future visits will restore it automatically';
      }catch(storageError){
        console.warn('Model loaded but browser storage failed:',storageError);
        if(loadStatus)loadStatus.textContent='Model loaded for this visit, but browser storage failed: '+storageError.message;
      }
    }catch(error){console.error('GLB import failed',error);if(loadStatus)loadStatus.textContent='Could not load model: '+error.message;}
    finally{e.target.value='';}
  });
  document.querySelectorAll('[data-import-layer]').forEach(input=>input.addEventListener('change',()=>{const g=importedGroups[input.dataset.importLayer];if(g)g.visible=input.checked;}));

  function setLayerState(){
    const overlayKeys=['roads','facilities','water','electricity','drainage','context'];
    document.querySelectorAll('[data-model-layer]').forEach(input=>{
      const key=input.dataset.modelLayer;
      if(importedLoaded&&importedRoot.visible&&overlayKeys.includes(key)){
        if(['water','electricity','drainage'].includes(key)){
          if(groups[key])groups[key].visible=false;
          if(integratedUtilityGroups[key])integratedUtilityGroups[key].visible=input.checked&&undergroundMode!=='hidden';
        }else if(groups[key])groups[key].visible=input.checked;
      }else if(groups[key])groups[key].visible=input.checked;
    });
  }
  document.querySelectorAll('[data-model-layer]').forEach(input=>input.addEventListener('change',setLayerState));
  document.querySelectorAll('[data-underground-mode]').forEach(button=>button.addEventListener('click',()=>{
    if(!importedLoaded)return;
    applyUndergroundMode(button.dataset.undergroundMode);setLayerState();
  }));
  document.getElementById('undergroundCutPosition')?.addEventListener('input',event=>updateUndergroundCut(event.target.value));
  document.getElementById('undergroundDepthExaggeration')?.addEventListener('input',event=>{
    undergroundDepthExaggeration=Number(event.target.value)||120;
    const output=document.getElementById('undergroundDepthExaggerationValue');if(output)output.textContent=undergroundDepthExaggeration+'×';
    if(importedLoaded)buildIntegratedUtilities(projectData);
  });
  document.querySelectorAll('[data-model-view]').forEach(button=>button.addEventListener('click',()=>{
    const view=button.dataset.modelView;
    document.querySelectorAll('[data-model-view]').forEach(b=>b.classList.toggle('active',b===button));
    if(importedLoaded){
      importedRoot.visible=true;
      const selected=view==='surface'?['roads','facilities','context']:
        view==='underground'?['roads','water','electricity','drainage','context']:
        ['roads','facilities','water','electricity','drainage','context'];
      document.querySelectorAll('[data-model-layer]').forEach(x=>{x.checked=selected.includes(x.dataset.modelLayer);});
      document.querySelectorAll('[data-import-layer]').forEach(x=>{
        x.checked=view==='surface'
          ?['terrain','buildings','water','roads','environment','recreation','facilities'].includes(x.dataset.importLayer)
          :view==='underground'
            ?['terrain','buildings','roads','water','rail','environment','recreation'].includes(x.dataset.importLayer)
            :x.dataset.importLayer!=='utilities'||x.checked;
        const group=importedGroups[x.dataset.importLayer];if(group)group.visible=x.checked;
      });
      applyUndergroundMode(view==='underground'?(undergroundMode==='hidden'?'transparent':undergroundMode):'hidden');
      activateImportedBase(true);setLayerState();return;
    }
    importedRoot.visible=false;Object.values(groups).forEach(g=>g.visible=true);
    if(view==='surface'){document.querySelectorAll('[data-model-layer]').forEach(x=>x.checked=['terrain','roads','buildings','facilities','context'].includes(x.dataset.modelLayer));}
    else if(view==='underground'){document.querySelectorAll('[data-model-layer]').forEach(x=>x.checked=['roads','water','electricity','drainage','context'].includes(x.dataset.modelLayer));}
    else {document.querySelectorAll('[data-model-layer]').forEach(x=>x.checked=true);}
    const sceneStatus=document.getElementById('modelSceneStatus');if(sceneStatus)sceneStatus.textContent='PROJECT SIMULATION · APPROXIMATE GEOMETRY';
    document.querySelectorAll('[data-model-layer]').forEach(x=>x.disabled=false);
    setLayerState();
  }));
  document.getElementById('terrainExaggeration')?.addEventListener('input',e=>{const factor=Number(e.target.value);if(terrainGeometry&&terrainBaseHeights){const p=terrainGeometry.attributes.position;for(let i=0;i<p.count;i++)p.setZ(i,terrainBaseHeights[i]*factor);p.needsUpdate=true;terrainGeometry.computeVertexNormals();}if(importedLoaded){importedRoot.scale.y=factor;fitImportedModel();}const out=document.getElementById('terrainExaggerationValue');if(out)out.textContent=factor.toFixed(2)+'×';});
  document.getElementById('resetModel')?.addEventListener('click',()=>{
    theta=.82;phi=.88;if(importedLoaded&&importedRoot.visible){fitImportedModel();}else{radius=Math.max(72,extent*1.65);target.set(0,0,0);cameraUpdate();}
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
    const targets=[...Object.values(groups),...(importedRoot.visible?[importedRoot]:[])].filter(g=>g.visible);
    const hit=ray.intersectObjects(targets,true).find(h=>h.object.userData?.kind||h.object.userData?.description);
    if(hit&&selection){
      const d=hit.object.userData;
      if(d.kind==='Underground utility network'&&Number.isInteger(hit.instanceId)){
        const edge=d.edges?.[hit.instanceId];
        if(edge){selection.innerHTML='<b>'+d.utility+' network segment</b><p>Connection: '+String(edge.from)+' → '+String(edge.to)+'<br>Depth: '+Number(edge.depth).toFixed(2)+' m (simulated)<br>Display exaggeration: '+undergroundDepthExaggeration+'× (visual only)<br>Relative cost: '+Number(edge.cost||0).toFixed(2)+'<br>Capacity assumption: '+Number(edge.capacity||0)+'<br><br>Demonstration corridor; not a verified municipal asset.</p>';return;}
      }
      try{localStorage.setItem('smartcity-selected-feature',JSON.stringify({name:d.name||hit.object.name,type:d.kind||'3D feature',locality:d.locality,lat:d.lat,lon:d.lon}));}catch(e){}
      selection.innerHTML='<b>'+String(d.name||d.kind||hit.object.name).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))+'</b><p>'+String(d.description||'Project demonstration geometry.').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))+'</p>';
    }
  });

  async function init(){
    try{
      const response=await fetch('/api/map');
      if(!response.ok)throw new Error('Local planning API returned '+response.status);
      const data=await response.json();
      if(!Array.isArray(data.nodes)||!Array.isArray(data.roads))throw new Error('Planning data is incomplete.');
      buildCity(data);
      const initialStatus=document.getElementById('modelLoadStatus');if(initialStatus)initialStatus.textContent='Project simulation ready · loading Chennai source model';
      try{const geoResponse=await fetch('/api/demo-layers');if(geoResponse.ok){const geo=await geoResponse.json();addSuppliedBuildings(geo.layers?.buildings);}}catch(e){console.warn('Supplied building footprints unavailable',e);}
      try{const selected=JSON.parse(localStorage.getItem('smartcity-selected-feature')||'null');const key=selected?.locality||selected?.name;const p=nodePositions.get(key);if(p){target.set(p.x,0,p.z);radius=Math.max(18,extent*.42);cameraUpdate();if(selection)selection.innerHTML='<b>'+String(selected.name||key).replace(/[&<>\"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;'}[c]))+'</b><p>Map selection synchronised. Coordinates and attributes remain subject to the selected feature classification.</p>';}}catch(e){}
      const restored=await restoreSavedChennaiModel();
      if(!restored){
        const bundled=await loadBundledChennaiModel();
        if(!bundled){
          const status=document.getElementById('modelDataStatus');
          if(status)status.textContent='Upload your Chennai GLB once using “Upload Chennai model”. It will be saved in this browser and automatically restored on future visits. The GLB geographic bounds are used to position the project overlays.';
          const loadStatus=document.getElementById('modelLoadStatus');if(loadStatus)loadStatus.textContent='Waiting for your first Chennai model upload';
        }
      }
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
