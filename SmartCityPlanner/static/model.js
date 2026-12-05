(() => {
  const canvas=document.getElementById('utilityModel');if(!canvas)return;
  const ctx=canvas.getContext('2d');let yaw=-.55,pitch=.58,zoom=1,drag=null;
  const visible={surface:true,water:true,electricity:true,drainage:true};
  const theme=()=>getComputedStyle(document.documentElement);
  function resize(){const r=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,2);canvas.width=Math.round(r.width*dpr);canvas.height=Math.round(r.height*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);draw();}
  function project(x,y,z){const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);const rx=x*cy-z*sy,rz=x*sy+z*cy;return {x:canvas.clientWidth/2+rx*zoom,y:canvas.clientHeight*.55+(rz*sp-y*cp)*zoom};}
  function line(points,color,width=2){ctx.beginPath();points.forEach((p,i)=>{const q=project(...p);i?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y)});ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';ctx.stroke();}
  function box(x,y,z,w,h,d,fill){const p=[project(x,y,z),project(x+w,y,z),project(x+w,y,z+d),project(x,y,z+d),project(x,y-h,z),project(x+w,y-h,z),project(x+w,y-h,z+d),project(x,y-h,z+d)];const faces=[[0,1,2,3],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]];faces.forEach((f,i)=>{ctx.beginPath();f.forEach((n,j)=>j?ctx.lineTo(p[n].x,p[n].y):ctx.moveTo(p[n].x,p[n].y));ctx.closePath();ctx.fillStyle=fill[i]||fill[0];ctx.fill();ctx.strokeStyle='rgba(90,110,120,.24)';ctx.stroke();});}
  function draw(){const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;const css=theme(),bg=css.getPropertyValue('--map').trim(),ink=css.getPropertyValue('--muted').trim();ctx.clearRect(0,0,w,h);ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);zoom=Math.min(w/750, h/430)*zoomBase;
    // ground plane
    box(-230,0,-110,460,7,220,['#dce3e6','#cbd5da','#bfcbd1','#d2dce0','#c5d0d5']);
    if(visible.surface){box(-230,8,-16,460,4,32,['#aeb9bf','#8d9aa2','#7e8b93','#9aa7ae','#89969e']);
      box(-175,15,-72,55,45,38,['#d9e0e3','#c5d0d5','#b7c3c9','#cbd5d9','#bac6cc']);box(102,15,40,65,58,42,['#d9e0e3','#c5d0d5','#b7c3c9','#cbd5d9','#bac6cc']);
      for(let i=-190;i<210;i+=25)line([[i,18,0],[i+10,18,0]],'#eef1f2',2);
    }
    // strata
    for(let y=-15;y>=-95;y-=20){line([[-220,y,-100],[220,y,-100],[220,y,100],[-220,y,100],[-220,y,-100]],'rgba(130,145,153,.22)',1);}
    if(visible.water){line([[-205,-38,-58],[-120,-38,-58],[-35,-38,-40],[55,-38,-40],[170,-38,-18]],'#6595a4',9);line([[-205,-38,-58],[-120,-38,-58],[-35,-38,-40],[55,-38,-40],[170,-38,-18]],'rgba(255,255,255,.45)',2);}
    if(visible.electricity){line([[-190,-20,62],[-90,-20,62],[5,-20,42],[110,-20,42],[190,-20,62]],'#9b896a',5);line([[-190,-20,68],[-90,-20,68],[5,-20,48],[110,-20,48],[190,-20,68]],'#c4b18c',2);}
    if(visible.drainage){line([[-205,-72,12],[-115,-72,12],[-20,-72,0],[75,-72,0],[185,-72,-8]],'#78958a',12);line([[-205,-72,12],[-115,-72,12],[-20,-72,0],[75,-72,0],[185,-72,-8]],'rgba(255,255,255,.35)',2);}
    ctx.fillStyle=ink;ctx.font='10px system-ui';const labels=[['WATER PIPE',-165,-48,-58],['POWER DUCT',-130,-28,62],['DRAINAGE',-110,-83,12]];labels.forEach(([t,x,y,z])=>{if(visible[t==='WATER PIPE'?'water':t==='POWER DUCT'?'electricity':'drainage']){const p=project(x,y,z);ctx.fillText(t,p.x,p.y-9);}});
    ctx.fillStyle=ink;ctx.font='9px system-ui';ctx.fillText('SURFACE LEVEL',16,24);ctx.fillText('DEPTH SHOWN CONCEPTUALLY',16,h-18);
  }
  let zoomBase=1;
  canvas.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY,yaw,pitch};canvas.setPointerCapture(e.pointerId)});
  canvas.addEventListener('pointermove',e=>{if(!drag)return;yaw=drag.yaw+(e.clientX-drag.x)*.008;pitch=Math.max(.18,Math.min(1.25,drag.pitch+(e.clientY-drag.y)*.006));draw()});
  canvas.addEventListener('pointerup',()=>drag=null);canvas.addEventListener('pointercancel',()=>drag=null);
  canvas.addEventListener('wheel',e=>{e.preventDefault();zoomBase=Math.max(.65,Math.min(1.7,zoomBase+(e.deltaY<0?.08:-.08)));draw()},{passive:false});
  document.querySelectorAll('[data-model-layer]').forEach(input=>input.addEventListener('change',()=>{visible[input.dataset.modelLayer]=input.checked;draw()}));
  document.getElementById('resetModel')?.addEventListener('click',()=>{yaw=-.55;pitch=.58;zoomBase=1;draw()});
  window.addEventListener('resize',resize);document.documentElement.addEventListener('themechange',draw);resize();
})();
