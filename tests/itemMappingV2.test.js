import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {buildItemIndex,matchItem,parseItemMaster,parsePartyItems,approveItem,approvalEntry} from '../src/services/itemMapping.js';
import {DEFAULT_MAPPING_RULES} from '../src/services/itemMasterRules.js';
import {emptyMasterStore,changeMasterStore,approvedForMapping} from '../src/services/itemMasterStoreCore.js';
import {exportApprovedCrm} from '../src/services/itemMappingExport.js';
import {exportOriginalDs} from '../src/services/originalDsExport.js';

const file=rows=>{const b=XLSX.utils.book_new();XLSX.utils.book_append_sheet(b,XLSX.utils.aoa_to_sheet(rows),'Data');return XLSX.write(b,{type:'array',bookType:'xlsx'});};
const item=(sku,name,extra={})=>({sku,name,group:'',brand:'',color:'',segment:'',crm:'',...extra});
const row=(name,sku='')=>({name,sku,group:'',brand:'',color:'',alias:sku,sourceRow:2,original:{}});
const match=(r,items,rules=DEFAULT_MAPPING_RULES)=>matchItem(r,buildItemIndex(items,rules),'D');

test('detects headers after report titles and preserves text codes',()=>{
  const p=parsePartyItems(file([['Company'],['Address'],[],['Item Name','Alias','DMS Master Code','Part No'],['Angle cock','00123','','AB-123']]));
  assert.equal(p.rows[0].sourceRow,5);assert.equal(p.rows[0].alias,'00123');assert.equal(p.hasDmsMasterCode,true);
  const m=parseItemMaster(file([['Company'],['Item Code','CRM','Item Description','Alt Unit','Conversion'],['000123','A-123','Angle cock','BOX',12]]));
  assert.equal(m[0].sku,'000123');assert.equal(m[0].alternateUnit,'BOX');assert.equal(m[0].conversion,'12');
});

test('embedded models, separators, colour combinations and protected variants',()=>{
  const m=[item('SHP-WR-583/CPF/WH/CH','ANGLE COCK WHITE CHROME'),item('SHP-WR-583/CPF/WH/BLU','ANGLE COCK WHITE BLUE')];
  assert.equal(match(row('ANGLE COCK SHP - WR - 583 WH/CHR'),m).mappedSku,m[0].sku);
  assert.equal(match(row('ANGLE COCK SHP-WR-583 WH/BLU'),m).mappedSku,m[1].sku);
  const p=[item('ABC-123/WH','BIB COCK WHITE'),item('ABC-123/P.WH','BIB COCK P.WH')];
  assert.equal(match(row('BIB COCK ABC-123 P.WH'),p).mappedSku,p[1].sku);
  assert.notEqual(match(row('BIB COCK ABC-1234'),p).mappedSku,p[0].sku);
});

test('critical technical conflicts never become exact matches',()=>{
  for(const [source,official] of [
    ['P TRAP CLOSET','S TRAP CLOSET'],['CPVC PIPE 20MM','UPVC PIPE 20MM'],
    ['CPVC PIPE SCH 40 20MM','CPVC PIPE SCH 80 20MM'],['REDUCER TEE 20X25MM','REDUCER TEE 20X32MM'],
    ['DISPLAY BIB COCK','REGULAR BIB COCK'],['COMBO BIB COCK','INDIVIDUAL BIB COCK'],
    ['BIB COCK WHITE CHROME','BIB COCK WHITE BLUE'],['ANGLE COCK','BIB COCK']
  ]){
    const r=match(row(source,'ABC-123/CPF'),[item('ABC-123/CPF',official)]);
    assert.match(r.displayStatus,/REVIEW/);assert.throws(()=>approveItem(r,'ABC-123/CPF',buildItemIndex([item('ABC-123/CPF',official)])));
  }
});

test('legacy aliases remain suggestions and nonexistent models do not become SKUs',()=>{
  const rules=structuredClone(DEFAULT_MAPPING_RULES);rules.legacyModels={'EP-983':'EPS-983'};
  const m=[item('EPS-983/CPF','EDGE ANGLE COCK')];
  const r=match(row('EDGE ANGLE COCK EP-983'),m,rules);
  assert.equal(r.displayStatus,'REVIEW MODEL NUMBER');assert.equal(r.mappedSku,m[0].sku);
  assert.equal(match(row('ZZZ-987654'),m).mappedSku,'');
  const near=match(row('EDGE ANGLE COCK EPP-983'),m);
  assert.equal(near.displayStatus,'REVIEW MODEL NUMBER');assert.equal(near.mappedSku,m[0].sku);
  assert.notEqual(match(row('EDGE ANGLE COCK EPP-9830'),m).displayStatus,'EXACT MODEL + VARIANT');
});

