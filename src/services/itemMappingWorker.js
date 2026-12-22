import {parseItemMaster,parsePartyItems,masterVersion,buildItemIndex,matchItem} from './itemMapping';

self.onmessage=async ({data})=>{
  try{
    if(data.action==='parse-master'){
      self.postMessage({masterParsed:parseItemMaster(data.master)});
      return;
    }
    const {master,masterItems,parties,approved,preferences,rules,storeVersion}=data;
    self.postMessage({progress:'Reading Item Master…'});
    const items=masterItems||parseItemMaster(master),index=buildItemIndex(items,rules);
    const results=[];
    for(const party of parties){
      self.postMessage({progress:'Mapping '+party.name+'…'});
      const parsed=parsePartyItems(party.buffer);
      const rows=parsed.rows.map(row=>matchItem(row,index,party.name,approved,preferences));
      const signature=new Uint8Array(party.buffer,0,Math.min(4,party.buffer.byteLength));
      const legacyXls=signature[0]===0xd0&&signature[1]===0xcf;
      results.push({name:party.name,fileName:party.fileName,sheetName:parsed.sheetName,hasAlias:parsed.hasAlias,hasDmsCode:parsed.hasDmsCode,hasDmsMasterCode:parsed.hasDmsMasterCode,legacyXls,rows});
    }
    self.postMessage({result:{items,rules,storeVersion,version:masterVersion(items),parties:results}});
  }catch(error){self.postMessage({error:error.message||'Could not read the selected files.'});}
};
