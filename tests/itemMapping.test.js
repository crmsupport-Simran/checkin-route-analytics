import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {parseItemMaster,parsePartyItems,buildItemIndex,matchItem,approveItem,approvalEntry,masterVersion} from '../src/services/itemMapping.js';
import {exportItemMapping} from '../src/services/itemMappingExport.js';

function buffer(rows,name='Sheet1'){
  const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),name);
  return XLSX.write(wb,{type:'array',bookType:'xlsx'});
}
const master=()=>parseItemMaster(buffer([
  ['Item Code','CRM','Item Description','Item Group'],
  ['ABC-123/WH','ABC-123','BIB COCK WHITE 15MM','CP BATH FITTING'],
  ['ABC-123/BLU','ABC-123','BIB COCK BLUE 15MM','CP BATH FITTING'],
  ['XYZ-456/CPF','XYZ-456','ANGLE COCK 15MM','CP BATH FITTING'],
]));
test('matches real full SKUs and rejects contradictory specifications',()=>{
  const idx=buildItemIndex(master());
  const exact=matchItem({name:'BIB COCK WHITE 15MM',sku:'ABC-123/WH',group:'',brand:'',color:''},idx,'A');
  assert.equal(exact.status,'VERIFIED EXACT MATCH');assert.equal(exact.mappedSku,'ABC-123/WH');
  const conflict=matchItem({name:'BIB COCK BLUE 20MM',sku:'ABC-123/WH',group:'',brand:'',color:''},idx,'A');
  assert.equal(conflict.status,'ATTRIBUTE CONFLICT');assert.equal(conflict.mappedSku,'');
  assert.throws(()=>approveItem(conflict,'ABC-123/WH',idx));
});
test('ambiguous base code requires review and saved approvals remain party scoped',()=>{
  const items=master(),idx=buildItemIndex(items);
  const row={name:'BIB COCK 15MM',sku:'ABC-123',group:'',brand:'',color:''};
  const matched=matchItem(row,idx,'A');
  assert.equal(matched.status,'MULTIPLE POSSIBLE MATCHES');
  const approved=approveItem(matched,'ABC-123/WH',idx);
  const entry=approvalEntry(approved,idx),saved={[entry.identity]:entry.value};
  assert.equal(matchItem(row,idx,'A',saved).status,'MANUALLY VERIFIED');
  assert.equal(matchItem(row,idx,'B',saved).mappedSku,'');
  assert.notEqual(masterVersion(items),masterVersion([...items,{sku:'OTHER',name:'OTHER'}]));
});

test('surfaces a unique CRM code with a conflicting description for review',async()=>{
  const idx=buildItemIndex([{sku:'OYS-2554/CPF',crm:'OYS-2554',name:'OYSTER 2 IN 1 BIB COCK',group:'CP BATH FITTING',brand:'',color:'',segment:''}]);
  const row={name:'2 IN 1 ANGLE COCK OYS-2554',sku:'',group:'',brand:'',color:'',sourceRow:8,original:{}};
  const result=matchItem(row,idx,'Singla');
  assert.equal(result.mappedSku,'OYS-2554/CPF');
  assert.equal(result.status,'CODE MATCH - REVIEW REQUIRED');
  assert.match(result.reason,/Product type differs/);
  const bytes=await exportItemMapping({name:'Singla',fileName:'party.xlsx',sheetName:'Sheet1',rows:[result]},idx,'v1');
  const wb=XLSX.read(bytes,{type:'array'});
  assert.equal(XLSX.utils.sheet_to_json(wb.Sheets['Mapped Report'])[0]['Mapped Item Master SKU'],'OYS-2554/CPF');
  assert.equal(XLSX.utils.sheet_to_json(wb.Sheets['Mapping Dictionary'])[0].Status,'No mapped records');
});

test('uses explicit variants first and labels assumed PL and IV as suggestions',async()=>{
  const make=(sku,name,crm)=>({sku,name,crm,group:'ALL PTMT',brand:'',color:'',segment:''});
  const idx=buildItemIndex([
    make('RS-108/EL/IV','ROYAL TWO WAY ANGLE COCK','RS-108'),
    make('RS-108/PL/IV','ROYAL TWO WAY ANGLE COCK','RS-108'),
    make('RS-108/PL/IV/GLD','ROYAL TWO WAY ANGLE COCK','RS-108'),
    make('ARP-1535/PL/WH/GRY','ARP ANGLE COCK','ARP-1535'),
    make('ARP-1535/EL/WH/GRY','ARP ANGLE COCK','ARP-1535'),
    make('PRP-3507/CPF/BLK','PRP 2 WAY ANGLE COCK BLK','PRP-3507'),
    make('PRP-3507/CPF/GLD','PRP 2 WAY ANGLE COCK GLD','PRP-3507'),
  ]);
  const row=name=>({name,sku:'',group:'',brand:'',color:'',sourceRow:1,original:{}});
  const prefs={finish:'PL',color:'IV'};
  const rs=matchItem(row('2 IN 1 ANGLE COCK RS-108'),idx,'A',{},prefs);
  assert.equal(rs.mappedSku,'RS-108/PL/IV');assert.equal(rs.status,'SUGGESTED SKU - REVIEW REQUIRED');
  const arp=matchItem(row('ANGLE COCK ARP-1535 WH/GREY'),idx,'A',{},prefs);
  assert.equal(arp.mappedSku,'ARP-1535/PL/WH/GRY');assert.equal(arp.status,'SUGGESTED SKU - REVIEW REQUIRED');
  const prp=matchItem(row('2 WAY ANGLE COCK PRP-3507 (BLK)'),idx,'A',{},prefs);
  assert.equal(prp.mappedSku,'PRP-3507/CPF/BLK');assert.equal(prp.status,'HIGH CONFIDENCE MATCH');
  const ambiguous=matchItem(row('ANGLE COCK ARP-1535 WH/GREY'),idx,'A');
  assert.equal(ambiguous.status,'MULTIPLE POSSIBLE MATCHES');assert.equal(ambiguous.suggestedSkus.length,2);
  const bytes=await exportItemMapping({name:'A',fileName:'a.xlsx',sheetName:'Sheet1',rows:[rs]},idx,'v1');
  const wb=XLSX.read(bytes,{type:'array'});
  assert.equal(XLSX.utils.sheet_to_json(wb.Sheets['Mapping Dictionary'])[0].Status,'No mapped records');
});
test('preserves original party columns and exports valid mapping workbook',async()=>{
  const idx=buildItemIndex(master());
  const parsed=parsePartyItems(buffer([['Item Name','Alias','Quantity','Value'],['ANGLE COCK 15MM','XYZ-456/CPF',5,125.5]]));
  const rows=parsed.rows.map(r=>matchItem(r,idx,'Party'));
  assert.equal(rows[0].original.Quantity,5);
  const bytes=await exportItemMapping({name:'Party',fileName:'party.xlsx',sheetName:parsed.sheetName,rows},idx,'v1');
  const out=XLSX.read(bytes,{type:'array'});
  const report=XLSX.utils.sheet_to_json(out.Sheets['Mapped Report']);
  assert.equal(report[0]['Mapped Item Master SKU'],'XYZ-456/CPF');
  assert.equal(report[0]['Source: Value'],125.5);
  assert.ok(out.Sheets['Review Candidates']);
});
