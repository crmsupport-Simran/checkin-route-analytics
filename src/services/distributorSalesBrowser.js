import * as XLSX from 'xlsx';

const EXPORT_HEADERS = [
  'CUSTOMER CODE','CUSTOMER NAME','MONTH','YEAR','DISTRIBUTOR CODE','DISTRIBUTOR NAME',
  'P.T.M.T. ACTUAL DISTRIBUTOR SALE','CP BATH FITTINGS ACTUAL DISTRIBUTOR SALE',
  'FLOWSHIELD ACTUAL DISTRIBUTOR SALE','SANITARYWARE ACTUAL DISTRIBUTOR SALE','FLOWSHIELD WATERTANK ACTUAL DISTRIBUTOR SALE',
];
const SEGMENTS = [
  { name:'PTMT', aliases:['PTMT'], header:EXPORT_HEADERS[6] },
  { name:'CP BATH FITTING', aliases:['CPBATHFITTING','CPBATHFITTINGS'], header:EXPORT_HEADERS[7] },
  { name:'CPVC PIPE', aliases:['CPVCPIPE','FLOWSHIELD'], header:EXPORT_HEADERS[8] },
  { name:'SANITARY WARE', aliases:['SANITARYWARE'], header:EXPORT_HEADERS[9] },
  { name:'WATER TANK', aliases:['WATERTANK','FLOWSHIELDWATERTANK'], header:EXPORT_HEADERS[10] },
];
const MONTHS = [['JAN','JANUARY'],['FEB','FEBRUARY'],['MAR','MARCH'],['APR','APRIL'],['MAY'],['JUN','JUNE'],['JUL','JULY'],['AUG','AUGUST'],['SEP','SEPT','SEPTEMBER'],['OCT','OCTOBER'],['NOV','NOVEMBER'],['DEC','DECEMBER']];
const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const MONTH_INDEX = new Map(MONTHS.flatMap((names,index)=>names.map(name=>[name,index])));
const normalize = value => String(value ?? '').normalize('NFKC').trim();
const headerKey = value => normalize(value).toUpperCase().replace(/[^A-Z0-9]/g,'');
const key = value => normalize(value).toLocaleUpperCase('en-US');
let dataset = null;

const rowValue = (row,index) => index ? (row.cells[index-1]?.v ?? '') : '';
const cellText = (row,index) => {
  if (!index) return '';
  const cell = row.cells[index-1];
  if (!cell) return '';
  const value = cell.v;
  return normalize(typeof value === 'number' ? (cell.w || value) : value instanceof Date ? value.toISOString() : value);
};
const cellNumber = (row,index) => {
  const value = rowValue(row,index);
  if (value == null || normalize(value)==='' || normalize(value)==='-' || normalize(value)==='—') return 0;
  if (typeof value==='number') return Number.isFinite(value)?value:null;
  const text=normalize(value).replace(/[₹$€£,\s]/g,'');
  const accounting=/^\(.*\)$/.test(text); const number=Number(accounting?text.slice(1,-1):text);
  return Number.isFinite(number)?(accounting?-number:number):null;
};
function annualCellNumber(row,index,monthColumns) {
  const cell=row.cells[index-1],formula=String(cell?.f||'').replace(/^=/,'').trim();
  const match=formula.match(/^\+?SUM\(([A-Z]+)(\d+):([A-Z]+)(\d+)\)$/i);
  if(match&&Number(match[2])===row.number&&Number(match[4])===row.number){
    const start=XLSX.utils.decode_col(match[1])+1,end=XLSX.utils.decode_col(match[3])+1;
    if(start<=end&&monthColumns.some(column=>column.index>=start&&column.index<=end)){
      let total=0;
      for(let column=start;column<=end;column++)total+=cellNumber(row,column)||0;
      return{amount:total,source:'Formula recalculated from month cells'};
    }
  }
  if(formula&&(cell?.v==null||cell.v===''))return{amount:null,source:'Formula result unavailable'};
  return{amount:cellNumber(row,index),source:'Annual source column'};
}
function monthFromHeader(value) {
  const match=headerKey(value).match(/^(JANUARY|JAN|FEBRUARY|FEB|MARCH|MAR|APRIL|APR|MAY|JUNE|JUN|JULY|JUL|AUGUST|AUG|SEPTEMBER|SEPT|SEP|OCTOBER|OCT|NOVEMBER|NOV|DECEMBER|DEC)(20\d{2}|\d{2})$/);
  if(!match)return null; const index=MONTH_INDEX.get(match[1]); const yy=match[2];
  return {month:MONTH_NAMES[index],monthIndex:index,year:yy.length===2?2000+Number(yy):Number(yy)};
}
function financialYearFromHeader(value) {
  const match=headerKey(value).match(/^YEAR(?:LY)?(20\d{2})(20\d{2}|\d{2})$/);
  if(!match)return null;
  const start=Number(match[1]);
  const end=match[2].length===2?Number(`${String(start+1).slice(0,2)}${match[2]}`):Number(match[2]);
  if(end!==start+1)return null;
  return {key:`${start}-${String(end).slice(-2)}`,label:`FY ${start}–${String(end).slice(-2)}`};
}
function monthYear(month,yearValue) { const i=MONTH_INDEX.get(headerKey(month)); const year=Number(normalize(yearValue)); return i==null||!Number.isInteger(year)||year<2000||year>2100?null:{month:MONTH_NAMES[i],monthIndex:i,year}; }
function headerColumns(row) { const result=new Map(); row.cells.forEach((cell,i)=>{const name=headerKey(cellText(row,i+1));if(name)result.set(name,i+1);});return result; }
function pick(columns,...names) { for(const name of names){const index=columns.get(headerKey(name));if(index)return index;}return 0; }
function segmentForSheet(name) { const sheet=headerKey(name);return SEGMENTS.find(segment=>segment.aliases.includes(sheet))||null; }
function makeRecord({distributorCode,distributorName,dealerCode,dealerName,dealerIdentity,period}) { return {distributorCode,distributorName,dealerCode,dealerName,dealerIdentity,month:period.month,year:period.year,monthIndex:period.monthIndex,PTMT:0,'CP BATH FITTING':0,'CPVC PIPE':0,'SANITARY WARE':0,'WATER TANK':0}; }

