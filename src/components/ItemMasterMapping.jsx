import React,{useEffect,useMemo,useRef,useState} from 'react';
import {buildItemIndex,approveItem,approvalEntry,validateItemSelection,isUnverifiedMapping,mappingIdentity} from '../services/itemMapping';
import {itemMasterRequest,itemMasterApiUrl} from '../services/itemMasterStore';
import {approvedForMapping} from '../services/itemMasterStoreCore';
import {DEFAULT_MAPPING_RULES} from '../services/itemMasterRules';
import '../item-mapping.css';

const defaultName=name=>name.replace(/\.(xlsx?|csv)$/i,'').replace(/\bunmapped\b/gi,'').replace(/\s+/g,' ').trim()||'Party';
const fmt=n=>Number(n||0).toLocaleString('en-IN');
const exact=r=>!isUnverifiedMapping(r)&&r.status!=='MANUALLY VERIFIED';
const approved=r=>r.status==='MANUALLY VERIFIED';
const statusOf=r=>r.displayStatus||r.status;
const attribute=(r,kind)=>kind==='brand'?(r.masterBrand||r.brand):kind==='group'?(r.masterGroup||r.group):'';
const pct=(a,b)=>b?(100*a/b).toFixed(1)+'%':'0%';
function runMapping(masterItems,parties,approvedMap,preferences,rules,storeVersion,onProgress){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('../services/itemMappingWorker.js',import.meta.url),{type:'module'});
    worker.onerror=()=>{worker.terminate();reject(Error('Could not process the workbooks.'));};
    worker.onmessage=({data})=>{
      if(data.error){worker.terminate();reject(Error(data.error));}
      else if(data.result){worker.terminate();resolve(data.result);}
      else onProgress(data.progress);
    };
    Promise.all(parties.map(p=>p.file.arrayBuffer())).then(buffers=>{
      worker.postMessage({masterItems,parties:parties.map((p,i)=>({name:p.name.trim(),fileName:p.file.name,buffer:buffers[i]})),approved:approvedMap,preferences,rules,storeVersion},buffers);
    }).catch(e=>{worker.terminate();reject(e);});
  });
}
function readMasterFile(file){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('../services/itemMappingWorker.js',import.meta.url),{type:'module'});
    worker.onerror=()=>{worker.terminate();reject(Error('Could not read the Item Master.'));};
    worker.onmessage=({data})=>{
      worker.terminate();
      if(data.error)reject(Error(data.error));else resolve(data.masterParsed);
    };
    file.arrayBuffer().then(buffer=>worker.postMessage({action:'parse-master',master:buffer},[buffer]))
      .catch(e=>{worker.terminate();reject(e);});
  });
}
function stats(rows){
  let exactCount=0,approvedCount=0,coverage=0,conflicts=0;
  for(const r of rows){if(exact(r))exactCount++;if(approved(r))approvedCount++;if(r.mappedSku||r.primarySuggestedSku)coverage++;if(statusOf(r)==='REVIEW CONFLICT')conflicts++;}
  const review=rows.filter(r=>!exact(r)&&!approved(r)&&statusOf(r)!=='NO MATCH').length;
  return {total:rows.length,exactCount,approvedCount,coverage,review,unmapped:rows.length-exactCount-approvedCount-review,conflicts};
}
export default function ItemMasterMapping(){
  const [store,setStore]=useState(null),[credentials,setCredentials]=useState({name:'Local user',token:''});
  const [token,setToken]=useState(''),[master,setMaster]=useState(null),[mode,setMode]=useState('replace'),[uploads,setUploads]=useState([]);
  const [result,setResult]=useState(null),[busy,setBusy]=useState(false),[progress,setProgress]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [reuse,setReuse]=useState(true),[partyIndex,setPartyIndex]=useState(0),[status,setStatus]=useState(''),[search,setSearch]=useState(''),[group,setGroup]=useState(''),[brand,setBrand]=useState(''),[minScore,setMinScore]=useState(0),[page,setPage]=useState(1);
  const [preferences,setPreferences]=useState({finish:'PL',color:'IV'}),[review,setReview]=useState(null),[sku,setSku]=useState(''),[lookup,setLookup]=useState(''),[remarks,setRemarks]=useState('');
  const [override,setOverride]=useState(false);
  const [rulesText,setRulesText]=useState(JSON.stringify(DEFAULT_MAPPING_RULES,null,2)),[partial,setPartial]=useState(false),[target,setTarget]=useState('alias');
  const [versionChoice,setVersionChoice]=useState('');
  const autoMasterAttempt=useRef(null),lastMapped=useRef(null);
  const refresh=async creds=>{const data=await itemMasterRequest('state',{},creds);setStore(data);setRulesText(JSON.stringify(data.rules,null,2));setVersionChoice(data.activeVersion);return data;};
  useEffect(()=>{if(!itemMasterApiUrl)refresh(credentials).catch(e=>setError(e.message));},[]);
  const action=async fn=>{setBusy(true);setError('');setNotice('');try{await fn();}catch(e){setError(e.message||'Operation failed.');}finally{setBusy(false);setProgress('');}};
  const reset=()=>{setResult(null);setReview(null);setPage(1);setStatus('');setSearch('');setGroup('');setBrand('');setMinScore(0);setPartyIndex(0);setPartial(false);};
  const saveMaster=(file=master)=>action(async()=>{
    if(!file)return;
    setProgress('Reading master…');
    const items=await readMasterFile(file);
    const data=await itemMasterRequest('master',{items,mode,expectedVersion:store?.activeVersion||''},credentials);
    setStore(data);setVersionChoice(data.activeVersion);setMaster(null);reset();setNotice('Master saved · '+fmt(data.items.length)+' SKUs.');
  });
  const changeStore=async(kind,payload)=>{
    const data=await itemMasterRequest(kind,payload,credentials);setStore(data);return data;
  };
  const map=()=>action(async()=>{
    lastMapped.current={version:store?.activeVersion,files:uploads.map(p=>p.file),names:uploads.map(p=>p.name.trim())};
    const names=uploads.map(p=>p.name.trim().toUpperCase());
    if(names.some(n=>!n)||new Set(names).size!==names.length)throw Error('Give each distributor a unique name or ID.');
    if(!store?.items.length)throw Error('Save an Item Master first.');
    const data=await runMapping(store.items,uploads,reuse?approvedForMapping(store):{},preferences,store.rules,store.activeVersion,setProgress);
    reset();setResult(data);setTarget(data.parties[0].hasDmsMasterCode?'dms-master-code':data.parties[0].hasAlias?'alias':'dms-code');
    setNotice('Processing complete · '+fmt(data.parties.reduce((n,p)=>n+p.rows.length,0))+' rows.');
  });
  useEffect(()=>{
    if(master&&store&&!store.activeVersion&&!itemMasterApiUrl&&!busy&&autoMasterAttempt.current!==master){
      autoMasterAttempt.current=master;
      saveMaster(master);
    }
  },[master,store,busy]);
  useEffect(()=>{
    if(busy||master||!store?.items.length||!uploads.length)return;
    const previous=lastMapped.current;
    if(previous?.version===store.activeVersion&&previous.files.length===uploads.length&&previous.files.every((f,i)=>f===uploads[i].file&&previous.names[i]===uploads[i].name.trim()))return;
    const timer=setTimeout(()=>map(),500);
    return ()=>clearTimeout(timer);
  },[busy,master,store?.activeVersion,uploads]);
  const index=useMemo(()=>result?buildItemIndex(result.items,result.rules):null,[result?.items,result?.rules]);
  const party=result?.parties[partyIndex];
  const allStats=useMemo(()=>stats(result?.parties.flatMap(p=>p.rows)||[]),[result]);
  const filtered=useMemo(()=>party?party.rows.filter(r=>(!status||statusOf(r)===status)&&(!group||attribute(r,'group')===group)&&(!brand||attribute(r,'brand')===brand)&&r.score>=minScore&&(!search||[r.name,r.sku,r.mappedSku,r.primarySuggestedSku].some(v=>String(v||'').toLowerCase().includes(search.toLowerCase())))):[],[party,status,group,brand,minScore,search]);
  const groups=useMemo(()=>[...new Set(party?.rows.map(r=>attribute(r,'group')).filter(Boolean)||[])].sort(),[party]);
  const brands=useMemo(()=>[...new Set(party?.rows.map(r=>attribute(r,'brand')).filter(Boolean)||[])].sort(),[party]);
  const statuses=useMemo(()=>[...new Set(party?.rows.map(statusOf)||[])].sort(),[party]);
  const options=useMemo(()=>{
    if(!index||!review)return [];
    const q=lookup.trim().toLowerCase();
    if(!q)return review.candidates.map(c=>index.items[index.bySku.get(c.sku)]).filter(Boolean);
    return index.items.filter(m=>(m.sku+' '+m.name+' '+m.brand).toLowerCase().includes(q)).slice(0,50);
  },[index,review,lookup]);
  const openReview=r=>{setReview(r);setSku(r.mappedSku||r.primarySuggestedSku||'');setLookup('');setRemarks(r.remarks||'');setOverride(false);setError('');};
  const replaceRow=(old,updated)=>setResult(prev=>({...prev,parties:prev.parties.map((p,i)=>i!==partyIndex?p:{...p,rows:p.rows.map(r=>r.sourceRow===old.sourceRow?updated:r)})}));
  const entryFor=(r,reason)=>{
    const entry=approvalEntry(r,index);
    return {...entry.value,identity:entry.identity,version:result.storeVersion,reason,conflictOverride:r.conflictOverride===true,distributor:r.party,originalName:r.name,originalAlias:r.alias,normalizedName:r.name.trim().toUpperCase().replace(/\s+/g,' ')};
  };
  const ensureVersion=()=>{if(result.storeVersion!==store?.activeVersion)throw Error('Master version changed. Map the files again before approving.');};
  const approve=()=>action(async()=>{
    ensureVersion();
    const updated={...approveItem(review,sku,index,{allowConflict:override,reason:remarks}),remarks};
    const data=await changeStore('approvals',{version:result.storeVersion,entries:[entryFor(updated,remarks||'Manual review')]});
    const a=data.approvals[mappingIdentity(updated.party,updated)];
    replaceRow(review,{...updated,approvedBy:a.approvedBy,approvedAt:a.approvedAt});
    setReview(null);setNotice('Mapping approved and saved.');
  });
  const reject=()=>action(async()=>{
    ensureVersion();
    if(!remarks.trim())throw Error('Enter a reason for rejection.');
    await changeStore('reject',{identity:mappingIdentity(review.party,review),reason:remarks});
    replaceRow(review,{...review,status:'UNMAPPED',displayStatus:'NO MATCH',mappedSku:'',primarySuggestedSku:'',reason:remarks,method:'Rejected',remarks});
    setReview(null);setNotice('Mapping rejected.');
  });
  const bulk=()=>action(async()=>{
    ensureVersion();
    const rows=party.rows.filter(r=>exact(r)&&validateItemSelection(r,r.mappedSku,index).valid);
    if(!rows.length)throw Error('No eligible exact matches in this distributor.');
    const updated=rows.map(r=>({...r,status:'MANUALLY VERIFIED',displayStatus:'APPROVED',method:'Bulk approved exact match',remarks:'Bulk approval of exact match'}));
    const data=await changeStore('approvals',{version:result.storeVersion,entries:updated.map(r=>entryFor(r,r.remarks))});
    const byRow=new Map(updated.map(r=>{const a=data.approvals[mappingIdentity(r.party,r)];return [r.sourceRow,{...r,approvedBy:a.approvedBy,approvedAt:a.approvedAt}];}));
    setResult(prev=>({...prev,parties:prev.parties.map((p,i)=>i===partyIndex?{...p,rows:p.rows.map(r=>byRow.get(r.sourceRow)||r)}:p)}));
    setNotice(fmt(rows.length)+' exact matches approved and saved.');
  });
  const download=kind=>action(async()=>{
    if(kind==='original'){
      const {exportOriginalDs,downloadOriginalDs}=await import('../services/originalDsExport');
      const file=uploads[partyIndex].file;
      const bytes=exportOriginalDs(await file.arrayBuffer(),party,index,file.name,target,true);
      downloadOriginalDs(bytes,file.name);
    }else{
      const {exportItemMapping,exportApprovedCrm,downloadItemWorkbook}=await import('../services/itemMappingExport');
      const bytes=kind==='crm'?await exportApprovedCrm(party,index,result.storeVersion):await exportItemMapping(party,index,result.storeVersion);
      downloadItemWorkbook(bytes,(kind==='crm'?'CRM_':'Detailed_')+party.name);
    }
    setNotice('Workbook download prepared.');
  });
  const eligible=party?.rows.filter(approved).length||0;
  const unresolved=party?.rows.length-eligible||0;
  const selected=index&&sku?validateItemSelection(review||{},sku,index):null;
  return <section className="im-module card">
    <div className="im-heading"><div><span className="eyebrow">PRODUCT DATA · V2</span><h2>Item Master Mapping</h2><p>Maintain the master, review product matches and export approved mappings.</p></div></div>
    <div className="im-export-note"><b>{itemMasterApiUrl?'Shared Item Master':'Browser Item Master'}</b>
      <p>{itemMasterApiUrl?'Connect with your assigned access token.':'Master versions and approvals are saved in this browser using IndexedDB. Shared access requires the optional server.'}</p>
      {itemMasterApiUrl&&<div className="im-actions"><input type="password" placeholder="Access token" value={token} onChange={e=>setToken(e.target.value)}/><button className="secondary" disabled={busy||!token} onClick={()=>action(async()=>{const c={token};await refresh(c);setCredentials(c);reset();setNotice('Connected to shared master.');})}>Connect</button></div>}
      <p>{store?.activeVersion?'Active version '+store.activeVersion+' · '+fmt(store.items.length)+' SKUs':'No saved master yet.'}</p>
    </div>
    <div className="im-upload-grid">
      <label className="im-upload"><b>1 · Item Master</b><span>{master?.name||'Choose master XLSX, XLS or CSV'}</span><input type="file" accept=".xlsx,.xls,.csv" disabled={busy} onChange={e=>{setMaster(e.target.files?.[0]||null);e.target.value='';}}/></label>
      <label className="im-upload"><b>2 · Distributor files</b><span>Choose one or more unmapped reports</span><input type="file" accept=".xlsx,.xls,.csv" multiple disabled={busy} onChange={e=>{setUploads([...e.target.files].map(file=>({file,name:defaultName(file.name)})));reset();e.target.value='';}}/></label>
    </div>
    <div className="im-actions"><select value={mode} disabled={busy} onChange={e=>setMode(e.target.value)}><option value="replace">Replace master</option><option value="update">Update by SKU</option></select>
      <button className="secondary" disabled={!master||!store||busy} onClick={()=>saveMaster()}>Save master version</button></div>
    <p className="im-privacy" role="status">{busy?progress||'Working…':master?'Save the selected master version to continue.':!store?'Connect or load the Item Master first.':!store.activeVersion?'Choose an Item Master to begin.':!uploads.length?'Choose distributor files to start mapping automatically.':result?'Results are ready for review.':'Select Map products to retry processing.'}</p>
    {store&&<details className="im-settings"><summary>Master history and mapping rules</summary>
      <div className="im-actions"><select value={versionChoice} onChange={e=>setVersionChoice(e.target.value)}><option value="">Select version</option>{store.versions.map(v=><option key={v.version} value={v.version}>{v.createdAt.slice(0,10)} · {v.count} SKUs · {v.version.slice(0,8)}</option>)}</select>
      <button className="secondary" disabled={busy||!versionChoice||versionChoice===store.activeVersion} onClick={()=>action(async()=>{await changeStore('activate',{version:versionChoice,expectedVersion:store.activeVersion});reset();setNotice('Master version activated.');})}>Activate version</button></div>
      <p>History events {fmt(store.history.length)} · Saved approvals {fmt(Object.keys(store.approvals).length)}</p>
      <details><summary>Recent audit history</summary><div className="im-table"><table><thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Details</th></tr></thead>
        <tbody>{store.history.slice(-100).reverse().map((h,i)=><tr key={i}><td>{h.at}</td><td>{h.by}</td><td>{h.kind}</td><td>{h.version||h.sku||h.reason||''} {h.changes&&('Added '+h.changes.added+' · Changed '+h.changes.changed+' · Removed '+h.changes.removed)}</td></tr>)}</tbody></table></div></details>
      <label>Brand, colour, word, legacy model dictionaries and weights<textarea rows="12" value={rulesText} onChange={e=>setRulesText(e.target.value)}/></label>
      <button className="secondary" disabled={busy} onClick={()=>action(async()=>{await changeStore('rules',{rules:JSON.parse(rulesText)});reset();setNotice('Mapping rules saved.');})}>Save rules</button>
    </details>}
    {uploads.length>0&&<div className="im-party-list">{uploads.map((p,i)=><label key={i}><span>{p.file.name}</span><input aria-label="Distributor ID or name" value={p.name} disabled={busy} onChange={e=>{setUploads(prev=>prev.map((x,j)=>j===i?{...x,name:e.target.value}:x));reset();}}/></label>)}</div>}
    <div className="im-actions"><label>Preferred finish <select value={preferences.finish} onChange={e=>{setPreferences(p=>({...p,finish:e.target.value}));reset();}}><option value="">No default</option>{['PL','EL','SP'].map(v=><option key={v}>{v}</option>)}</select></label>
      <label>Preferred colour <select value={preferences.color} onChange={e=>{setPreferences(p=>({...p,color:e.target.value}));reset();}}><option value="">No default</option>{['IV','WH','BLK','BLU','GRY','PNK'].map(v=><option key={v}>{v}</option>)}</select></label>
      <label><input type="checkbox" checked={reuse} onChange={e=>setReuse(e.target.checked)}/> Reuse approved mappings</label>
      <button className="primary" disabled={!store?.items.length||!!master||!uploads.length||busy} onClick={map}>{busy?progress||'Working…':'Map products'}</button></div>
    {error&&<p className="im-error" role="alert">{error}</p>}{notice&&<p className="im-notice" role="status">{notice}</p>}
    {result&&party&&<div className="im-results">
      <div className="im-actions"><label>Distributor <select value={partyIndex} onChange={e=>{const i=Number(e.target.value),p=result.parties[i];setPartyIndex(i);setTarget(p.hasDmsMasterCode?'dms-master-code':p.hasAlias?'alias':'dms-code');setReview(null);setPage(1);setStatus('');setSearch('');setGroup('');setBrand('');setPartial(false);}}>{result.parties.map((p,i)=><option key={i} value={i}>{p.name}</option>)}</select></label></div>
      <div className="im-stats">{[['Total items',allStats.total],['Exact matches',allStats.exactCount],['Review candidates',allStats.review],['Approved',allStats.approvedCount],['No match',allStats.unmapped],['Conflicts',allStats.conflicts],['Code coverage',pct(allStats.coverage,allStats.total)],['Verified mapping rate',pct(allStats.approvedCount,allStats.total)]].map(([label,n])=><div key={label}><small>{label}</small><strong>{typeof n==='string'?n:fmt(n)}</strong></div>)}</div>
      <p className="im-privacy">Totals cover all uploaded distributors. Verified mapping rate measures approvals, not measured accuracy.</p>
      <details className="im-settings"><summary>Brand, group and distributor breakdown</summary>
        {['distributor','brand','group'].map(kind=>{
          const buckets=new Map();
          for(const p of result.parties)for(const r of p.rows){const k=kind==='distributor'?p.name:attribute(r,kind)||'Unspecified';if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(r);}
          return <div key={kind}><h4>{kind}</h4><div className="im-table"><table><thead><tr><th>Name</th><th>Items</th><th>Exact</th><th>Approved</th><th>Conflicts</th></tr></thead><tbody>{[...buckets].map(([k,rs])=>{const s=stats(rs);return <tr key={k}><td>{k}</td><td>{fmt(s.total)}</td><td>{fmt(s.exactCount)}</td><td>{fmt(s.approvedCount)}</td><td>{fmt(s.conflicts)}</td></tr>;})}</tbody></table></div></div>;
        })}
        <p>Duplicate source identities {fmt(party.rows.length-new Set(party.rows.map(r=>mappingIdentity(party.name,r))).size)} · Conflicts {fmt(stats(party.rows).conflicts)}</p>
      </details>
      <div className="im-actions"><button className="secondary" disabled={busy||!party.rows.some(exact)} onClick={bulk}>Approve exact matches</button>
        <button className="secondary" disabled={busy} onClick={()=>download('detail')}>Detailed report</button>
        <button className="secondary" disabled={busy||!eligible} onClick={()=>download('crm')}>Approved CRM Excel</button>
        <select value={target} onChange={e=>setTarget(e.target.value)} aria-label="Original DS destination"><option value="alias" disabled={!party.hasAlias}>Alias</option><option value="dms-master-code" disabled={!party.hasDmsMasterCode}>DMS Master Code</option><option value="dms-code" disabled={!party.hasDmsCode}>DMS Code</option></select>
        <button className="primary" disabled={busy||party.legacyXls||!eligible||(unresolved>0&&!partial)||!(target==='alias'?party.hasAlias:target==='dms-code'?party.hasDmsCode:party.hasDmsMasterCode)} onClick={()=>download('original')}>Original DS export</button></div>
      <div className="im-export-note"><b>Original DS / ERP</b><p>Only approved rows update the selected existing column. All other cells and layout remain unchanged. Legacy XLS must be saved as XLSX first.</p>
      {unresolved>0&&<label><input type="checkbox" checked={partial} onChange={e=>setPartial(e.target.checked)}/> Keep original values for {fmt(unresolved)} unapproved rows.</label>}</div>
      <div className="im-actions"><input placeholder="Search product or SKU" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/>
      {[['Status',status,setStatus,statuses],['Group',group,setGroup,groups],['Brand',brand,setBrand,brands]].map(([label,value,set,values])=><select key={label} aria-label={label} value={value} onChange={e=>{set(e.target.value);setPage(1);}}><option value="">All {label}</option>{values.map(v=><option key={v}>{v}</option>)}</select>)}
      <label>Min score <input type="number" min="0" max="100" value={minScore} onChange={e=>{setMinScore(Number(e.target.value));setPage(1);}}/></label></div>
      <div className="im-table"><table><thead><tr><th>Row</th><th>Source product</th><th>Master SKU / suggested</th><th>Official product</th><th>Status</th><th>Score</th><th>Review</th></tr></thead>
      <tbody>{filtered.slice((page-1)*50,page*50).map(r=><tr key={r.sourceRow}><td>{r.sourceRow}</td><td>{r.name}</td><td>{r.mappedSku||r.primarySuggestedSku||'—'}{isUnverifiedMapping(r)&&(r.mappedSku||r.primarySuggestedSku)&&<small>Suggested · verify</small>}</td><td>{index.items[index.bySku.get(r.mappedSku||r.primarySuggestedSku)]?.name||'—'}</td><td><span className={'im-status '+(approved(r)||exact(r)?'mapped':statusOf(r)==='NO MATCH'?'unmapped':'')}>{statusOf(r)}</span>{r.reason&&<small>{r.reason}</small>}</td><td>{r.score}</td><td><button className="secondary" onClick={()=>openReview(r)}>Review</button></td></tr>)}</tbody></table></div>
      <div className="im-actions im-pages"><span>{fmt(filtered.length)} rows · Page {page} of {Math.max(1,Math.ceil(filtered.length/50))}</span><button className="secondary" disabled={page===1} onClick={()=>setPage(p=>p-1)}>Previous</button><button className="secondary" disabled={page*50>=filtered.length} onClick={()=>setPage(p=>p+1)}>Next</button></div>
      {review&&<section className="im-review"><h3>Review source row {review.sourceRow}</h3>
        <div className="im-upload-grid"><div><b>Source</b><p>{review.name}</p><small>{review.sku} · {review.brand} · {review.color}</small></div>
        <div><b>Master</b><p>{selected?.item?.name||'Select a SKU'}</p><small>{selected?.reason||review.reason}</small></div></div>
        <label>Search official Item Master<input value={lookup} onChange={e=>setLookup(e.target.value)} placeholder="SKU or product name"/></label>
        <label>Official SKU<select value={sku} onChange={e=>{setSku(e.target.value);setOverride(false);}}><option value="">Select a SKU</option>
        {sku&&!options.some(m=>m.sku===sku)&&<option value={sku}>{sku}</option>}{options.map(m=><option key={m.sku} value={m.sku}>{m.sku} · {m.name}</option>)}</select></label>
        <ul>{review.candidates.map(c=><li key={c.sku}>{c.sku} · {c.name} · {c.evidenceScore}/100 · {Object.entries(c.evidence||{}).filter(([,v])=>v!==null).map(([k,v])=>k+' '+Math.round(v*100)+'%').join(', ')} {c.differences.join(', ')}</li>)}</ul>
        {selected&&!selected.valid&&<p className="im-error">{selected.reason}</p>}
        {selected?.item&&!selected.valid&&<label className="im-override"><input type="checkbox" checked={override} onChange={e=>setOverride(e.target.checked)}/> I verified the conflicting attributes and approve this exception.</label>}
        <label>Approval or rejection reason<input value={remarks} onChange={e=>setRemarks(e.target.value)}/></label>
        <div className="im-actions"><button className="primary" disabled={busy||!(selected?.valid||(selected?.item&&override))||!remarks.trim()} onClick={approve}>Approve / replace SKU</button><button className="secondary" disabled={busy||!remarks.trim()} onClick={reject}>Reject</button><button className="secondary" onClick={()=>setReview(null)}>Cancel</button></div>
      </section>}
    </div>}
  </section>;
}
