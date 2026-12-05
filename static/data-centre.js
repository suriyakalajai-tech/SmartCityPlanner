(()=>{
 const $=s=>document.querySelector(s),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const host=$('#datasetCatalogue');if(!host)return;let datasets=[];
 const categories=['Boundaries','Transport','Buildings','Facilities','Environment','Utilities','Planning simulation','Other'];
 function render(){
  const q=($('#datasetSearch')?.value||'').trim().toLowerCase(),cat=$('#datasetCategory')?.value||'';
  const filtered=datasets.filter(d=>(!cat||d.category===cat)&&(!q||[d.name,d.category,d.source,d.classification].join(' ').toLowerCase().includes(q)));
  host.innerHTML=filtered.length?filtered.map(d=>'<article class="dataset-card"><div class="dataset-card-top"><span class="dataset-category">'+esc(d.category)+'</span><span class="dataset-count">'+Number(d.record_count).toLocaleString()+' records</span></div><h3>'+esc(d.name)+'</h3><div class="dataset-meta-grid">'+[['Classification',d.classification],['Source',d.source],['Coverage',d.coverage],['Format',d.format],['Geometry',d.geometry_types?.join(', ')||'Not available'],['CRS',d.crs],['Date',d.date],['Validation',d.validation]].map(([k,v])=>'<div><span>'+esc(k)+'</span><b>'+esc(v||'Not available')+'</b></div>').join('')+'</div>'+(d.notice?'<p class="dataset-notice">'+esc(d.notice)+'</p>':'')+'</article>').join(''):'<div class="catalogue-loading">No datasets match this filter.</div>';
  const visible=$('#visibleDatasetCount');if(visible)visible.textContent=filtered.length+' datasets';
 }
 async function init(){
  try{const response=await fetch('/api/datasets');const data=await response.json();if(!response.ok||!data.available)throw new Error(data.error||'Dataset catalogue unavailable');
   datasets=data.datasets||[];$('#datasetTotal').textContent=data.totals.datasets;$('#recordTotal').textContent=Number(data.totals.records).toLocaleString();$('#catalogueNotice').textContent=data.notice;
   const select=$('#datasetCategory');categories.filter(c=>datasets.some(d=>d.category===c)).forEach(c=>{const option=document.createElement('option');option.value=c;option.textContent=c;select.append(option);});
   render();
  }catch(error){host.innerHTML='<div class="catalogue-loading">Could not load the dataset catalogue: '+esc(error.message)+'</div>';}
 }
 $('#datasetSearch')?.addEventListener('input',render);$('#datasetCategory')?.addEventListener('change',render);init();
})();
