import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { exportDistributorCsv, importDistributorWorkbook, queryDistributorAnnualTotals, queryDistributorRows } from '../src/services/distributorSalesBrowser.js';

function workbookFile(){
  const book=XLSX.utils.book_new();
  const columns=['USER NAME','CHANNEL PARTNER NAME','CHANNEL PARTNER FIRM NAME (CRM)','DEALER ID','DEALER NAME','JAN 2026','FEB 2026'];
  XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([columns,['0007','North Distributor','CRM North','0012','Dealer One',100,120]]),'PTMT');
  XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([columns,['0007','North Distributor','CRM North','0012','Dealer One',20,30]]),'CP BATH FITTINGS');
  const bytes=XLSX.write(book,{type:'array',bookType:'xlsx'});
  return {name:'MIS.xlsx',size:bytes.byteLength,arrayBuffer:async()=>bytes};
}

test('browser importer aggregates segments and exports only the selected distributor rows',async()=>{
  const summary=await importDistributorWorkbook(workbookFile());
  assert.equal(summary.distributorCount,1);
  assert.equal(summary.recordCount,2);
  assert.deepEqual(summary.months.map(item=>item.label),['January 2026','February 2026']);
  const january=queryDistributorRows({distributor:'0007',month:'January 2026'});
  assert.equal(january.total,1);
  assert.equal(january.rows[0].dealerCode,'0012');
  assert.equal(january.rows[0].PTMT,100);
  assert.equal(january.rows[0]['CP BATH FITTING'],20);
  const csv=exportDistributorCsv({distributor:'0007',month:'January 2026'});
  assert.match(csv,/"0012","Dealer One","January",2026,"0007","North Distributor",100,20/);
  assert.equal(csv.split('\r\n').length,2);
});

test('browser importer accepts the normalized month-wise workbook layout',async()=>{
  const book=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([
    ['CUSTOMER CODE','CUSTOMER NAME','MONTH','YEAR','DISTRIBUTOR CODE','DISTRIBUTOR NAME',
      'P.T.M.T. ACTUAL DISTRIBUTOR SALE','CP BATH FITTINGS ACTUAL DISTRIBUTOR SALE','FLOWSHIELD ACTUAL DISTRIBUTOR SALE',
      'SANITARYWARE ACTUAL DISTRIBUTOR SALE','FLOWSHIELD WATERTANK ACTUAL DISTRIBUTOR SALE'],
    ['D-1','Dealer A','October',2026,'P-1','Pearl',55,0,0,0,0],
  ]),'Monthly Sales');
  const bytes=XLSX.write(book,{type:'array',bookType:'xlsx'});
  const summary=await importDistributorWorkbook({name:'practice.xlsx',size:bytes.byteLength,arrayBuffer:async()=>bytes});
  const result=queryDistributorRows({distributor:'P-1',month:'October 2026'});
  assert.equal(summary.sourceType,'Month-wise sales workbook');
  assert.equal(result.rows[0].PTMT,55);
  assert.equal(result.rows[0].dealerCode,'D-1');
});

