import {parseItemMaster,parsePartyItems,masterVersion,buildItemIndex,matchItem} from './itemMapping';

self.onmessage=async ({data})=>{
  try{
    const {master,parties,approved,preferences}=data;
    self.postMessage({progress:'Reading Item Master…'});
    const items=parseItemMaster(master),index=buildItemIndex(items);
    const results=[];
    for(const party of parties){
      self.postMessage({progress:'Mapping '+party.name+'…'});
      const parsed=parsePartyItems(party.buffer);
      const rows=parsed.rows.map(row=>matchItem(row,index,party.name,approved,preferences));
      const signature=new Uint8Array(party.buffer,0,Math.min(4,party.buffer.byteLength));
      const legacyXls=signature[0]===0xd0&&signature[1]===0xcf;
      results.push({name:party.name,fileName:party.fileName,sheetName:parsed.sheetName,hasAlias:parsed.hasAlias,hasDmsCode:parsed.hasDmsCode,legacyXls,rows});
    }
    self.postMessage({result:{items,version:masterVersion(items),parties:results}});
  }catch(error){self.postMessage({error:error.message||'Could not read the selected files.'});}
};
