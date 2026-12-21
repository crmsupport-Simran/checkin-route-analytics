import React,{useMemo,useState} from 'react';
import {buildItemIndex,approveItem,approvalEntry,validateItemSelection,ITEM_STATUSES,isUnverifiedMapping} from '../services/itemMapping';
import '../item-mapping.css';

const STORAGE='checkin-item-mapping-approved-v1';
const readSaved=()=>{try{return JSON.parse(localStorage.getItem(STORAGE)||'{}')||{};}catch{return {};}};
const defaultName=name=>name.replace(/\.(xlsx?|csv)$/i,'').replace(/\bunmapped\b/gi,'').replace(/\s+/g,' ').trim()||'Party';
const fmt=n=>Number(n||0).toLocaleString('en-IN');

function runMapping(master,parties,approved,preferences,onProgress){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('../services/itemMappingWorker.js',import.meta.url),{type:'module'});
    worker.onerror=()=>{worker.terminate();reject(Error('Could not process the workbooks. Check their format and try again.'));};
    worker.onmessage=({data})=>{
      if(data.error){worker.terminate();reject(Error(data.error));}
      else if(data.result){worker.terminate();resolve(data.result);}
      else onProgress(data.progress);
    };
    Promise.all([master.arrayBuffer(),...parties.map(p=>p.file.arrayBuffer())]).then(([masterBuffer,...buffers])=>{
      worker.postMessage({master:masterBuffer,parties:parties.map((p,i)=>({name:p.name.trim(),fileName:p.file.name,buffer:buffers[i]})),approved,preferences},[masterBuffer,...buffers]);
    }).catch(error=>{worker.terminate();reject(error);});
  });
}

