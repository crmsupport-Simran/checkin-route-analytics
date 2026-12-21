import * as XLSX from 'xlsx';

export const ITEM_STATUSES = ['VERIFIED EXACT MATCH','HIGH CONFIDENCE MATCH','MANUALLY VERIFIED','CODE MATCH - REVIEW REQUIRED','SUGGESTED SKU - REVIEW REQUIRED','MANUAL REVIEW REQUIRED','ATTRIBUTE CONFLICT','MULTIPLE POSSIBLE MATCHES','UNMAPPED'];
export const isUnverifiedMapping = row => !row.mappedSku || !['VERIFIED EXACT MATCH','HIGH CONFIDENCE MATCH','MANUALLY VERIFIED'].includes(row.status);
const text = v => v == null ? '' : v instanceof Date ? v.toISOString() : String(v).trim();
const key = v => text(v).normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]/g,'');
const header = v => key(v);
const codePattern = /\b[A-Z]{2,8}\s*[-/]?\s*\d{2,6}(?:\/[A-Z0-9]{1,12})*\b/gi;
const codesIn = v => [...text(v).toUpperCase().matchAll(codePattern)].map(m=>m[0].trim());
const modelPattern = /\b([A-Z]{2,8})[\s-]*(\d{2,6})\b/gi;
const variantAliases = {
  PL:'PL',EL:'EL',SP:'SP',WH:'WH',WHT:'WH',WHITE:'WH',IV:'IV',IVORY:'IV',
  BLK:'BLK',BLACK:'BLK',BLU:'BLU',BLUE:'BLU',GRY:'GRY',GREY:'GRY',GRAY:'GRY',
  PK:'PK',PNK:'PK',PINK:'PK',GRN:'GRN',GREEN:'GRN',GLD:'GLD',GOLD:'GLD',
  RG:'RG',GRNGRY:'GRNGRY',MGT:'MGT'
};
const finishes=new Set(['PL','EL','SP']);
const coloursOf = variants => [...variants].filter(v=>!finishes.has(v));
const sameColours = (variants,colours) => {
  const actual=coloursOf(variants);
  return actual.length===colours.length&&colours.every(c=>actual.includes(c));
};
function modelCodes(value) {
  return [...text(value).toUpperCase().matchAll(modelPattern)].map(m=>({
    base:key(m[1]+m[2]), tail:text(value).toUpperCase().slice(m.index+m[0].length)
  }));
}
function variantTokens(tail) {
  return new Set((tail.match(/[A-Z]+/g)||[]).map(t=>variantAliases[t]).filter(Boolean));
}
function masterVariants(sku) {
  const m=modelCodes(sku)[0];
  return m?variantTokens(m.tail):new Set();
}
const colors = {WHITE:'WHITE',WHT:'WHITE',WH:'WHITE',BLUE:'BLUE',BLU:'BLUE',BLACK:'BLACK',BLK:'BLACK',GREY:'GREY',GRAY:'GREY',GRY:'GREY',RED:'RED',GOLD:'GOLD',COPPER:'COPPER',CHROME:'CHROME',SILVER:'SILVER',IVORY:'IVORY',PINK:'PINK',GREEN:'GREEN',BEIGE:'BEIGE',BROWN:'BROWN',BRONZE:'BRONZE'};
const types = [
  ['ANGLE COCK',/\b(?:ANGLE\s*COCK|A\/COCK)\b/],['BIB COCK',/\b(?:BIB\s*COCK|B\/COCK|BIBCOCK)\b/],
  ['PILLAR COCK',/\bPILLAR\s*COCK\b/],['BASIN MIXER',/\bBASIN\s*MIXER\b/],['SINK MIXER',/\bSINK\s*MIXER\b/],
  ['WALL MIXER',/\bWALL\s*\w*\s*MIXER\b/],['HEALTH FAUCET',/\bHEALTH\s*FAUCET\b/],
  ['WALL HUNG',/\bWALL\s*HUNG\b/],['URINAL',/\bURINAL\b/],['BALL VALVE',/\bBALL\s*VALVE\b/],
  ['GATE VALVE',/\bGATE\s*VALVE\b/],['ELBOW',/\bELBOW\b/],['COUPLER',/\bCOUPL(?:ER|ING)\b/],
  ['DIVERTER',/\bDIVERTER\b/],['PIPE',/\bPIPE\b/],['TEE',/\bTEE\b/],['PLUG',/\bPLUG\b/],
];
function attributes(name, code='') {
  const s=text(name).toUpperCase(), raw=s+' '+text(code).toUpperCase();
  const clean=s.replace(codePattern,' ');
  const color=[...new Set((raw.match(/[A-Z]+/g)||[]).map(w=>colors[w]).filter(Boolean))].sort().join('|');
  const specs={};
  for(const m of clean.matchAll(/\b(\d+(?:\.\d+)?)\s*(MM|CM|INCH(?:ES)?|")/g)){
    const unit=['MM','CM'].includes(m[2])?'MM':'IN';
    const value=Number(m[1])*(m[2]==='CM'?10:1);
    (specs[unit]||=[]).push(value);
  }
  for(const m of clean.matchAll(/\b(CPVC|UPVC|PVC)\b/g))(specs.material||=[]).push(m[1]);
  for(const m of clean.matchAll(/\b(?:SCH(?:EDULE)?|CLASS)\s*[- ]?\s*(\d+)\b/g))(specs.grade||=[]).push(m[1]);
  for(const m of clean.matchAll(/\b(LEFT|RIGHT)\s*(?:HAND|HANDLE|HANDLED)\b/g))(specs.hand||=[]).push(m[1]);
  for(const m of clean.matchAll(/\b(\d+)\s*(IN\s*\d+|WAY)\b/g))(specs[m[2]==='WAY'?'way':'in']||=[]).push(key(m[0]));
  for(const k of Object.keys(specs))specs[k]=[...new Set(specs[k])].sort().join('|');
  return {color,specs,type:types.find(([,re])=>re.test(clean))?.[0]||''};
}
function differences(a,b){
  const out=[];
  if(a.color&&b.color&&a.color!==b.color)out.push('Colour differs');
  if(a.type&&b.type&&a.type!==b.type)out.push('Product type differs');
  for(const k of Object.keys(a.specs))if(b.specs[k]&&a.specs[k]!==b.specs[k])out.push(k+' differs');
  if((a.specs.in&&b.specs.way)||(a.specs.way&&b.specs.in))out.push('Confirm in-one versus multi-way specification');
  return out;
}
const stop=new Set('THE AND WITH FOR OF A AN PEARL PRODUCT STANDARD ITEM MM CM WHITE WH WHT BLUE BLU BLACK CHROME'.split(' '));
function tokens(s){
  return new Set((text(s).toUpperCase().replace(codePattern,' ').replace(/B\/COCK|BIBCOCK/g,'BIB COCK').replace(/A\/COCK/g,'ANGLE COCK').match(/[A-Z]+|\d+(?:\.\d+)?/g)||[]).filter(w=>w.length>1&&!stop.has(w)));
}
function similarity(a,b){
  let n=0;for(const t of a)if(b.has(t))n++;
  return a.size+b.size? n/(a.size+b.size-n):0;
}
const masterCodeHeaders=['ITEMCODE','PRODUCTCODE','SKUCODE','SKU','CODE'];
const nameHeaders=['ITEMDESCRIPTION','PRODUCTNAME','ITEMNAME','PRODUCTDESCRIPTION','NAME','DESCRIPTION'];
const findColumn=(row,aliases)=>row.findIndex(v=>aliases.includes(header(v)));
function readSheets(buffer){
  const book=XLSX.read(buffer,{type:'array',cellDates:true});
  return book.SheetNames.map(name=>{
    const sheet=book.Sheets[name],end=sheet['!ref']?XLSX.utils.decode_range(sheet['!ref']).e:null;
    return {name,rows:XLSX.utils.sheet_to_json(sheet,{header:1,raw:true,defval:null,blankrows:true,
      ...(end?{range:{s:{r:0,c:0},e:end}}:{})})};
  });
}
function findHeader(sheets,master){
  for(const sheet of sheets){
    for(let i=0;i<Math.min(25,sheet.rows.length);i++){
      const row=sheet.rows[i]||[];
      const name=findColumn(row,master?['ITEMDESCRIPTION','PRODUCTNAME','ITEMNAME','PRODUCTDESCRIPTION','NAME','DESCRIPTION']:nameHeaders);
      const code=findColumn(row,masterCodeHeaders);
      if(name>=0&&(!master||code>=0))return {sheet,index:i,name,code};
    }
  }
  throw Error(master?'Item Master needs Item Code/Product Code and Item Description/Product Name columns.':'Party file needs an Item Name, Product Name or Name column.');
}
function uniqueHeaders(row,second=[]){
  const used=new Set();
  return row.map((v,i)=>{
    let label=text(v)||'Column '+(i+1);
    if(second[i]!=null&&text(second[i]))label+=' '+text(second[i]);
    let out=label,n=2;while(used.has(out))out=label+' ('+(n++)+')';
    used.add(out);return out;
  });
}
function cell(row,index){return index<0?'':text(row[index]);}
export function parseItemMaster(buffer){
  const h=findHeader(readSheets(buffer),true), row=h.sheet.rows[h.index];
  const group=findColumn(row,['ITEMGROUP','PRODUCTGROUP','GROUP','CATEGORYNAME','CATEGORY']);
  const brand=findColumn(row,['BRAND','BRANDNAME']), color=findColumn(row,['COLOR','COLOUR']);
  const segment=findColumn(row,['SEGMENT','SEGMENTS','PRODUCTDIVISION']);
  const crm=findColumn(row,['CRM','CRMCODE','BASECODE']);
  const items=[],seen=new Set();
  for(const r of h.sheet.rows.slice(h.index+1)){
    const sku=cell(r,h.code),name=cell(r,h.name);
    if(!sku||!name)continue;
    if(seen.has(sku))throw Error('Duplicate Item Master SKU: '+sku+'. Resolve duplicate master rows before mapping.');
    seen.add(sku);
    const item={sku,name,group:cell(r,group),brand:cell(r,brand),color:cell(r,color),segment:cell(r,segment),crm:cell(r,crm)};
    items.push(item);
  }
  if(!items.length)throw Error('No valid Item Master rows found.');
  return items;
}
export function parsePartyItems(buffer){
  const sheets=readSheets(buffer);
  const h=findHeader(sheets,false), headerRow=h.sheet.rows[h.index];
  // Stock reports may have a second header row for DMS/Tally/Value.
  const next=h.sheet.rows[h.index+1]||[];
  const hasSub=next.filter(v=>['DMS','TALLY','VALUE'].includes(header(v))).length>=3;
  const width=Math.max(headerRow.length,...(hasSub?[next.length]:[]));
  const headers=uniqueHeaders(Array.from({length:width},(_,i)=>headerRow[i]),hasSub?next:[]);
  const skuCols=headers.map((v,i)=>['ITEMCODE','PRODUCTCODE','SKUCODE','SKU','DMSCODE','DMSMASTERCODE','ALIAS','PARTNO','PARTNUMBER'].includes(header(v))?i:-1).filter(i=>i>=0);
  const group=findColumn(headerRow,['ITEMGROUP','PRODUCTGROUP','GROUP','PARENT','CATEGORY','CATEGORYNAME']);
  const brand=findColumn(headerRow,['BRAND','BRANDNAME']),color=findColumn(headerRow,['COLOR','COLOUR']);
  const rows=[];
  for(let i=h.index+1+(hasSub?1:0);i<h.sheet.rows.length;i++){
    const r=h.sheet.rows[i]||[],name=cell(r,h.name);
    if(!name||/^(GRAND TOTAL|TOTAL)$/i.test(name))continue;
    const original=Object.fromEntries(headers.map((v,j)=>[v,r[j]??null]));
    rows.push({sourceRow:i+1,name,sku:skuCols.map(j=>cell(r,j)).filter(Boolean).join(' | '),
      group:cell(r,group),brand:cell(r,brand),color:cell(r,color),original});
  }
  return {sheetName:h.sheet.name,headers,rows,hasAlias:headerRow.filter(v=>header(v)==='ALIAS').length===1,
    hasDmsCode:headerRow.filter(v=>header(v)==='DMSCODE').length===1};
}
export function masterVersion(items){
  let h=2166136261;
  for(const c of JSON.stringify(items)){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}
  return (h>>>0).toString(16).padStart(8,'0');
}
export function buildItemIndex(items){
  const bySku=new Map(),byNorm=new Map(),byBase=new Map(),byName=new Map(),inverted=new Map();
  const add=(map,k,i)=>{if(!k)return;const list=map.get(k)||[];list.push(i);map.set(k,list);};
  const prepared=items.map((m,i)=>{
    bySku.set(m.sku,i);add(byNorm,key(m.sku),i);
    for(const b of new Set([key(m.sku.split('/')[0]),key(m.crm)]))add(byBase,b,i);
    add(byName,key(m.name),i);
    const t=tokens(m.name);
    for(const w of t)add(inverted,w,i);
    return {...m,t,attrs:attributes(m.name+' '+m.color,m.sku)};
  });
  return {items:prepared,bySku,byNorm,byBase,byName,inverted};
}
function itemAttrs(row){return attributes(row.name+' '+row.color,row.sku);}
function segmentOf(value){
  const s=key(value);
  if(s.includes('CPVC')||s.includes('UPVC'))return 'PIPE';
  if(s.includes('PTMT'))return 'PTMT';
  if(s.includes('BATHFITTING')||s.includes('CPFITTING'))return 'CP';
  if(s.includes('CERAMIC')||s.includes('SANITARYWARE'))return 'SANITARY';
  return '';
}
function candidateDiff(row,m){
  const d=differences(itemAttrs(row),m.attrs);
  const model=modelCodes(m.sku)[0], variants=masterVariants(m.sku);
  const source=[...modelCodes(row.name),...modelCodes(row.sku)].filter(x=>x.base===model?.base);
  if(source.some(x=>[...variantTokens(x.tail)].some(h=>!variants.has(h))))d.push('Code variant differs');
  if(row.brand&&m.brand&&key(row.brand)!==key(m.brand))d.push('Brand differs');
  const a=segmentOf(row.group),b=segmentOf(m.group||m.segment);
  if(a&&b&&a!==b)d.push('Segment differs');
  return d;
}
export function validateItemSelection(row,sku,index){
  const i=index.bySku.get(sku);
  if(i===undefined)return {valid:false,reason:'SKU is not in the current Item Master.'};
  const item=index.items[i],diff=candidateDiff(row,item);
  return {valid:!diff.length,reason:diff.join('; '),item};
}
export const mappingIdentity=(party,row)=>JSON.stringify([key(party),key(row.sku),key(row.name),key(row.group),key(row.brand),key(row.color)]);
export function matchItem(row,index,party='',approved={},preferences={}){
  const sourceModels=[...modelCodes(row.name),...modelCodes(row.sku)];
  const supplied=[...row.sku.split(' | ').filter(Boolean),...codesIn(row.name),
    ...sourceModels.map(m=>m.base)];
  const exact=new Set(),base=new Set();
  for(const code of supplied){
    for(const i of index.byNorm.get(key(code))||[])exact.add(i);
    for(const i of index.byBase.get(key(code))||[])base.add(i);
  }
  const nameMatches=index.byName.get(key(row.name))||[];
  let pool=exact.size?[...exact]:base.size?[...base]:nameMatches;
  const knownModels=sourceModels.filter(m=>index.byBase.has(m.base));
  const modelKeys=new Set(knownModels.map(m=>m.base));
  const hints=new Set(knownModels.flatMap(m=>[...variantTokens(m.tail)]));
  let variantPool=[];
  if(!exact.size&&base.size&&modelKeys.size===1){
    variantPool=[...base].filter(i=>[...hints].every(h=>masterVariants(index.items[i].sku).has(h)));
    const requestedColours=coloursOf(hints);
    if(requestedColours.length){
      const same=variantPool.filter(i=>sameColours(masterVariants(index.items[i].sku),requestedColours));
      if(same.length)variantPool=same;
    }
    if(variantPool.length)pool=variantPool;
  }
  if(!pool.length){
    const t=[...tokens(row.name)].filter(w=>index.inverted.has(w)).sort((a,b)=>index.inverted.get(a).length-index.inverted.get(b).length).slice(0,5);
    const counts=new Map();for(const w of t)for(const i of index.inverted.get(w)){counts.set(i,(counts.get(i)||0)+1);}
    pool=[...counts].sort((a,b)=>b[1]-a[1]).slice(0,80).map(([i])=>i);
  }
  const t=tokens(row.name);
  const ranked=pool.map(i=>{
    const m=index.items[i],diff=candidateDiff(row,m),sim=similarity(t,m.t);
    let score=exact.has(i)?(supplied.includes(m.sku.toUpperCase())?100:98):base.has(i)?Math.round(80+18*sim):nameMatches.includes(i)?94:Math.round(88*sim);
    if(diff.length)score=Math.min(score,59);
    return {sku:m.sku,name:m.name,group:m.group,score,differences:diff,sim};
  }).sort((a,b)=>b.score-a.score||a.sku.localeCompare(b.sku));
  const candidates=ranked.slice(0,base.size?30:5), best=ranked[0], usable=ranked.filter(c=>!c.differences.length);
  const suggestedSkus=candidates.map(c=>c.sku);
  const result=(status,method,reason='',sku='',score=best?.score||0)=>({...row,party,status,method,reason,mappedSku:sku,score,candidates,suggestedSkus});
  const prior=approved[mappingIdentity(party,row)];
  if(prior){
    const checked=validateItemSelection(row,prior.sku,index);
    if(checked.valid&&key(checked.item.name)===key(prior.name)&&key(checked.item.group)===key(prior.group))
      return result('MANUALLY VERIFIED','Previously approved mapping','',prior.sku,100);
  }
  // A unique base code identifies a master record even when the descriptions
  // disagree. Surface that SKU for reconciliation, without marking it verified.
  if(!exact.size&&base.size===1&&best){
    const m=index.items[[...base][0]];
    if(best.differences.length)
      return result('CODE MATCH - REVIEW REQUIRED','Unique base code',best.differences.join('; ')+'. Confirm the master description.',m.sku,best.score);
    return result('HIGH CONFIDENCE MATCH','Unique base code','',m.sku,best.score);
  }
  if(exact.size===1&&best&&!best.differences.length){
    const m=index.items[[...exact][0]],literal=supplied.some(c=>text(c).toUpperCase()===m.sku.toUpperCase());
    return result(literal?'VERIFIED EXACT MATCH':'HIGH CONFIDENCE MATCH',literal?'Exact SKU':'Normalised SKU','',m.sku,best.score);
  }
  if(!exact.size&&base.size>1&&modelKeys.size===1&&variantPool.length===1&&best){
    const m=index.items[variantPool[0]];
    if(best.differences.length)
      return result('CODE MATCH - REVIEW REQUIRED','Unique code and variant',best.differences.join('; ')+'. Confirm the master description.',m.sku,best.score);
    return result('HIGH CONFIDENCE MATCH','Unique code and variant','',m.sku,best.score);
  }
  if(!exact.size&&base.size>1&&modelKeys.size===1&&variantPool.length>1){
    let preferred=variantPool;
    const finishHints=[...hints].some(h=>finishes.has(h));
    const colourHints=coloursOf(hints).length>0;
    const applied=[];
    for(const [hint,alreadySpecified] of [[preferences.finish,finishHints],[preferences.color,colourHints]]){
      if(!hint||alreadySpecified)continue;
      let narrowed=preferred.filter(i=>masterVariants(index.items[i].sku).has(hint));
      if(!finishes.has(hint)){
        const plain=narrowed.filter(i=>sameColours(masterVariants(index.items[i].sku),[hint]));
        if(plain.length)narrowed=plain;
      }
      if(narrowed.length&&narrowed.length<preferred.length){preferred=narrowed;applied.push(hint);}
    }
    if(preferred.length===1&&applied.length){
      const m=index.items[preferred[0]],diff=candidateDiff(row,m);
      return result('SUGGESTED SKU - REVIEW REQUIRED','Preferred variant',
        'Assumed '+applied.join(' / ')+'. Confirm finish and colour.'+(diff.length?' '+diff.join('; ')+'.':''),
        m.sku,75);
    }
  }
  if(!exact.size&&base.size>1&&modelKeys.size===1){
    return result('MULTIPLE POSSIBLE MATCHES','Base code and variants',
      variantPool.length?'Choose the finish or colour variant.':'Requested variant was not found. Review the base-code alternatives.');
  }
  if((exact.size||base.size)&&!usable.length&&best)return result('ATTRIBUTE CONFLICT','Code validation',best.differences.join('; '));
  if(!exact.size&&!base.size&&!supplied.length&&nameMatches.length===1&&best&&!best.differences.length)
    return result('HIGH CONFIDENCE MATCH','Unique exact description','',best.sku);
  if((exact.size||base.size)&&usable.length>1)return result('MULTIPLE POSSIBLE MATCHES','Code candidates','Confirm the correct variant.');
  if(best?.differences.length&&(exact.size||base.size))return result('ATTRIBUTE CONFLICT','Code validation',best.differences.join('; '));
  if(best&&best.score>=45)return result('MANUAL REVIEW REQUIRED','Description similarity','Confirm the official SKU.');
  return result('UNMAPPED','No reliable match','No sufficiently supported candidate.');
}
export function approveItem(row,sku,index){
  const check=validateItemSelection(row,sku,index);
  if(!check.valid)throw Error(check.reason);
  return {...row,mappedSku:sku,status:'MANUALLY VERIFIED',method:'Manual verification',reason:'',score:100};
}
export function approvalEntry(row,index){
  const m=index.items[index.bySku.get(row.mappedSku)];
  return {identity:mappingIdentity(row.party,row),value:{sku:m.sku,name:m.name,group:m.group}};
}