test('ambiguous BL uses available variants and explicit colour context',()=>{
  const m=[item('ABC-123/WH/BLK','ANGLE COCK WHITE BLACK'),item('ABC-123/WH/BLU','ANGLE COCK WHITE BLUE')];
  const ambiguous=match(row('ANGLE COCK ABC-123 WH/BL'),m);
  assert.match(ambiguous.displayStatus,/REVIEW/);
  const resolved=match(row('ANGLE COCK ABC-123 WH/BL'),[m[0]]);
  assert.equal(resolved.mappedSku,m[0].sku);assert.equal(resolved.colourResolution,'BLK');
  assert.equal(match(row('ANGLE COCK ABC-123 WH/BL BLACK'),m).mappedSku,m[0].sku);
});

test('conflict overrides require explicit verification and a reason',()=>{
  const idx=buildItemIndex([item('ABC-123','BIB COCK')]),r=matchItem(row('ANGLE COCK','ABC-123'),idx,'D');
  assert.throws(()=>approveItem(r,'ABC-123',idx,{allowConflict:true}));
  assert.equal(approveItem(r,'ABC-123',idx,{allowConflict:true,reason:'Checked physical sample'}).conflictOverride,true);
});

test('indexes and maps more than 10,000 distinct SKUs',()=>{
  const items=Array.from({length:10001},(_,i)=>item('ABC-'+(10000+i)+'/CPF','ANGLE COCK'));
  const index=buildItemIndex(items);
  for(const m of items)assert.equal(matchItem(row(m.name,m.sku),index,'D').mappedSku,m.sku);
});

test('approval, version changes, rejection and export are scoped and persistent',async()=>{
  let state=emptyMasterStore();const actor={name:'Reviewer'};
  const change=(action,payload)=>{const c=changeMasterStore(state,action,payload,actor);state=c.state;return c;};
  const snapshot=change('master',{mode:'replace',expectedVersion:'',items:[item('ABC-123/CPF','ANGLE COCK')]});
  assert.throws(()=>change('master',{mode:'update',expectedVersion:'stale',items:[item('XYZ-123','BIB COCK')]}));
  assert.throws(()=>change('master',{mode:'update',expectedVersion:state.activeVersion,items:[item('ABC','A'),item('abc','B')]}));
  const idx=buildItemIndex(state.items),source=row('ANGLE COCK','ABC-123/CPF');
  const approved=approveItem(matchItem(source,idx,'D'),'ABC-123/CPF',idx);
  const entry=approvalEntry(approved,idx);
  change('approvals',{version:state.activeVersion,entries:[{identity:entry.identity,sku:approved.mappedSku,version:state.activeVersion,reason:'Checked',distributor:'D'}]});
  assert.equal(matchItem(source,idx,'D',approvedForMapping(state)).status,'MANUALLY VERIFIED');
  const party={name:'D',sheetName:'Data',rows:[{...approved,sourceRow:2},{...source,sourceRow:3,status:'SUGGESTED SKU - REVIEW REQUIRED',mappedSku:'ABC-123/CPF'}]};
  const crm=XLSX.read(await exportApprovedCrm(party,idx,state.activeVersion),{type:'array'});
  assert.equal(XLSX.utils.sheet_to_json(crm.Sheets['CRM Import']).length,1);assert.ok(crm.Sheets['Mapping Summary']);
  const ds=file([['Item Name','DMS Master Code'],['ANGLE COCK',''],['OTHER','']]);
  const out=XLSX.read(exportOriginalDs(ds,party,idx,'ds.xlsx','dms-master-code',true),{type:'array'});
  assert.equal(out.Sheets.Data.B2.v,'ABC-123/CPF');assert.notEqual(out.Sheets.Data.B3?.v,'ABC-123/CPF');
  change('reject',{identity:entry.identity,reason:'Wrong'});assert.equal(Object.keys(state.approvals).length,0);
  const old=state.activeVersion;change('master',{mode:'update',expectedVersion:old,items:[item('XYZ-123','BIB COCK')]});
  state=changeMasterStore(state,'activate',{version:old,expectedVersion:state.activeVersion},actor,snapshot.snapshot).state;
  assert.equal(state.items.length,1);assert.equal(state.activeVersion,old);
});
