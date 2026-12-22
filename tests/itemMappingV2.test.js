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

test('description variants override defaults and review candidates include a primary valid SKU',()=>{
  const records=[
    item('DEMO-401/PL/WH','DEMO TWO WAY ANGLE COCK -PL-P.WH'),
    item('DEMO-401/PL/IV','DEMO TWO WAY ANGLE COCK -PL-IV'),
    item('DEMO-401/EL/WH','DEMO TWO WAY ANGLE COCK -EL-P.WH'),
    item('DEMO-402/PL/WH','DEMO BIB COCK T-HANDLE -PL-P.WH'),
    item('DEMO-402/PL/WH/CH','DEMO BIB COCK T-HANDLE -PL-WH/CH'),
    item('DEMO-539/PRE/WH','DEMO O.H. ROUND SHOWER 3" W/ARM&FLG -WH'),
    item('DEMO-539/PRE/WH/PRP','DEMO O.H. ROUND SHOWER 3" W/ARM&FLG -WH/PRP'),
    item('DEMO-526/PRE','DEMO ADJUSTABLE O.H.SHOWER 3" W/FLG -WHITE'),
    item('DEMO-526/PRE/WH','DEMO ADJUSTABLE O.H.SHOWER 3" W/FLG -WHITE'),
    item('DEMO-1452/PRE/IV/DW','DEMO PINE OH SQUARE SH 4"X4" W/H ARM-IV'),
    item('DEMO-1452/PRE/WH/LW','DEMO PINE OH SQUARE SH 4"X4" W/H ARM-WH'),
    item('DEMO-1454/PRE/WH/LW','DEMO PINE OH SQUARE SH 4"X4" W/H 9"SSARM')
  ];
  const rules=structuredClone(DEFAULT_MAPPING_RULES);delete rules.colours.PUR;
  const index=buildItemIndex(records,rules), prefs={finish:'PL',color:'IV'};
  const m=(name,attrs={})=>matchItem({...row(name),...attrs},index,'D',{},prefs);
  assert.equal(m('Demo Two Way Angle Cock PL-WH').primarySuggestedSku,'DEMO-401/PL/WH');
  assert.equal(m('Demo Bit Cock T-Handle-PL-P.WH').primarySuggestedSku,'DEMO-402/PL/WH');
  const pur=m('DEMO O.H.ROUND SHOWER 3" W/ARM&FLG-PUR');
  assert.equal(pur.primarySuggestedSku,'DEMO-539/PRE/WH/PRP');
  assert.match(pur.displayStatus,/REVIEW/);
  assert.equal(m('DEMO ADJUSTABLE O.H.SHOWER 3" W/Flg - White').primarySuggestedSku,'DEMO-526/PRE/WH');
  const ivory=m('DEMO PINE OH SQUARE SH 4X4" W/H ARM-IV');
  assert.equal(ivory.primarySuggestedSku,'DEMO-1452/PRE/IV/DW');
  assert.deepEqual(ivory.candidates[0].differences,[]);
  assert.equal(m('Demo Pine Oh Square Sh 4x4 W/h Arm- Wh').primarySuggestedSku,'DEMO-1452/PRE/WH/LW');
  assert.equal(m('Demo Pine Over Head Square Shower 4x4" with 9" Arm').primarySuggestedSku,'DEMO-1454/PRE/WH/LW');
  assert.notEqual(m('DEMO Xylophone').displayStatus,'EXACT SKU');
});

test('ambiguous review shows proposed code and official name but cannot enter approved exports',async()=>{
  const {exportItemMapping}=await import('../src/services/itemMappingExport.js');
  const records=[item('DEMO-123/PL/WH','DEMO WASHING MACHINE TAP WHITE'),item('DEMO-123/PL/IV','DEMO WASHING MACHINE TAP IVORY')];
  const index=buildItemIndex(records);
  const r=matchItem(row('DEMO WASHING MACHINE TAP','DEMO-123'),index,'D');
  assert.match(r.displayStatus,/REVIEW/);
  assert.equal(r.mappedSku,'');
  assert.ok(index.bySku.has(r.primarySuggestedSku));
  const party={name:'D',fileName:'demo.xlsx',sheetName:'Data',rows:[r]};
  const detail=XLSX.read(await exportItemMapping(party,index,'v1'),{type:'array'});
  const record=XLSX.utils.sheet_to_json(detail.Sheets['Mapped Report'])[0];
  assert.equal(record['Primary suggested SKU'],r.primarySuggestedSku);
  assert.equal(record['Official Product Name'],index.items[index.bySku.get(r.primarySuggestedSku)].name);
  const crm=XLSX.read(await exportApprovedCrm(party,index,'v1'),{type:'array'});
  assert.equal(XLSX.utils.sheet_to_json(crm.Sheets['CRM Import']).length,0);
  assert.equal(matchItem(row('UNRECOGNIZED XYLOPHONE'),index,'D').primarySuggestedSku,'');
});