function warnFor(map,code) { const k=key(code); if(!map.has(k))map.set(k,{skippedRows:0,invalidAmounts:0,duplicateRowsSummed:0,missingDealerCodes:0});return map.get(k); }
function addDistributor(distributors,code,name,dealerCode,dealerName,dealerIdentity=key(dealerCode)) {
  const k=key(code); if(!distributors.has(k))distributors.set(k,{code:normalize(code),name:normalize(name),dealers:new Set(),dealerCodes:new Map(),dealerNames:new Map(),dealerNameVariants:new Map(),annualTotals:new Map()});
  const d=distributors.get(k); if(!d.name&&name)d.name=normalize(name); const dealer=dealerIdentity; d.dealers.add(dealer); if(!d.dealerCodes.has(dealer))d.dealerCodes.set(dealer,normalize(dealerCode));
  if(dealerName){const n=normalize(dealerName);d.dealerNameVariants.set(dealer,new Set([...(d.dealerNameVariants.get(dealer)||[]),n]));d.dealerNames.set(dealer,n);} return d;
}
function addAnnualTotal(distributor,period,segmentName,amount,source) {
  if(!distributor.annualTotals.has(period.key))distributor.annualTotals.set(period.key,{label:period.label,segmentTotals:Object.fromEntries(SEGMENTS.map(segment=>[segment.name,0])),availableSegments:new Set(),sources:{}});
  const totals=distributor.annualTotals.get(period.key);totals.segmentTotals[segmentName]+=amount;totals.availableSegments.add(segmentName);if(source==='Formula recalculated from month cells')totals.sources[segmentName]=source;else totals.sources[segmentName]||=source;
}
function importRows(rows,fileName) {
  if(!rows.length)throw new Error('The workbook has no worksheets.');
  const records=new Map(), distributors=new Map(), periods=new Map(), warningByDistributor=new Map(), warnings={skippedRows:0,invalidAmounts:0,duplicateRowsSummed:0,missingPartnerNames:0,missingDealerCodes:0};
  let sourceType='', supported=0, totalRows=0; const crmLinks=new Map();
  for(const sheet of rows){
    const segment=segmentForSheet(sheet.name);let headers=null,mode='',monthColumns=[],annualColumns=[];
    for(const row of sheet.rows){
      if(!row.cells.some(v=>v!=null&&String(v).trim()!==''))continue;
      if(++totalRows>1_000_000)throw new Error('This workbook has more than one million non-empty rows. Split it into smaller uploads.');
      if(row.cells.length>256)throw new Error('This workbook contains a row with more than 256 columns.');
      if(!headers){const candidate=headerColumns(row);const normalized=['CUSTOMERCODE','CUSTOMERNAME','MONTH','YEAR','DISTRIBUTORCODE','DISTRIBUTORNAME'].every(name=>candidate.has(name));const mis=(candidate.has('DEALERID')||candidate.has('DEALARID'))&&segment&&(candidate.has('USERNAME')||candidate.has('CHANNELPARTNERNAME'));
        if(normalized||mis){headers=candidate;mode=normalized?'normalized':'mis';monthColumns=mode==='mis'?[...candidate.entries()].map(([name,index])=>({index,period:monthFromHeader(name)})).filter(x=>x.period):[];annualColumns=mode==='mis'?[...candidate.entries()].map(([name,index])=>({index,period:financialYearFromHeader(name)})).filter(x=>x.period):[];monthColumns.forEach(x=>periods.set(`${x.period.year}-${x.period.monthIndex}`,x.period));supported++;sourceType ||= normalized?'Month-wise sales workbook':'All Segment MIS workbook';} continue;}
      const distributorCode=cellText(row,pick(headers,...(mode==='normalized'?['DISTRIBUTOR CODE']:['USER NAME','USERNAME'])));
      const dealerCode=cellText(row,pick(headers,...(mode==='normalized'?['CUSTOMER CODE']:['DEALER ID','DEALAR ID'])));
      if(!distributorCode){warnings.skippedRows++;continue;}
      const distributorName=mode==='normalized'
        ? cellText(row,pick(headers,'DISTRIBUTOR NAME'))
        : (cellText(row,pick(headers,'CHANNEL PARTNER NAME')) || cellText(row,pick(headers,'CHANNEL PARTNER FIRM NAME (CRM)')));
      const dealerName=cellText(row,pick(headers,...(mode==='normalized'?['CUSTOMER NAME']:['DEALER NAME'])));
      const dealerIdentity=dealerCode?key(dealerCode):dealerName?`NAME:${key(dealerName)}`:`MISSING:${sheet.name}:${row.number}`;
      if(!dealerCode){warnings.missingDealerCodes++;warnFor(warningByDistributor,distributorCode).missingDealerCodes++;}
      const dist=addDistributor(distributors,distributorCode,distributorName,dealerCode,dealerName,dealerIdentity);
      if(mode==='mis'&&segment){for(const annual of annualColumns){const parsed=annualCellNumber(row,annual.index,monthColumns),amount=parsed.amount;if(amount==null){warnings.invalidAmounts++;warnFor(warningByDistributor,distributorCode).invalidAmounts++;continue;}addAnnualTotal(dist,annual.period,segment.name,amount,parsed.source);}}
      const add=(period,segmentName,value)=>{const code=normalize(dealerCode),recordKey=[key(distributorCode),dealerIdentity,period.year,period.monthIndex].join('\u0000');let record=records.get(recordKey);if(!record){record=makeRecord({distributorCode,distributorName:dist.name,dealerCode:dist.dealerCodes.get(dealerIdentity)??code,dealerName:dist.dealerNames.get(dealerIdentity)||dealerName,dealerIdentity,period});records.set(recordKey,record);}const amount=cellNumber(row,value);if(amount==null){warnings.invalidAmounts++;warnFor(warningByDistributor,distributorCode).invalidAmounts++;return;}if(record[segmentName]){warnings.duplicateRowsSummed++;warnFor(warningByDistributor,distributorCode).duplicateRowsSummed++;}record[segmentName]+=amount;};
      if(mode==='normalized'){
        const period=monthYear(rowValue(row,pick(headers,'MONTH')),rowValue(row,pick(headers,'YEAR')));if(!period){warnings.skippedRows++;warnFor(warningByDistributor,distributorCode).skippedRows++;continue;}
        periods.set(`${period.year}-${period.monthIndex}`,period);
        SEGMENTS.forEach(s=>{const idx=pick(headers,s.header,s.name);if(idx)add(period,s.name,idx);});
      }else{
        if(!segment)continue;
        const segmentName=segment.name;
        for(const col of monthColumns)add(col.period,segmentName,col.index);
      }
      if(records.size>1_000_000)throw new Error('This upload expands to more than one million dealer-month rows.');
    }
  }
  if(!supported||!records.size)throw new Error('No supported sales rows were found. Upload the All Segment MIS workbook or the month-wise practice workbook.');
  const allPeriods=[...periods.values()].sort((a,b)=>a.year-b.year||a.monthIndex-b.monthIndex);
  for(const d of distributors.values())for(const dealer of d.dealers)for(const period of allPeriods){const k=[key(d.code),dealer,period.year,period.monthIndex].join('\u0000');if(!records.has(k))records.set(k,makeRecord({distributorCode:d.code,distributorName:d.name,dealerCode:d.dealerCodes.get(dealer)??dealer,dealerName:d.dealerNames.get(dealer)||'',dealerIdentity:dealer,period}));}
  const sorted=[...records.values()].sort((a,b)=>a.distributorCode.localeCompare(b.distributorCode)||a.dealerName.localeCompare(b.dealerName)||a.dealerCode.localeCompare(b.dealerCode)||a.year-b.year||a.monthIndex-b.monthIndex);
  dataset={id:crypto.randomUUID(),fileName,sourceType,importedAt:new Date().toISOString(),distributors:[...distributors.values()].map(d=>({code:d.code,name:d.name,dealerCount:d.dealers.size,annualTotals:Object.fromEntries([...d.annualTotals].map(([year,value])=>[year,{label:value.label,segmentTotals:value.segmentTotals,availableSegments:[...value.availableSegments],sources:value.sources}])),warnings:{...warnFor(warningByDistributor,d.code),dealerNameConflicts:[...d.dealerNameVariants.values()].filter(v=>v.size>1).length}})).sort((a,b)=>a.name.localeCompare(b.name)||a.code.localeCompare(b.code)),dealerCount:new Set(sorted.map(r=>`${key(r.distributorCode)}\u0000${r.dealerIdentity}`)).size,records:sorted,months:allPeriods.map(p=>({month:p.month,year:p.year,label:`${p.month} ${p.year}`})),warnings};
  return summary();
}
function summary(){return dataset?{id:dataset.id,fileName:dataset.fileName,sourceType:dataset.sourceType,importedAt:dataset.importedAt,distributorCount:dataset.distributors.length,distributors:dataset.distributors,dealerCount:dataset.dealerCount,recordCount:dataset.records.length,months:dataset.months,warnings:dataset.warnings}:null;}
export async function importDistributorWorkbook(file){
  if(!/\.xlsx?$/i.test(file.name))throw new Error('Choose an Excel .xlsx or .xls workbook.');if(file.size>30*1024*1024)throw new Error('This workbook is larger than the 30 MB upload limit.');
  const buffer=await file.arrayBuffer();const workbook=XLSX.read(buffer,{type:'array',cellDates:true,raw:true});
  const rows=workbook.SheetNames.map(name=>{const sheet=workbook.Sheets[name];const matrix=XLSX.utils.sheet_to_json(sheet,{header:1,raw:true,defval:null,blankrows:true});return{name,rows:matrix.map((values,index)=>({number:index+1,cells:values.map((v,col)=>{const cell=sheet[XLSX.utils.encode_cell({r:index,c:col})];return cell?{...cell,w:cell.w||XLSX.utils.format_cell(cell)}:{v};})}))};});
  return importRows(rows,file.name);
}
export function getDistributorSummary(){return summary();}
export function queryDistributorRows({distributor,month='',search='',page=1,pageSize=50}={}){
  if(!dataset)throw new Error('Upload an All Segment workbook to get started.');const dk=key(distributor),q=key(search);const all=dataset.records.filter(r=>key(r.distributorCode)===dk&&(!month||`${r.month} ${r.year}`===month)&&(!q||key(`${r.dealerCode} ${r.dealerName}`).includes(q)));
  const safePage=Math.max(1,Number(page)||1),size=Math.min(200,Math.max(1,Number(pageSize)||50));return{total:all.length,page:safePage,pageSize:size,dealerCount:new Set(all.map(r=>r.dealerIdentity)).size,totals:Object.fromEntries(SEGMENTS.map(s=>[s.name,all.reduce((n,r)=>n+r[s.name],0)])),rows:all.slice((safePage-1)*size,safePage*size).map(({monthIndex,dealerIdentity,...r})=>r)};
}
export function queryDistributorAnnualTotals({distributor,fiscalYear}={}){
  if(!dataset)throw new Error('Upload an All Segment workbook to get started.');
  const distributorKey=key(distributor),match=String(fiscalYear||'').match(/^(20\d{2})-(\d{2})$/);
  if(!match)throw new Error('Choose a valid financial year.');
  const startYear=Number(match[1]),endYear=startYear+1;
  const selected=dataset.distributors.find(item=>key(item.code)===distributorKey);
  if(!selected)throw new Error('Choose a distributor from this upload.');
  const annual=selected.annualTotals?.[fiscalYear],monthlyTotals=Object.fromEntries(SEGMENTS.map(segment=>[segment.name,0]));
  const monthLabels=dataset.months.filter(period=>(period.year===startYear&&MONTH_INDEX.get(period.month.toUpperCase())>=3)||(period.year===endYear&&MONTH_INDEX.get(period.month.toUpperCase())<3)).map(period=>period.label);
  for(const record of dataset.records){
    if(key(record.distributorCode)!==distributorKey)continue;
    const inYear=(record.year===startYear&&record.monthIndex>=3)||(record.year===endYear&&record.monthIndex<3);
    if(!inYear)continue;
    SEGMENTS.forEach(segment=>{monthlyTotals[segment.name]+=record[segment.name]||0;});
  }
  const segmentTotals={},sources={},annualSegmentTotals={},annualSources={},varianceSegmentTotals={};
  for(const segment of SEGMENTS){
    const available=Boolean(annual?.availableSegments.includes(segment.name));
    const annualValue=available?annual.segmentTotals[segment.name]:null;
    const monthValue=monthlyTotals[segment.name];
    annualSegmentTotals[segment.name]=annualValue;
    annualSources[segment.name]=annual?.sources?.[segment.name]||(available?'Annual source column':'No MIS annual source');
    if(annualValue!==null&&annualValue!==0){segmentTotals[segment.name]=annualValue;sources[segment.name]='Annual source column';}
    else if(monthValue!==0){segmentTotals[segment.name]=monthValue;sources[segment.name]='Uploaded-month FY-to-date';}
    else if(available){segmentTotals[segment.name]=annualValue;sources[segment.name]='Annual source column (0)';}
    else{segmentTotals[segment.name]=null;sources[segment.name]='No source value for this FY';}
    varianceSegmentTotals[segment.name]=available&&monthLabels.length?monthValue-annualValue:null;
  }
  const availableSegments=SEGMENTS.map(segment=>segment.name).filter(name=>segmentTotals[name]!==null);
  const annualAvailableSegments=SEGMENTS.map(segment=>segment.name).filter(name=>annualSegmentTotals[name]!==null);
  const comparableSegments=SEGMENTS.map(segment=>segment.name).filter(name=>varianceSegmentTotals[name]!==null);
  const uniqueSources=[...new Set(availableSegments.map(name=>sources[name]))];
  const annualTotal=annualAvailableSegments.length?annualAvailableSegments.reduce((sum,name)=>sum+annualSegmentTotals[name],0):null;
  const monthlyTotal=monthLabels.length?Object.values(monthlyTotals).reduce((sum,value)=>sum+value,0):null;
  const varianceTotal=comparableSegments.length?comparableSegments.reduce((sum,name)=>sum+varianceSegmentTotals[name],0):null;
  return{fiscalYear,label:annual?.label||`FY ${startYear}–${String(endYear).slice(-2)}`,segmentTotals,sources,availableSegments,total:monthlyTotal??annualTotal??0,uploadedMonths:monthLabels,usesMonthlyFallback:uniqueSources.some(value=>value==='Uploaded-month FY-to-date'),hasMixedSources:uniqueSources.length>1,annualSegmentTotals,annualSources,annualAvailableSegments,annualTotal,monthlySegmentTotals:monthlyTotals,monthlyTotal,varianceSegmentTotals,varianceTotal,comparableSegments};
}
const csvCell=value=>{if(typeof value==='number'&&Number.isFinite(value))return String(value);let text=String(value??'');if(/^[\s\u0000-\u001f]*[=+@\-]/.test(text))text=`'${text}`;return `"${text.replace(/"/g,'""')}"`;};
export function exportDistributorCsv({distributor,month=''}={}){
  if(!dataset)throw new Error('Upload an All Segment workbook to get started.');const rows=dataset.records.filter(r=>key(r.distributorCode)===key(distributor)&&(!month||`${r.month} ${r.year}`===month));
  return [EXPORT_HEADERS.map(csvCell).join(','),...rows.map(r=>[r.dealerCode,r.dealerName,r.month,r.year,r.distributorCode,r.distributorName,...SEGMENTS.map(s=>r[s.name])].map(csvCell).join(','))].join('\r\n');
}
