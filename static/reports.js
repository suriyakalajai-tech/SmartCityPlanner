(()=>{
  const search=document.getElementById('reportSearch');
  const moduleFilter=document.getElementById('reportModuleFilter');
  const rows=[...document.querySelectorAll('#reportTable tbody tr[data-module]')];
  const count=document.getElementById('reportCount');
  function applyFilters(){
    let visible=0;
    rows.forEach(row=>{
      const matchesModule=!moduleFilter?.value||row.dataset.module===moduleFilter.value;
      const matchesSearch=!search?.value||row.dataset.search.includes(search.value.trim().toLowerCase());
      row.hidden=!(matchesModule&&matchesSearch);
      if(!row.hidden)visible++;
    });
    if(count)count.textContent=visible+' matching records';
  }
  search?.addEventListener('input',applyFilters);
  moduleFilter?.addEventListener('change',applyFilters);

  const compareButton=document.getElementById('compareRuns');
  const output=document.getElementById('compareResults');
  const baseline=document.getElementById('compareBaseline');
  const scenario=document.getElementById('compareScenario');
  function safe(value){return String(value??'—').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));}
  compareButton?.addEventListener('click',async()=>{
    if(!baseline.value||!scenario.value){output.innerHTML='<div class="compare-empty">Select both a baseline and a scenario run.</div>';return;}
    compareButton.disabled=true;compareButton.textContent='Comparing…';
    try{
      const response=await fetch('/api/reports/compare',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({baseline_id:baseline.value,scenario_id:scenario.value})});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||'Comparison failed');
      if(!data.comparisons.length){output.innerHTML='<div class="compare-empty">No common numeric metrics were available for these runs.</div>';return;}
      const body=data.comparisons.map(metric=>{
        const delta=Number(metric.change),cls=delta>0?'positive':delta<0?'negative':'';
        const sign=delta>0?'+':'';
        return '<tr><td><b>'+safe(metric.label)+'</b></td><td>'+safe(metric.baseline)+' '+safe(metric.unit)+'</td><td>'+safe(metric.scenario)+' '+safe(metric.unit)+'</td><td class="compare-delta '+cls+'">'+sign+safe(delta)+' '+safe(metric.unit)+'</td></tr>';
      }).join('');
      output.innerHTML='<div class="compare-run-labels"><span>BASELINE · #'+safe(data.baseline.id)+' · '+safe(data.baseline.title)+'</span><span>SCENARIO · #'+safe(data.scenario.id)+' · '+safe(data.scenario.title)+'</span></div><div class="table-scroll"><table class="compare-table"><thead><tr><th>Metric</th><th>Baseline</th><th>Scenario</th><th>Change</th></tr></thead><tbody>'+body+'</tbody></table></div><p class="compare-note">'+safe(data.note)+'</p>';
    }catch(error){output.innerHTML='<div class="compare-empty">'+safe(error.message)+'</div>';}
    finally{compareButton.disabled=false;compareButton.textContent='Compare runs →';}
  });
})();
