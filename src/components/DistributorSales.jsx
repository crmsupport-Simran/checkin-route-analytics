import React, { useMemo, useState } from 'react';
import { exportDistributorCsv, importDistributorWorkbook, queryDistributorAnnualTotals, queryDistributorRows } from '../services/distributorSalesBrowser';
import '../distributor-sales.css';

const money = value => new Intl.NumberFormat('en-IN',{maximumFractionDigits:2}).format(Number(value)||0);
const amountOrDash = value => value==null?'—':money(value);
const signedMoney = value => value==null?'—':`${value>0?'+':value<0?'−':''}${money(Math.abs(value))}`;
const escapeName = value => String(value||'distributor').replace(/[^a-z0-9-_]+/gi,'-').replace(/^-|-$/g,'');

export default function DistributorSales(){
  const [summary,setSummary]=useState(null),[selected,setSelected]=useState(''),[month,setMonth]=useState(''),[search,setSearch]=useState(''),[page,setPage]=useState(1),[busy,setBusy]=useState(false),[error,setError]=useState(''),[annualYear,setAnnualYear]=useState('');
  const result=useMemo(()=>selected?queryDistributorRows({distributor:selected,month,search,page,pageSize:50}):null,[selected,month,search,page,summary]);
  const upload=async event=>{const file=event.target.files?.[0];event.target.value='';if(!file)return;setBusy(true);setError('');try{const next=await importDistributorWorkbook(file);setSummary(next);setSelected('');setMonth('');setSearch('');setPage(1);setAnnualYear('');}catch(e){setError(e.message||'Could not read this workbook.');}finally{setBusy(false);}};
  const selectedInfo=summary?.distributors.find(d=>d.code===selected);
  const annualYears=Object.keys(selectedInfo?.annualTotals||{}).sort();
  const latestPopulatedYear=[...annualYears].reverse().find(year=>Object.values(selectedInfo.annualTotals[year].segmentTotals).some(value=>value!==0));
  const annualYearToShow=annualYears.includes(annualYear)?annualYear:(latestPopulatedYear||annualYears.at(-1)||'');
  const annualData=useMemo(()=>selected&&annualYearToShow?queryDistributorAnnualTotals({distributor:selected,fiscalYear:annualYearToShow}):null,[selected,annualYearToShow,summary]);
  const annualSegmentLabels=[['PTMT','PTMT'],['CP BATH FITTING','CP bath fittings'],['CPVC PIPE','Flowshield / CPVC'],['SANITARY WARE','Sanitaryware'],['WATER TANK','Water tank']];
  const uploadedPeriod=summary?.months.length?`${summary.months[0].label} – ${summary.months.at(-1).label}`:'Uploaded months';
  const annualMonthRange=annualData?.uploadedMonths.length?`${annualData.uploadedMonths[0]} – ${annualData.uploadedMonths.at(-1)}`:'';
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
        <div className="ds-stats"><div><span>Dealers</span><strong>{result.dealerCount.toLocaleString('en-IN')}</strong></div><div><span>Dealer-month rows</span><strong>{result.total.toLocaleString('en-IN')}</strong></div><div className="ds-total"><span>Uploaded-month total</span><strong>{money(Object.values(result.totals).reduce((a,b)=>a+b,0))}</strong><small>{month||uploadedPeriod} · current period</small></div></div>
        {annualYears.length>0&&<section className="ds-annual" aria-label="Segment-wise MIS and dashboard comparison">
          <div className="ds-annual-head"><div><span className="eyebrow">SEGMENT-WISE · FINANCIAL YEAR COMPARISON</span><h3>MIS report vs dashboard</h3><p>{selectedInfo?.name||selected} · MIS annual columns compared with uploaded months for the selected FY.</p></div><label>Financial year<select value={annualYearToShow} onChange={event=>setAnnualYear(event.target.value)}>{annualYears.map(year=><option key={year} value={year}>{selectedInfo.annualTotals[year].label}</option>)}</select></label></div>
          <div className="ds-compare-cards"><div><span>MIS report total</span><strong>{amountOrDash(annualData?.annualTotal)}</strong><small>{annualData?.label||'Selected FY'} · available segment columns</small></div><div><span>Dashboard FY total</span><strong>{amountOrDash(annualData?.monthlyTotal)}</strong><small>{annualMonthRange||'No uploaded months for this FY'}</small></div><div><span>Difference · dashboard − MIS</span><strong>{signedMoney(annualData?.varianceTotal)}</strong><small>{annualData?.comparableSegments.length||0} comparable segments</small></div></div>
          <div className="ds-table-wrap"><table className="ds-table ds-compare-table"><thead><tr><th>Segment</th><th>MIS report annual amount</th><th>Dashboard uploaded-month FY amount</th><th>Difference</th><th>MIS source</th></tr></thead><tbody>{annualSegmentLabels.map(([name,label])=><tr key={name}><td>{label}</td><td>{amountOrDash(annualData?.annualSegmentTotals[name])}</td><td>{annualData?.monthlyTotal==null?'—':money(annualData.monthlySegmentTotals[name])}</td><td>{signedMoney(annualData?.varianceSegmentTotals[name])}</td><td>{annualData?.annualSources[name]||'No MIS annual source column'}</td></tr>)}<tr className="ds-compare-total"><td>Total</td><td>{amountOrDash(annualData?.annualTotal)}</td><td>{amountOrDash(annualData?.monthlyTotal)}</td><td>{signedMoney(annualData?.varianceTotal)}</td><td>Difference includes comparable segments only</td></tr></tbody></table></div>
          <p className="ds-annual-note">MIS totals come from the workbook’s annual columns. If an annual formula has no saved Excel result, the dashboard recalculates supported row SUM formulas from their month cells. Dashboard totals use the selected FY’s uploaded months{annualMonthRange?` (${annualMonthRange})`:''}. Difference is shown only when both MIS and uploaded-month values are available for that segment.</p>
        </section>}
        {!!selectedInfo?.warnings?.skippedRows&&<div className="notice">{selectedInfo.warnings.skippedRows} incomplete source rows were skipped.</div>}
        {!!selectedInfo?.warnings?.missingDealerCodes&&<div className="notice">{selectedInfo.warnings.missingDealerCodes} source rows have no dealer code. Their sales are included in totals and their customer code is left blank.</div>}
        <div className="ds-table-wrap"><table className="ds-table"><thead><tr><th>Customer code</th><th>Customer name</th><th>Month</th><th>Year</th><th>Distributor code</th><th>Distributor name</th><th>PTMT</th><th>CP bath fittings</th><th>Flowshield</th><th>Sanitaryware</th><th>Water tank</th></tr></thead><tbody>{result.rows.length?result.rows.map((row,i)=><tr key={`${row.dealerCode}-${row.month}-${row.year}-${i}`}><td>{row.dealerCode}</td><td>{row.dealerName}</td><td>{row.month}</td><td>{row.year}</td><td>{row.distributorCode}</td><td>{row.distributorName}</td><td>{money(row.PTMT)}</td><td>{money(row['CP BATH FITTING'])}</td><td>{money(row['CPVC PIPE'])}</td><td>{money(row['SANITARY WARE'])}</td><td>{money(row['WATER TANK'])}</td></tr>):<tr><td colSpan="11" className="ds-empty-row">No dealer rows match these filters.</td></tr>}</tbody></table></div>
        <div className="ds-pagination"><span>Showing {result.total?((page-1)*50+1).toLocaleString('en-IN'):0}–{Math.min(page*50,result.total).toLocaleString('en-IN')} of {result.total.toLocaleString('en-IN')} rows</span><button className="secondary" disabled={page<=1} onClick={()=>setPage(p=>p-1)}>← Previous</button><span>Page {page}</span><button className="secondary" disabled={page*50>=result.total} onClick={()=>setPage(p=>p+1)}>Next →</button></div>
      </>}
      <p className="ds-privacy">Private browser processing · Your selected workbook remains in this browser session and clears on refresh. This site does not save it to a server.</p>
    </>}
  </section>;
}
