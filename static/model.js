import * as THREE from './vendor/three.module.js';
(() => {
 const host=document.getElementById('utilityModel');if(!host)return;
 const selection=document.getElementById('modelSelection');
 const scene=new THREE.Scene();scene.background=new THREE.Color(0xe3edf1);scene.fog=new THREE.Fog(0xe3edf1,32,75);
 const camera=new THREE.PerspectiveCamera(42,1,.1,180);
 let radius=25,theta=.78,phi=1.05,target=new THREE.Vector3(0,.6,0);
 let renderer;
 try{
  renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  host.replaceChildren(renderer.domElement);
 }catch(error){
  console.error('3D viewer initialization failed:',error);
  host.innerHTML='<div style="padding:28px;color:var(--ink);font:12px/1.6 system-ui">The 3D viewer could not start because WebGL is unavailable or blocked in this browser. Try enabling hardware acceleration or opening the page in a supported browser.</div>';
  if(selection)selection.textContent='3D rendering unavailable in this browser.';
  return;
 }
 scene.add(new THREE.HemisphereLight(0xf3f8ff,0x66746d,2));
 const sun=new THREE.DirectionalLight(0xffffff,2.2);sun.position.set(-12,22,12);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);scene.add(sun);
 const fill=new THREE.DirectionalLight(0x8cc9e8,.75);fill.position.set(14,9,-12);scene.add(fill);
 const mat=(color,roughness=.82,metalness=.02)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
 const M={soil:new THREE.MeshStandardMaterial({color:0xb58d67,transparent:true,opacity:.18,depthWrite:false,roughness:.95}),side:mat(0x94704f),road:new THREE.MeshStandardMaterial({color:0x414b55,roughness:.9,transparent:true,opacity:.52,depthWrite:false}),mark:mat(0xf4f1d8),building:mat(0xd8e0e5),building2:mat(0xaebdc6),glass:mat(0x83b6ca,.3,.15),water:mat(0x168ed0,.32,.12),power:mat(0xe0a331,.45,.15),drain:mat(0x328e79,.48,.08),metal:mat(0x6b747a,.5,.2)};
 const surface=new THREE.Group(),water=new THREE.Group(),electricity=new THREE.Group(),drainage=new THREE.Group(),context=new THREE.Group();scene.add(surface,water,electricity,drainage,context);
 function box(parent,name,x,y,z,w,h,d,material){const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);o.name=name;o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o;}
 function pipe(parent,name,pts,r,material){const curve=new THREE.CatmullRomCurve3(pts.map(p=>new THREE.Vector3(...p)));const o=new THREE.Mesh(new THREE.TubeGeometry(curve,64,r,12,false),material);o.name=name;o.castShadow=true;parent.add(o);return o;}
 box(context,'Soil cutaway',0,-1.15,0,26,2.3,15,M.soil);
 box(context,'Front geological section',0,-1.15,7.56,26,2.3,.08,M.side);
 for(let i=0;i<3;i++)box(context,'Geological stratum '+(i+1),0,-.55-i*.55,7.62,25.8,.035,.035,mat([0x927357,0xc2a17d,0x806b59][i]));
 box(surface,'Road carriageway',0,.12,0,26,.22,5.2,M.road);
 box(surface,'North sidewalk',0,.16,-3.35,26,.28,1.25,mat(0xb9c4c7));box(surface,'South sidewalk',0,.16,3.35,26,.28,1.25,mat(0xb9c4c7));
 for(let x=-12;x<13;x+=2.2)box(surface,'Road lane marking',x,.245,0,.95,.018,.12,M.mark);
 const buildings=[[-9,-5.2,2.2,3.2,2.7],[-4.7,-5.3,2.7,4.2,3.1],[1,-5.4,2.5,3.3,2.8],[7,-5.4,3.1,4.8,3.2],[11,-5.2,2.1,2.8,2.6],[-8,5.2,2.8,3.5,2.6],[-2.5,5.3,2.4,4.5,3],[4,5.2,3.1,3.7,2.8],[9.5,5.2,2.3,3.1,2.7]];
 buildings.forEach((b,i)=>{const [x,z,w,h,d]=b;const o=box(surface,'Building '+(i+1),x,h/2+.28,z,w,h,d,i%3===0?M.building2:M.building);o.userData={kind:'Building',description:'Conceptual building mass; not a surveyed footprint.'};for(let floor=0;floor<Math.floor(h);floor++)for(let side of [-1,1])box(surface,'Facade window',x+side*(w/2+.012),.65+floor*.85,z,w*.12,.32,.025,M.glass);});
 pipe(water,'Water main · 2.2 m assumed depth',[[-12,-.42,-1.6],[-7,-.48,-1.5],[-2,-.5,-1.25],[3,-.52,-1.15],[8,-.55,-.8],[12,-.58,-.5]],.22,M.water);
 pipe(electricity,'Electricity duct · 1.1 m assumed depth',[[-12,-.25,1.55],[-7,-.3,1.55],[-2,-.32,1.35],[3,-.34,1.25],[8,-.38,1.55],[12,-.4,1.7]],.12,M.power);
 pipe(drainage,'Drainage main · 2.8 m assumed depth',[[-12,-.92,.1],[-7,-.98,.05],[-2,-1.02,.15],[3,-1.08,.25],[8,-1.12,.4],[12,-1.16,.55]],.28,M.drain);
 for(let x=-10;x<=10;x+=5){const chamber=box(context,'Utility access chamber',x,-.05,-2.35,.68,.32,.68,M.metal);chamber.userData={kind:'Access chamber',description:'Conceptual inspection chamber connecting surface and underground service corridors.'};box(context,'Service riser',x,-.4,-1.65,.13,.85,.13,M.metal);}
 for(const x of [-11,-6,0,6,11]){const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.09,.13,1.1,8),mat(0x806047));trunk.position.set(x,.75,4.7);trunk.name='Street tree trunk';surface.add(trunk);const crown=new THREE.Mesh(new THREE.SphereGeometry(.62,12,10),mat(0x5d9675));crown.position.set(x,1.55,4.7);crown.name='Street tree canopy';surface.add(crown);}
 const groups={surface,water,electricity,drainage};
 document.querySelectorAll('[data-model-layer]').forEach(input=>input.addEventListener('change',()=>{if(groups[input.dataset.modelLayer])groups[input.dataset.modelLayer].visible=input.checked;}));
 function cameraUpdate(){phi=Math.max(.25,Math.min(1.48,phi));radius=Math.max(10,Math.min(48,radius));camera.position.set(target.x+radius*Math.sin(phi)*Math.sin(theta),target.y+radius*Math.cos(phi),target.z+radius*Math.sin(phi)*Math.cos(theta));camera.lookAt(target);}
 function reset(){theta=.78;phi=1.05;radius=25;target.set(0,.6,0);cameraUpdate();}
 document.getElementById('resetModel')?.addEventListener('click',reset);
 let pointer=null,moved=false;
 renderer.domElement.addEventListener('pointerdown',e=>{pointer={x:e.clientX,y:e.clientY,theta,phi};moved=false;renderer.domElement.setPointerCapture(e.pointerId);});
 renderer.domElement.addEventListener('pointermove',e=>{if(!pointer)return;const dx=e.clientX-pointer.x,dy=e.clientY-pointer.y;if(Math.abs(dx)+Math.abs(dy)>3)moved=true;theta=pointer.theta-dx*.006;phi=pointer.phi+dy*.005;cameraUpdate();});
 const end=()=>{pointer=null;};renderer.domElement.addEventListener('pointerup',end);renderer.domElement.addEventListener('pointercancel',end);
 renderer.domElement.addEventListener('wheel',e=>{e.preventDefault();radius*=e.deltaY>0?1.08:.92;cameraUpdate();},{passive:false});
 const ray=new THREE.Raycaster(),mouse=new THREE.Vector2();
 renderer.domElement.addEventListener('click',e=>{if(moved)return;const r=renderer.domElement.getBoundingClientRect();mouse.set((e.clientX-r.left)/r.width*2-1,-((e.clientY-r.top)/r.height)*2+1);ray.setFromCamera(mouse,camera);const hit=ray.intersectObjects(scene.children,true).find(h=>h.object.name&&!['Road lane marking','Facade window','Street tree trunk','Street tree canopy','Soil cutaway','Front geological section','Road carriageway','North sidewalk','South sidewalk'].includes(h.object.name));if(hit&&selection)selection.textContent=(hit.object.userData.kind||hit.object.name)+': '+(hit.object.userData.description||'Conceptual infrastructure element from the local demonstration model.');});
 const resize=()=>{const w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();};
 new ResizeObserver(resize).observe(host);window.addEventListener('resize',resize);reset();resize();
 function render(){renderer.render(scene,camera);requestAnimationFrame(render);}render();
})();