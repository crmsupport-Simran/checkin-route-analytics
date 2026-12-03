import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { exportDistributorCsv, importDistributorWorkbook, queryDistributorRows } from '../src/services/distributorSalesBrowser.js';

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
