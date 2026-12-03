import React, { useMemo, useState } from 'react';
import { exportDistributorCsv, importDistributorWorkbook, queryDistributorRows } from '../services/distributorSalesBrowser';
import '../distributor-sales.css';

const money = value => new Intl.NumberFormat('en-IN',{maximumFractionDigits:2}).format(Number(value)||0);
const escapeName = value => String(value||'distributor').replace(/[^a-z0-9-_]+/gi,'-').replace(/^-|-$/g,'');

export default function DistributorSales(){
  const [summary,setSummary]=useState(null),[selected,setSelected]=useState(''),[month,setMonth]=useState(''),[search,setSearch]=useState(''),[page,setPage]=useState(1),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const result=useMemo(()=>selected?queryDistributorRows({distributor:selected,month,search,page,pageSize:50}):null,[selected,month,search,page,summary]);
  const upload=async event=>{const file=event.target.files?.[0];event.target.value='';if(!file)return;setBusy(true);setError('');try{const next=await importDistributorWorkbook(file);setSummary(next);setSelected('');setMonth('');setSearch('');setPage(1);}catch(e){setError(e.message||'Could not read this workbook.');}finally{setBusy(false);}};
  const selectedInfo=summary?.distributors.find(d=>d.code===selected);
  const download=()=>{if(!selected)return;const blob=new Blob(['\ufeff',exportDistributorCsv({distributor:selected,month})],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`${escapeName(selectedInfo?.name||selected)}-${month?escapeName(month):'all-months'}.csv`;a.click();URL.revokeObjectURL(url);};
  return <section className="card ds-module">
    <div className="ds-heading"><div><span className="eyebrow">MIS · DISTRIBUTOR REPORTING</span><h2>Distributor sales</h2><p>Upload the All Segment workbook, filter one distributor, and download its monthly dealer sales in CSV format.</p></div><label className="primary ds-upload">{busy?'Processing workbook…':'↑ Upload MIS workbook'}<input type="file" accept=".xlsx,.xls" onChange={upload} disabled={busy}/></label></div>
    {error&&<div className="notice error" role="alert">{error}</div>}
    {!summary?<div className="ds-empty"><strong>Upload an All Segment MIS workbook to begin.</strong><span>The workbook is processed in this browser tab and is not uploaded to a server.</span></div>:<>
      <div className="ds-meta"><span className="ds-dot"/>{summary.fileName}<span>·</span>{summary.distributorCount.toLocaleString('en-IN')} distributors<span>·</span>{summary.months.length} reporting months<span>·</span>{summary.recordCount.toLocaleString('en-IN')} dealer-month rows</div>
      <div className="ds-filters">
        <label>Distributor<select value={selected} onChange={e=>{setSelected(e.target.value);setPage(1);}}><option value="">Select a distributor</option>{summary.distributors.map(d=><option key={d.code} value={d.code}>{d.name||d.code} · {d.code} ({d.dealerCount} dealers)</option>)}</select></label>
        <label>Month<select value={month} onChange={e=>{setMonth(e.target.value);setPage(1);}}><option value="">All uploaded months</option>{summary.months.map(m=><option key={m.label}>{m.label}</option>)}</select></label>
        <label className="ds-search">Find dealer<input type="search" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}} placeholder="Code or dealer name"/></label>
        <button className="secondary ds-export" disabled={!selected||!result?.total} onClick={download}>↓ Download CSV</button>
      </div>
      {selected&&result&&<>
        <div className="ds-stats"><div><span>Dealers</span><strong>{result.dealerCount.toLocaleString('en-IN')}</strong></div><div><span>Dealer-month rows</span><strong>{result.total.toLocaleString('en-IN')}</strong></div><div className="ds-total"><span>Sales total across segments</span><strong>{money(Object.values(result.totals).reduce((a,b)=>a+b,0))}</strong></div></div>
        {!!selectedInfo?.warnings?.skippedRows&&<div className="notice">{selectedInfo.warnings.skippedRows} incomplete source rows were skipped.</div>}
        <div className="ds-table-wrap"><table className="ds-table"><thead><tr><th>Customer code</th><th>Customer name</th><th>Month</th><th>Year</th><th>Distributor code</th><th>Distributor name</th><th>PTMT</th><th>CP bath fittings</th><th>Flowshield</th><th>Sanitaryware</th><th>Water tank</th></tr></thead><tbody>{result.rows.length?result.rows.map((row,i)=><tr key={`${row.dealerCode}-${row.month}-${row.year}-${i}`}><td>{row.dealerCode}</td><td>{row.dealerName}</td><td>{row.month}</td><td>{row.year}</td><td>{row.distributorCode}</td><td>{row.distributorName}</td><td>{money(row.PTMT)}</td><td>{money(row['CP BATH FITTING'])}</td><td>{money(row['CPVC PIPE'])}</td><td>{money(row['SANITARY WARE'])}</td><td>{money(row['WATER TANK'])}</td></tr>):<tr><td colSpan="11" className="ds-empty-row">No dealer rows match these filters.</td></tr>}</tbody></table></div>
        <div className="ds-pagination"><span>Showing {result.total?((page-1)*50+1).toLocaleString('en-IN'):0}–{Math.min(page*50,result.total).toLocaleString('en-IN')} of {result.total.toLocaleString('en-IN')} rows</span><button className="secondary" disabled={page<=1} onClick={()=>setPage(p=>p-1)}>← Previous</button><span>Page {page}</span><button className="secondary" disabled={page*50>=result.total} onClick={()=>setPage(p=>p+1)}>Next →</button></div>
      </>}
      <p className="ds-privacy">Private browser processing · Your selected workbook remains in this browser session and clears on refresh. This site does not save it to a server.</p>
    </>}
  </section>;
}
