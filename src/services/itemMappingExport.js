import {mappingIdentity,isUnverifiedMapping} from './itemMapping.js';

export async function exportItemMapping(party,index,version){
  const XLSX=(await import('xlsx-js-style')).default;
  const lookup=sku=>index.items[index.bySku.get(sku)];
  const rows=party.rows.map(r=>{
    const m=lookup(r.mappedSku), suggestion=lookup(r.primarySuggestedSku), proposed=m||suggestion;
    return {
      'Party Name':party.name,'Original Customer SKU':r.sku,'Original Customer Product Name':r.name,
      'Original Brand':r.brand,'Original Colour':r.color,'Original Segment':'','Original Group':r.group,
      'Mapped Item Master SKU':m?.sku||'','Primary suggested SKU':isUnverifiedMapping(r)?suggestion?.sku||'':'','Official Product Name':proposed?.name||'',
      'Official Brand':proposed?.brand||r.masterBrand||'','Official Colour':proposed?.color||'','Official Segment':proposed?.segment||'',
      'Official Group':proposed?.group||'','Confidence Score':r.score,'Mapping Method':r.method,
      'Mapping Status':r.displayStatus||r.status,'Mismatch Reason':r.reason,'Verification Remarks':r.remarks||'',
      'Evidence':JSON.stringify(r.candidates?.[0]?.evidence||{}),'Approved by':r.approvedBy||'','Approved at':r.approvedAt||'',
      'Suggested Item Master SKUs':isUnverifiedMapping(r)?(r.suggestedSkus||[]).join(' | '):'',
      'Item Master Version':version,'Source File':party.fileName,'Source Sheet':party.sheetName,'Source Row':r.sourceRow,
      ...Object.fromEntries(Object.entries(r.original).map(([k,v])=>['Source: '+k,v])),
    };
  });
  const candidates=party.rows.filter(isUnverifiedMapping).flatMap(r=>r.candidates.map((c,i)=>({
    'Party Name':party.name,'Source Row':r.sourceRow,'Customer Product':r.name,'Rank':i+1,
    'Candidate SKU':c.sku,'Candidate Product':c.name,'Candidate Group':c.group,
    'Confidence Score':c.score,'Evidence Score':c.evidenceScore,'Evidence':JSON.stringify(c.evidence||{}),'Differences':c.differences.join('; '),'Status':r.displayStatus||r.status,
  })));
  const dictionary=party.rows.filter(r=>r.status==='MANUALLY VERIFIED'&&lookup(r.mappedSku)).map(r=>{
    const m=lookup(r.mappedSku);
    return {'Party Name':party.name,'Original Customer SKU':r.sku,'Original Customer Product Name':r.name,
      'Mapped Item Master SKU':m.sku,'Official Product Name':m.name,'Mapping Method':r.method,
      'Verification Status':r.status,'Item Master Version':version,'Mapping Identity':mappingIdentity(party.name,r)};
  });
  const counts=Object.fromEntries([...new Set(party.rows.map(r=>r.status))].map(s=>[s,party.rows.filter(r=>r.status===s).length]));
  const summary=[['Party',party.name],['Source file',party.fileName],['Master version',version],['Total records',party.rows.length],
    ['Codes provided (including review)',party.rows.filter(r=>lookup(r.mappedSku||r.primarySuggestedSku)).length],['Mapped records',party.rows.filter(r=>!isUnverifiedMapping(r)).length],['Mapped percentage',party.rows.length?party.rows.filter(r=>!isUnverifiedMapping(r)).length/party.rows.length:0],
    ...Object.entries(counts),['Review','Suggested or conflicting SKUs require review and are excluded from the mapping dictionary. Blank mapped SKUs also require review.']];
  const wb=XLSX.utils.book_new();
  function add(name,records,headers){
    const ws=Array.isArray(records[0])?XLSX.utils.aoa_to_sheet(records,{cellDates:true}):
      XLSX.utils.json_to_sheet(records,{header:headers||Object.keys(records[0]||{}),cellDates:true});
    const range=ws['!ref']?XLSX.utils.decode_range(ws['!ref']):null;
    if(range){
      ws['!cols']=Array.from({length:range.e.c+1},(_,c)=>({wch:Math.min(48,Math.max(16,String(ws[XLSX.utils.encode_cell({r:0,c})]?.v||'').length+3))}));
      for(let c=0;c<=range.e.c;c++){
        const cell=ws[XLSX.utils.encode_cell({r:0,c})];
        if(cell)cell.s={font:{bold:true,color:{rgb:'FFFFFF'}},fill:{fgColor:{rgb:'233B50'}},alignment:{wrapText:true}};
      }
      if(name!=='Summary')ws['!autofilter']={ref:ws['!ref']};
    }
    XLSX.utils.book_append_sheet(wb,ws,name);
  }
  add('Mapping Summary',summary);add('Mapped Report',rows);
  add('Review Candidates',candidates.length?candidates:[{'Status':'No pending candidates'}]);
  add('Mapping Dictionary',dictionary.length?dictionary:[{'Status':'No mapped records'}]);
  return XLSX.write(wb,{type:'array',bookType:'xlsx',cellStyles:true,cellDates:true});
}
export async function exportApprovedCrm(party,index,version){
  const XLSX=(await import('xlsx-js-style')).default;
  const approved=party.rows.filter(r=>r.status==='MANUALLY VERIFIED'&&index.bySku.has(r.mappedSku));
  const rows=approved.map(r=>{
    const m=index.items[index.bySku.get(r.mappedSku)];
    return {'Distributor ID':party.name,'Original Product Name':r.name,'Original Alias':r.alias||'',
      'DMS Master Code':m.sku,'CRM Model Code':m.crm,'Item Description':m.name,'Busy Item Name':m.busyName,
      'Brand':m.brand,'Product Group':m.group,'Segment':m.segment,'Colour':m.color,'Base Unit':m.baseUnit,
      'Alternate Unit':m.alternateUnit,'Product Division':m.division,'Conversion Factor':m.conversion,
      'Approval Reason':r.remarks||r.reason||r.method,'Approved By':r.approvedBy||'',
      'Approval Date':r.approvedAt||'','Item Master Version':version};
  });
  const wb=XLSX.utils.book_new();
  const sheet=XLSX.utils.json_to_sheet(rows,{header:['Distributor ID','Original Product Name','Original Alias','DMS Master Code','CRM Model Code','Item Description','Busy Item Name','Brand','Product Group','Segment','Colour','Base Unit','Alternate Unit','Product Division','Conversion Factor','Approval Reason','Approved By','Approval Date','Item Master Version']});
  for(const c of Object.keys(sheet))if(!c.startsWith('!')&&sheet[c].t==='s')sheet[c].z='@';
  sheet['!autofilter']={ref:sheet['!ref']};
  XLSX.utils.book_append_sheet(wb,sheet,'CRM Import');
  const summary=XLSX.utils.aoa_to_sheet([['Mapping Summary','Count'],['Distributor',party.name],['Master version',version],
    ['Total items',party.rows.length],['Approved',approved.length],['Excluded',party.rows.length-approved.length]]);
  for(const c of ['B4','B5','B6'])if(summary[c])summary[c].s={fill:{fgColor:{rgb:c==='B5'?'DDF3E6':'FFF0D2'}}};
  XLSX.utils.book_append_sheet(wb,summary,'Mapping Summary');
  return XLSX.write(wb,{type:'array',bookType:'xlsx',cellStyles:true});
}
export function downloadItemWorkbook(buffer,name){
  const url=URL.createObjectURL(new Blob([buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  const a=document.createElement('a');a.href=url;a.download='Item_Mapping_'+name.replace(/[^a-z0-9]+/gi,'_').replace(/_$/,'')+'.xlsx';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