export default function ItemMasterMapping(){
  const [master,setMaster]=useState(null),[uploads,setUploads]=useState([]),[result,setResult]=useState(null);
  const [busy,setBusy]=useState(false),[progress,setProgress]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [reuse,setReuse]=useState(true),[partyIndex,setPartyIndex]=useState(0),[status,setStatus]=useState(''),[search,setSearch]=useState(''),[page,setPage]=useState(1);
  const [preferences,setPreferences]=useState({finish:'PL',color:'IV'});
  const [partialExport,setPartialExport]=useState(false);
  const [review,setReview]=useState(null),[sku,setSku]=useState(''),[lookup,setLookup]=useState(''),[remarks,setRemarks]=useState('');
  const index=useMemo(()=>result?buildItemIndex(result.items):null,[result]);
  const party=result?.parties[partyIndex];
  const exportTarget=party?.hasAlias?'alias':party?.hasDmsCode?'dms-code':null;
  const exportLabel=exportTarget==='alias'?'Alias':'DMS Code';
  const pendingAliases=party?.rows.filter(isUnverifiedMapping).length||0;
  const verifiedAliases=(party?.rows.length||0)-pendingAliases;
  const filtered=useMemo(()=>party?party.rows.filter(r=>(!status||r.status===status)&&(!search||[r.name,r.sku,r.mappedSku].some(v=>String(v||'').toLowerCase().includes(search.toLowerCase())))):[],[party,status,search]);
  const options=useMemo(()=>{
    if(!index||!review)return [];
    const q=lookup.trim().toLowerCase();
    if(!q)return review.candidates.map(c=>index.items[index.bySku.get(c.sku)]).filter(Boolean);
    return index.items.filter(m=>m.sku.toLowerCase().includes(q)||m.name.toLowerCase().includes(q)).slice(0,50);
  },[index,review,lookup]);
  const reset=()=>{setResult(null);setReview(null);setError('');setNotice('');setPage(1);setStatus('');setSearch('');setPartyIndex(0);setPartialExport(false);};
  const map=async()=>{
    if(!master||!uploads.length)return;
    const names=uploads.map(p=>p.name.trim().toUpperCase());
    if(names.some(n=>!n)||new Set(names).size!==names.length){setError('Give each party a unique, nonblank name.');return;}
    setBusy(true);setError('');setNotice('');setResult(null);
    try{
      const data=await runMapping(master,uploads,reuse?readSaved():{},preferences,setProgress);
      setResult(data);setPartyIndex(0);setPage(1);setStatus('');setSearch('');setReview(null);setPartialExport(false);
    }catch(e){setError(e.message);}finally{setBusy(false);setProgress('');}
  };
  const openReview=r=>{setReview(r);setSku(r.mappedSku||r.candidates[0]?.sku||'');setLookup('');setRemarks(r.remarks||'');setError('');};
  const approve=()=>{
    try{
      const updated={...approveItem(review,sku,index),remarks};
      setResult(prev=>({...prev,parties:prev.parties.map((p,i)=>i!==partyIndex?p:{...p,rows:p.rows.map(r=>r.sourceRow===review.sourceRow?updated:r)})}));
      setReview(null);setPartialExport(false);setNotice('Selection verified for this report. Save approvals to reuse them next time.');setError('');
    }catch(e){setError(e.message);}
  };
  const saveApproved=()=>{
    try{
      const saved=readSaved();let count=0;
      for(const p of result.parties)for(const r of p.rows)if(r.status==='MANUALLY VERIFIED'){
        const entry=approvalEntry(r,index);saved[entry.identity]=entry.value;count++;
      }
      localStorage.setItem(STORAGE,JSON.stringify(saved));setNotice(count+' manually verified mappings saved in this browser.');setError('');
    }catch{setError('Browser storage is unavailable or full.');}
  };
  const download=async()=>{
    setError('');
    try{const {exportOriginalDs,downloadOriginalDs}=await import('../services/originalDsExport');
      const file=uploads[partyIndex].file;
      const bytes=exportOriginalDs(await file.arrayBuffer(),party,index,file.name,exportTarget);
      downloadOriginalDs(bytes,file.name);
      setNotice('Original DS format exported. Only verified '+exportLabel+' cells were updated.');
    }catch(e){setError(e.message||'Excel export failed.');}
  };
  return <section className="im-module card">
    <div className="im-heading"><div><span className="eyebrow">PRODUCT DATA</span><h2>Item Master Mapping</h2><p>Match party products to official Item Master SKUs and review uncertain variants.</p></div></div>
    <div className="im-upload-grid">
      <label className="im-upload"><b>1 · Item Master</b><span>{master?.name||'Choose official master (.xlsx, .xls, .csv)'}</span>
        <input type="file" accept=".xlsx,.xls,.csv" disabled={busy} onChange={e=>{setMaster(e.target.files?.[0]||null);reset();e.target.value='';}}/></label>
      <label className="im-upload"><b>2 · Party files</b><span>Choose one or more customer workbooks</span>
        <input type="file" accept=".xlsx,.xls,.csv" multiple disabled={busy} onChange={e=>{setUploads([...e.target.files].map(file=>({file,name:defaultName(file.name)})));reset();e.target.value='';}}/></label>
    </div>
    {uploads.length>0&&<div className="im-party-list">{uploads.map((p,i)=><label key={i}><span>{p.file.name}</span><input aria-label={'Party name for '+p.file.name} value={p.name} disabled={busy} onChange={e=>{setUploads(prev=>prev.map((x,j)=>j===i?{...x,name:e.target.value}:x));reset();}}/></label>)}</div>}
    <div className="im-actions im-preferences">
      <label>Preferred finish <select value={preferences.finish} disabled={busy} onChange={e=>{setPreferences(p=>({...p,finish:e.target.value}));reset();}}><option value="">No default</option>{['PL','EL','SP'].map(v=><option key={v}>{v}</option>)}</select></label>
      <label>Preferred colour <select value={preferences.color} disabled={busy} onChange={e=>{setPreferences(p=>({...p,color:e.target.value}));reset();}}><option value="">No default</option>{['IV','WH','BLK','BLU','GRY','PK','GRN'].map(v=><option key={v}>{v}</option>)}</select></label>
      <small>Used only when the source omits a variant. Assumed SKUs require review.</small>
    </div>
    <div className="im-actions"><label><input type="checkbox" checked={reuse} disabled={busy} onChange={e=>setReuse(e.target.checked)}/> Reuse saved party approvals</label>
      <button className="primary" disabled={!master||!uploads.length||busy} onClick={map}>{busy?progress||'Mapping…':'Map products'}</button>
      <button className="secondary" disabled={busy} onClick={()=>{try{localStorage.removeItem(STORAGE);setNotice('Saved mappings cleared from this browser.');}catch{setError('Browser storage is unavailable.');}}}>Clear saved mappings</button></div>
    {error&&<p className="im-error" role="alert">{error}</p>}{notice&&<p className="im-notice" role="status">{notice}</p>}
    {result&&party&&<div className="im-results">
      <div className="im-actions"><label>Party <select value={partyIndex} onChange={e=>{setPartyIndex(Number(e.target.value));setPage(1);setReview(null);setStatus('');setSearch('');setPartialExport(false);setError('');}}>{result.parties.map((p,i)=><option key={i} value={i}>{p.name}</option>)}</select></label>
        <button className="primary" disabled={!exportTarget||party.legacyXls||!verifiedAliases||(pendingAliases>0&&!partialExport)} onClick={download}>Download original DS{exportTarget?' with '+exportLabel:''}</button>
        <button className="secondary" onClick={saveApproved}>Save approved mappings</button></div>
      <div className="im-export-note" role="status">
        <b>DS / ERP export</b>
        {!exportTarget?<p>No unique Alias or DMS Code column exists in this DS file. Upload the original template containing one of these columns. No columns will be added.</p>:
          party.legacyXls?<p>Legacy binary XLS cannot be safely edited here. Save a copy as XLSX in Excel, then upload it.</p>:
          <><p>{exportTarget==='dms-code'?'No unique Alias column was found. The existing DMS Code column will receive verified master SKUs. ':''}{fmt(verifiedAliases)} verified {exportLabel} cells will be updated. All other cells, sheets, columns and layout stay unchanged. Existing {exportLabel} values on verified rows will be replaced.</p>
          {pendingAliases>0&&<label><input type="checkbox" checked={partialExport} onChange={e=>setPartialExport(e.target.checked)}/> Download with {fmt(pendingAliases)} unresolved rows retaining their original {exportLabel} values.</label>}</>}
      </div>
      <div className="im-stats">{[['Master SKUs',result.items.length],['Party records',party.rows.length],['Mapped',party.rows.filter(r=>!isUnverifiedMapping(r)).length],['Needs review',party.rows.filter(isUnverifiedMapping).length]].map(([label,n])=><div key={label}><small>{label}</small><strong>{fmt(n)}</strong></div>)}</div>
      <div className="im-actions"><input placeholder="Search product or SKU" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/>
        <select aria-label="Filter mapping status" value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}><option value="">All statuses</option>{ITEM_STATUSES.map(s=><option key={s}>{s}</option>)}</select></div>
      <div className="im-table"><table><thead><tr><th>Source row</th><th>Customer product</th><th>Master SKU</th><th>Official product</th><th>Status</th><th>Score</th><th>Review</th></tr></thead>
        <tbody>{filtered.slice((page-1)*50,page*50).map(r=><tr key={r.sourceRow}><td>{r.sourceRow}</td><td>{r.name}</td><td>{r.status==='SUGGESTED SKU - REVIEW REQUIRED'&&<small>Suggested SKU</small>}{r.mappedSku||((r.suggestedSkus||[]).length?<><small>Suggested candidates</small>{r.suggestedSkus.slice(0,3).join(' · ')}{r.suggestedSkus.length>3&&` · +${r.suggestedSkus.length-3} more`}</>:'No master candidate')}</td><td>{r.mappedSku?index.items[index.bySku.get(r.mappedSku)]?.name:'See Review for candidates'}</td><td><span title={r.reason} className={'im-status '+(!isUnverifiedMapping(r)?'mapped':'')}>{r.status}</span>{r.reason&&<small> {r.reason}</small>}</td><td>{r.score}</td><td><button className="secondary" onClick={()=>openReview(r)}>Review</button></td></tr>)}</tbody></table></div>
      <div className="im-actions im-pages"><span>{fmt(filtered.length)} rows · Page {page} of {Math.max(1,Math.ceil(filtered.length/50))}</span>
        <button className="secondary" disabled={page===1} onClick={()=>setPage(p=>p-1)}>Previous</button><button className="secondary" disabled={page*50>=filtered.length} onClick={()=>setPage(p=>p+1)}>Next</button></div>
      {review&&<section className="im-review" aria-label="Verify product mapping"><h3>Verify source row {review.sourceRow}</h3><p>{review.name}</p><p>{review.reason||review.method}</p>
        <label>Search official Item Master<input value={lookup} onChange={e=>setLookup(e.target.value)} placeholder="SKU or product name"/></label>
        <label>Official SKU<select value={sku} onChange={e=>setSku(e.target.value)}>
          <option value="">Select a SKU</option>
          {sku&&!options.some(m=>m.sku===sku)&&<option value={sku}>{sku} · {index.items[index.bySku.get(sku)]?.name}</option>}
          {options.map(m=><option key={m.sku} value={m.sku}>{m.sku} · {m.name}</option>)}</select></label>
        {review.candidates.length>0&&!lookup&&<ul>{review.candidates.map(c=><li key={c.sku}>{c.sku} · {c.name} · {c.score}/100{c.differences.length?' · '+c.differences.join(', '):''}</li>)}</ul>}
        {sku&&!validateItemSelection(review,sku,index).valid&&<p className="im-error">{validateItemSelection(review,sku,index).reason}</p>}
        <label>Verification remarks<input value={remarks} onChange={e=>setRemarks(e.target.value)}/></label>
        <div className="im-actions"><button className="primary" disabled={!sku||!validateItemSelection(review,sku,index).valid} onClick={approve}>Confirm SKU</button><button className="secondary" onClick={()=>setReview(null)}>Cancel</button></div>
      </section>}
    </div>}
    <p className="im-privacy">Files are processed in this browser. Only mappings you explicitly save remain in browser storage. Upload files again after refresh.</p>
  </section>;
}
