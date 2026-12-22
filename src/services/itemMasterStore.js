import {emptyMasterStore,changeMasterStore} from './itemMasterStoreCore.js';

const DB='checkin-item-master-v2', STORE='data';
function openDatabase(){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(DB,1);
    req.onupgradeneeded=()=>req.result.createObjectStore(STORE);
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
    req.onblocked=()=>reject(Error('Close other tabs using the item master and retry.'));
  });
}
async function localRequest(action,payload,actor){
  const db=await openDatabase();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE,action==='state'?'readonly':'readwrite'),store=tx.objectStore(STORE);
    let result,error;
    const req=store.get('state');
    req.onsuccess=()=>{
      try{
        const state=req.result||emptyMasterStore();
        if(action==='state'){result=state;return;}
        const finish=snapshot=>{
          try{const changed=changeMasterStore(state,action,payload,actor,snapshot);
            store.put(changed.state,'state');if(changed.snapshot)store.put(changed.snapshot,'version:'+changed.snapshot.version);
            result=changed.state;
          }catch(e){error=e;tx.abort();}
        };
        if(action==='activate'){const get=store.get('version:'+payload.version);get.onsuccess=()=>finish(get.result);}
        else finish();
      }catch(e){error=e;tx.abort();}
    };
    tx.oncomplete=()=>{db.close();resolve(result);};
    tx.onerror=tx.onabort=()=>{db.close();reject(error||tx.error||Error('Item Master storage failed.'));};
  });
}
export const itemMasterApiUrl=String(import.meta.env?.VITE_ITEM_MASTER_API_URL||'').replace(/\/$/,'');
export async function itemMasterRequest(action,payload={},credentials={}){
  if(!itemMasterApiUrl)return localRequest(action,payload,{name:credentials.name||'Local user'});
  const response=await fetch(itemMasterApiUrl+(action==='state'?'/state':'/action'),{
    method:action==='state'?'GET':'POST',
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+(credentials.token||'')},
    ...(action==='state'?{}:{body:JSON.stringify({action,payload})}),
    cache:'no-store',credentials:'omit',
  });
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Shared Item Master request failed.');
  return data;
}
