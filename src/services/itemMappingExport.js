import {mappingIdentity} from './itemMapping.js';

export async function exportItemMapping(party,index,version){
  const XLSX=(await import('xlsx-js-style')).default;
  const lookup=sku=>index.items[index.bySku.get(sku)];
  const rows=party.rows.map(r=>{
    const m=lookup(r.mappedSku);
    return {
      'Party Name':party.name,'Original Customer SKU':r.sku,'Original Customer Product Name':r.name,
      'Original Brand':r.brand,'Original Colour':r.color,'Original Segment':'','Original Group':r.group,
      'Mapped Item Master SKU':m?.sku||'','Official Product Name':m?.name||'',
      'Official Brand':m?.brand||'','Official Colour':m?.color||'','Official Segment':m?.segment||'',
      'Official Group':m?.group||'','Confidence Score':r.score,'Mapping Method':r.method,
      'Mapping Status':r.status,'Mismatch Reason':r.reason,'Verification Remarks':r.remarks||'',
      'Item Master Version':version,'Source File':party.fileName,'Source Sheet':party.sheetName,'Source Row':r.sourceRow,
      ...Object.fromEntries(Object.entries(r.original).map(([k,v])=>['Source: '+k,v])),
    };
  });
  const candidates=party.rows.filter(r=>!r.mappedSku||r.status==='CODE MATCH - REVIEW REQUIRED').flatMap(r=>r.candidates.map((c,i)=>({
    'Party Name':party.name,'Source Row':r.sourceRow,'Customer Product':r.name,'Rank':i+1,
    'Candidate SKU':c.sku,'Candidate Product':c.name,'Candidate Group':c.group,
    'Confidence Score':c.score,'Differences':c.differences.join('; '),'Status':r.status,
  })));
  const dictionary=party.rows.filter(r=>r.mappedSku&&r.status!=='CODE MATCH - REVIEW REQUIRED').map(r=>{
    const m=lookup(r.mappedSku);
    return {'Party Name':party.name,'Original Customer SKU':r.sku,'Original Customer Product Name':r.name,
      'Mapped Item Master SKU':m.sku,'Official Product Name':m.name,'Mapping Method':r.method,
      'Verification Status':r.status,'Item Master Version':version,'Mapping Identity':mappingIdentity(party.name,r)};
  });
  const counts=Object.fromEntries([...new Set(party.rows.map(r=>r.status))].map(s=>[s,party.rows.filter(r=>r.status===s).length]));
  const summary=[['Party',party.name],['Source file',party.fileName],['Master version',version],['Total records',party.rows.length],
    ['Mapped records',party.rows.filter(r=>r.mappedSku&&r.status!=='CODE MATCH - REVIEW REQUIRED').length],['Mapped percentage',party.rows.length?party.rows.filter(r=>r.mappedSku&&r.status!=='CODE MATCH - REVIEW REQUIRED').length/party.rows.length:0],
    ...Object.entries(counts),['Review','Code matches marked for review have a conflicting description and are excluded from the mapping dictionary. Blank mapped SKUs also require review.']];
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
  add('Summary',summary);add('Mapped Report',rows);
  add('Review Candidates',candidates.length?candidates:[{'Status':'No pending candidates'}]);
  add('Mapping Dictionary',dictionary.length?dictionary:[{'Status':'No mapped records'}]);
  return XLSX.write(wb,{type:'array',bookType:'xlsx',cellStyles:true,cellDates:true});
}
export function downloadItemWorkbook(buffer,name){
  const url=URL.createObjectURL(new Blob([buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  const a=document.createElement('a');a.href=url;a.download='Item_Mapping_'+name.replace(/[^a-z0-9]+/gi,'_').replace(/_$/,'')+'.xlsx';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