test('browser importer keeps MIS annual columns separate from uploaded-month rows',async()=>{
  const book=XLSX.utils.book_new();
  const add=(sheet,annualFields,monthly)=>XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([
    ['USER NAME','CHANNEL PARTNER NAME','DEALER ID','DEALER NAME',...annualFields.map(field=>field.header),'APR-26'],
    ['P-1','Pearl Distributor','D-1','Dealer A',...annualFields.map(field=>field.value),monthly],
  ]),sheet);
  add('PTMT',[{header:'YEARLY-2025-2026',value:100},{header:'YEARLY-2026-2027',value:0}],10);
  add('CP BATH FITTING',[{header:'YEAR-2025-26',value:20},{header:'YEAR-2026-27',value:0}],2);
  add('SANITARY WARE',[{header:'YEARLY-2025-26',value:30},{header:'YEARLY-2026-27',value:0}],3);
  add('CPVC PIPE',[{header:'YEARLY-2025-2026',value:40},{header:'YEARLY-2026-2027',value:0}],4);
  add('WATER TANK',[{header:'YEARLY-2026-2027',value:0}],5);
  const bytes=XLSX.write(book,{type:'array',bookType:'xlsx'});
  const summary=await importDistributorWorkbook({name:'all-segment.xlsx',size:bytes.byteLength,arrayBuffer:async()=>bytes});
  const distributor=summary.distributors.find(item=>item.code==='P-1');
  const current=queryDistributorRows({distributor:'P-1',month:'April 2026'});
  const prior=distributor.annualTotals['2025-26'];
  assert.deepEqual(prior.availableSegments,['PTMT','CP BATH FITTING','SANITARY WARE','CPVC PIPE']);
  assert.equal(Object.values(prior.segmentTotals).reduce((sum,value)=>sum+value,0),190);
  assert.equal(current.totals.PTMT,10);
  assert.equal(current.totals['WATER TANK'],5);
  assert.equal(Object.values(current.totals).reduce((sum,value)=>sum+value,0),24);
  const currentFY=queryDistributorAnnualTotals({distributor:'P-1',fiscalYear:'2026-27'});
  assert.equal(currentFY.total,24);
  assert.equal(currentFY.annualTotal,0);
  assert.equal(currentFY.monthlyTotal,24);
  assert.equal(currentFY.varianceTotal,24);
  assert.equal(currentFY.usesMonthlyFallback,true);
  assert.deepEqual(currentFY.uploadedMonths,['April 2026']);
  assert.equal(currentFY.sources['WATER TANK'],'Uploaded-month FY-to-date');
});

test('browser importer recalculates supported annual SUM formulas for segment comparison',async()=>{
  const book=XLSX.utils.book_new();
  const sheet=XLSX.utils.aoa_to_sheet([
    ['USER NAME','CHANNEL PARTNER NAME','DEALER ID','DEALER NAME','YEARLY-2026-2027','APR-2026','OCT-2026'],
    ['P-1','Pearl Distributor','D-1','Dealer A',null,10,25],
  ]);
  sheet.E2={t:'n',v:0,f:'SUM(F2:G2)'};
  XLSX.utils.book_append_sheet(book,sheet,'PTMT');
  const bytes=XLSX.write(book,{type:'array',bookType:'xlsx'});
  await importDistributorWorkbook({name:'annual-formula.xlsx',size:bytes.byteLength,arrayBuffer:async()=>bytes});
  const result=queryDistributorAnnualTotals({distributor:'P-1',fiscalYear:'2026-27'});
  assert.equal(result.annualSegmentTotals.PTMT,35);
  assert.equal(result.monthlySegmentTotals.PTMT,35);
  assert.equal(result.varianceSegmentTotals.PTMT,0);
  assert.equal(result.annualSources.PTMT,'Formula recalculated from month cells');
});

test('browser importer includes sales rows with a missing dealer code in totals',async()=>{
  const book=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([
    ['USER NAME','CHANNEL PARTNER NAME','DEALER ID','DEALER NAME','YEARLY-2026-2027','APR-2026','OCT-2026'],
    ['P-1','Pearl Distributor',null,'Dealer Without Code',0,10,25],
  ]),'PTMT');
  const bytes=XLSX.write(book,{type:'array',bookType:'xlsx'});
  const summary=await importDistributorWorkbook({name:'missing-dealer-code.xlsx',size:bytes.byteLength,arrayBuffer:async()=>bytes});
  const april=queryDistributorRows({distributor:'P-1',month:'April 2026'});
  assert.equal(april.totals.PTMT,10);
  assert.equal(april.dealerCount,1);
  assert.equal(april.rows[0].dealerCode,'');
  assert.equal(summary.warnings.missingDealerCodes,1);
  const currentFY=queryDistributorAnnualTotals({distributor:'P-1',fiscalYear:'2026-27'});
  assert.equal(currentFY.total,35);
  assert.deepEqual(currentFY.uploadedMonths,['April 2026','October 2026']);
});
