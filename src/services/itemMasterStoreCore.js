import {DEFAULT_MAPPING_RULES,validateRules,validateMaster,mergeMaster,masterChanges,validateApproval,skuKey} from './itemMasterRules.js';

export function emptyMasterStore() {
  return {activeVersion:'',items:[],versions:[],approvals:{},rules:structuredClone(DEFAULT_MAPPING_RULES),history:[]};
}
export function changeMasterStore(current,action,payload,actor,snapshot) {
  const state=structuredClone(current||emptyMasterStore());
  const at=new Date().toISOString(), who=String(actor?.name||'Local user').slice(0,200);
  const event=(kind,details)=>state.history.push({kind,at,by:who,...details});
  if(action==='master') {
    if((payload.expectedVersion||'')!==state.activeVersion)throw Error('Master changed. Reload before saving.');
    const items=mergeMaster(state.items,payload.items,payload.mode);
    const version=crypto.randomUUID(),changes=masterChanges(state.items,items);
    const meta={version,createdAt:at,createdBy:who,mode:payload.mode,count:items.length,changes};
    state.items=items;state.activeVersion=version;state.versions.unshift(meta);
    event('master', {version,changes,mode:payload.mode});
    return {state,snapshot:{version,items}};
  }
  if(action==='activate') {
    if((payload.expectedVersion||'')!==state.activeVersion)throw Error('Master changed. Reload before switching versions.');
    if(!snapshot||snapshot.version!==payload.version||!state.versions.some(v=>v.version===snapshot.version))throw Error('Master version not found.');
    state.items=snapshot.items;state.activeVersion=snapshot.version;event('activate',{version:snapshot.version});return {state};
  }
  if(action==='approvals') {
    if(!state.activeVersion||payload.version!==state.activeVersion)throw Error('Save or reload the active master before approving mappings.');
    if(!Array.isArray(payload.entries)||payload.entries.length>20000)throw Error('Invalid approvals.');
    const bySku=new Map(state.items.map(i=>[i.sku,i]));
    for(const entry of payload.entries) {
      const item=bySku.get(entry.sku);
      const approved=validateApproval(entry,item?[item]:[],state.activeVersion);
      state.approvals[approved.identity]={...approved,approvedBy:who,approvedAt:at};
      event('approval',{identity:approved.identity,sku:approved.sku,version:approved.version,reason:approved.reason});
    }
    return {state};
  }
  if(action==='reject') {
    if(typeof payload.identity!=='string'||payload.identity.length>3000)throw Error('Invalid mapping identity.');
    delete state.approvals[payload.identity];event('reject',{identity:payload.identity,reason:String(payload.reason||'').slice(0,1000)});return {state};
  }
  if(action==='rules') {
    state.rules=validateRules(payload.rules);event('rules',{});return {state};
  }
  throw Error('Unknown master action.');
}
export function approvedForMapping(store) {
  const items=new Map(store.items.map(i=>[i.sku,i]));
  return Object.fromEntries(Object.entries(store.approvals||{}).filter(([,a])=>{
    const item=items.get(a.sku);
    return item&&skuKey(item.name)===skuKey(a.name)&&skuKey(item.group)===skuKey(a.group);
  })
    .map(([key,a])=>[key,{sku:a.sku,name:a.name,group:a.group,approvedBy:a.approvedBy,approvedAt:a.approvedAt,reason:a.reason,conflictOverride:a.conflictOverride}]));
}
