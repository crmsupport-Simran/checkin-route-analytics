import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {unzipSync,strFromU8} from 'fflate';
import {parsePartyItems,buildItemIndex} from '../src/services/itemMapping.js';
import {exportOriginalDs} from '../src/services/originalDsExport.js';

const index=buildItemIndex([{sku:'ABC-123/CPF',name:'BIB COCK',crm:'ABC-123',group:'',brand:'',color:'',segment:''}]);
function makeBook(alias=true){
  const wb=XLSX.utils.book_new();
  const ws=XLSX.utils.aoa_to_sheet([['DS report'],alias?['Item Name','Alias','Qty']:['Item Name','DMS Code','Qty'],
    ['BIB COCK','OLD',42],['Unresolved','KEEP',10]]);
  ws.C3={t:'n',f:'20+22',v:42};
  ws['!cols']=[{wch:36},{wch:22},{wch:12}];
  XLSX.utils.book_append_sheet(wb,ws,'DS & stock');
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['Other','Sheet'],[1,2]]),'Other');
  return XLSX.write(wb,{type:'array',bookType:'xlsx'});
}
function party(buffer){
  const parsed=parsePartyItems(buffer);
  return {...parsed,rows:parsed.rows.map((r,i)=>({...r,mappedSku:i===0?'ABC-123/CPF':'',
    status:i===0?'HIGH CONFIDENCE MATCH':'UNMAPPED'}))};
}
test('patches only verified Alias cells in the original worksheet and preserves other parts',()=>{
  const source=makeBook(), before=unzipSync(new Uint8Array(source));
  const output=exportOriginalDs(source,party(source),index,'DS.xlsx');
  const after=unzipSync(output);
  assert.deepEqual(Object.keys(after).sort(),Object.keys(before).sort());
  for(const name of Object.keys(before))if(name!=='xl/worksheets/sheet1.xml')assert.deepEqual(after[name],before[name],name);
  const originalXml=strFromU8(before['xl/worksheets/sheet1.xml']),newXml=strFromU8(after['xl/worksheets/sheet1.xml']);
  const stripAlias=xml=>xml.replace(/<c\b[^>]*\br="B3"[^>]*(?:\/>|>[\s\S]*?<\/c>)/,'');
  assert.equal(stripAlias(newXml),stripAlias(originalXml));
  const read=XLSX.read(output,{type:'array',cellFormula:true});
  assert.equal(read.Sheets['DS & stock'].B3.v,'ABC-123/CPF');
  assert.equal(read.Sheets['DS & stock'].B4.v,'KEEP');
  assert.equal(read.Sheets['DS & stock'].C3.f,'20+22');
});
test('refuses missing Alias, unresolved suggestions and formula cells',()=>{
  const missing=makeBook(false);
  assert.throws(()=>exportOriginalDs(missing,party(missing),index,'DS.xlsx'),/no Alias column/);
  const source=makeBook(),p=party(source);
  p.rows[0].status='SUGGESTED SKU - REVIEW REQUIRED';
  assert.throws(()=>exportOriginalDs(source,p,index,'DS.xlsx'),/No verified aliases/);
  const wb=XLSX.read(source,{type:'array'});wb.Sheets['DS & stock'].B3={t:'s',f:'"OLD"',v:'OLD'};
  const formula=XLSX.write(wb,{type:'array',bookType:'xlsx'});
  assert.throws(()=>exportOriginalDs(formula,party(formula),index,'DS.xlsx'),/contains a formula/);
});

test('exports verified SKUs to an explicitly selected existing DMS Code column',()=>{
  const source=makeBook(false),parsed=party(source);
  assert.equal(parsed.hasAlias,false);
  assert.equal(parsed.hasDmsCode,true);
  const output=exportOriginalDs(source,parsed,index,'DS.xlsx','dms-code');
  const before=unzipSync(new Uint8Array(source)),after=unzipSync(output);
  for(const name of Object.keys(before))if(name!=='xl/worksheets/sheet1.xml')assert.deepEqual(after[name],before[name],name);
  const sheet=XLSX.read(output,{type:'array',cellFormula:true}).Sheets['DS & stock'];
  assert.equal(sheet.B3.v,'ABC-123/CPF');
  assert.equal(sheet.B4.v,'KEEP');
  assert.equal(sheet.C3.f,'20+22');
});
test('preserves CSV quoting, BOM, line endings and non-Alias fields',()=>{
  const original='\ufeffItem Name,Alias,Qty\r\n"BIB, COCK","OLD",42\r\nUnresolved,KEEP,10\r\n';
  const source=new TextEncoder().encode(original).buffer;
  const out=exportOriginalDs(source,party(source),index,'DS.csv');
  const decoded=new TextDecoder('utf-8',{ignoreBOM:true}).decode(out);
  assert.equal(decoded,original.replace('"OLD"','"ABC-123/CPF"'));
});
