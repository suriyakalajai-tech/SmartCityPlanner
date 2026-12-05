(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const show = (id, html) => { const el=$(id); if(el) el.innerHTML=html; };
  const request = async (url, body, method='POST') => {
    const response=await fetch(url,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
    const data=await response.json(); if(!response.ok) throw new Error(data.error||'Request failed'); return data;
  };
  const locality = () => {const o=$('#queryLocality').selectedOptions[0];return {name:o.value,lat:Number(o.dataset.lat),lon:Number(o.dataset.lon)};};
  $('#runSpatialQuery')?.addEventListener('click',async()=>{
    const p=locality();show('#spatialResults','Searching local layers…');
    try{const d=await request('/api/planning/spatial-query',{lat:p.lat,lon:p.lon,radius_km:Number($('#queryRadius').value)});
      show('#spatialResults',`<div class="advanced-result-head"><b>${d.count} features found</b><span>${d.radius_km} km radius</span></div><div class="advanced-result-list">${d.features.slice(0,35).map(f=>`<div><span><b>${esc(f.name)}</b><small>${esc(f.layer)} · ${esc(f.classification)}</small></span><strong>${f.distance_km} km</strong></div>`).join('')||'<p>No features matched this query.</p>'}</div><p class="advanced-note">${esc(d.method)}. ${esc(d.note)}</p>`);
    }catch(e){show('#spatialResults','<p class="error-text">'+esc(e.message)+'</p>');}
  });
  $('#runCoverage')?.addEventListener('click',async()=>{
    show('#coverageResults','Calculating locality coverage…');
    try{const d=await request('/api/planning/facility-coverage',{category:$('#coverageCategory').value,threshold_km:Number($('#coverageThreshold').value)});
      show('#coverageResults',`<div class="advanced-stat-row"><div><b>${d.coverage_percent}%</b><small>Localities within threshold</small></div><div><b>${d.underserved_count}</b><small>Outside threshold</small></div></div><div class="coverage-bar"><i style="width:${d.coverage_percent}%"></i></div><div class="advanced-result-list">${d.underserved.map(x=>`<div><span><b>${esc(x.locality)}</b><small>Nearest: ${esc(x.nearest_facility)}</small></span><strong>${x.distance_km} km</strong></div>`).join('')||'<p>All locality anchors fall within this threshold.</p>'}</div><p class="advanced-note">${esc(d.note)}</p>`);
    }catch(e){show('#coverageResults','<p class="error-text">'+esc(e.message)+'</p>');}
  });
  $('#runFlood')?.addEventListener('click',async()=>{
    show('#floodResults','Screening supplied historical records…');
    try{const d=await request('/api/planning/flood-exposure',{buffer_km:Number($('#floodBuffer').value)});
      show('#floodResults',`<div class="advanced-stat-row"><div><b>${d.potential_exposure_count}</b><small>Potentially exposed samples</small></div><div><b>${d.historical_records}</b><small>Historical records</small></div></div><div class="advanced-result-list">${d.exposed_features.slice(0,35).map(x=>`<div><span><b>${esc(x.feature)}</b><small>${esc(x.layer)} · ${esc(x.classification)}</small></span><strong>${x.distance_km} km</strong></div>`).join('')||'<p>No sampled assets fell within this threshold.</p>'}</div><p class="advanced-note">${esc(d.note)} <a href="/reports">Open saved analysis #${d.analysis_id}</a></p>`);
    }catch(e){show('#floodResults','<p class="error-text">'+esc(e.message)+'</p>');}
  });
  async function loadScenarios(){
    try{const d=await request('/api/planning/scenarios',null,'GET');
      show('#scenarioList',`<b>Saved scenarios (${d.scenarios.length})</b><div class="advanced-result-list">${d.scenarios.map(s=>`<div><span><b>${esc(s.name)}</b><small>${esc(s.created_at.slice(0,16).replace('T',' '))}</small></span><button class="tool-button" data-delete-scenario="${s.id}">Delete</button></div>`).join('')||'<p>No saved scenarios yet.</p>'}</div><p class="advanced-note">${esc(d.storage_note)}</p>`);
    }catch(e){show('#scenarioList','<p class="error-text">'+esc(e.message)+'</p>');}
  }
  $('#saveScenario')?.addEventListener('click',async()=>{
    const name=$('#scenarioName').value.trim();if(!name){show('#scenarioStatus','Enter a scenario name first.');return;}
    try{const d=await request('/api/planning/scenarios',{name,config:{notes:$('#scenarioNotes').value,source:'Planning tools workspace',classification:'User-authored planning assumptions'}});
      show('#scenarioStatus','Saved scenario #'+d.id+'.');$('#scenarioName').value='';$('#scenarioNotes').value='';loadScenarios();
    }catch(e){show('#scenarioStatus','<span class="error-text">'+esc(e.message)+'</span>');}
  });
  document.addEventListener('click',async e=>{
    const b=e.target.closest('[data-delete-scenario]');if(!b)return;
    try{await request('/api/planning/scenarios/'+b.dataset.deleteScenario,null,'DELETE');loadScenarios();}catch(err){show('#scenarioStatus','<span class="error-text">'+esc(err.message)+'</span>');}
  });
  loadScenarios();
})();