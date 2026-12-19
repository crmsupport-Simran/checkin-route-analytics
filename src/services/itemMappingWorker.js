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
      results.push({name:party.name,fileName:party.fileName,sheetName:parsed.sheetName,rows});
    }
    self.postMessage({result:{items,version:masterVersion(items),parties:results}});
  }catch(error){self.postMessage({error:error.message||'Could not read the selected files.'});}
};
