import * as XLSX from 'xlsx';
import {DEFAULT_MAPPING_RULES,validateRules,skuKey} from './itemMasterRules.js';

export const ITEM_STATUSES = ['VERIFIED EXACT MATCH','HIGH CONFIDENCE MATCH','MANUALLY VERIFIED','CODE MATCH - REVIEW REQUIRED','SUGGESTED SKU - REVIEW REQUIRED','MANUAL REVIEW REQUIRED','ATTRIBUTE CONFLICT','MULTIPLE POSSIBLE MATCHES','UNMAPPED'];
export const isUnverifiedMapping = row => !row.mappedSku || !['VERIFIED EXACT MATCH','HIGH CONFIDENCE MATCH','MANUALLY VERIFIED'].includes(row.status);
const text = v => v == null ? '' : v instanceof Date ? v.toISOString() : String(v).trim();
const key = v => text(v).normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]/g,'');
const header = v => key(v);
const codePattern = /\b[A-Z]{2,8}(?:\s*[-:]\s*[A-Z]{1,4})?[\s:/-]*\d{2,12}(?:\/[A-Z0-9.]{1,12})*\b/gi;
const nonModels=new Set('MM CM SCH SDR CLASS IN WAY NO TYPE COCK PIPE BASIN TRAP SIZE DIA LENGTH MODEL OUTLET BEND TEE VALVE MIXER PCS ANGLE BODY PRESSURE SHOWER ARM ROUND SQUARE COLOUR COLOR'.split(' '));
const codesIn = v => [...text(v).toUpperCase().matchAll(codePattern)].filter(m=>!nonModels.has(key(m[0].match(/^[A-Z]+/)?.[0]))).map(m=>m[0].trim());
const modelPattern = /\b([A-Z]{2,8}(?:\s*[-:/]\s*[A-Z]{1,4})?)[\s:/-]*(\d{2,12})\b/gi;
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
  return [...text(value).toUpperCase().matchAll(modelPattern)].filter(m=>!nonModels.has(key(m[1]).replace(/[0-9]/g,''))).map(m=>({
    base:key(m[1]+m[2]),number:m[2],tail:text(value).toUpperCase().slice(m.index+m[0].length)
  }));
}
function variantTokens(tail,rules=DEFAULT_MAPPING_RULES) {
  const protectedColours=[...tail.matchAll(/\bP\.(WH|IV)\b/g)].map(m=>'P.'+m[1]);
  const rest=tail.replace(/\bP\.(WH|IV)\b/g,' ');
  return new Set([...protectedColours,...(rest.match(/[A-Z]+/g)||[]).map(t=>rules.colours[t]||variantAliases[t]).filter(Boolean)]);
}
function masterVariants(sku,rules) {
  const m=modelCodes(sku)[0];
  return m?variantTokens(m.tail,rules):new Set();
}
const types = [
  ['CONCEALED STOP COCK',/\bCONCEALED\s*STOP\s*COCK\b/],
  ['BALL VALVE HANDLE',/\bBALL\s*VALVE\s*HANDLE\b/],
  ['CROSS TEE',/\bCROSS\s*TEE\b/],['REDUCER TEE',/\bREDUCER\s*TEE\b/],
  ['SINK COCK',/\bSINK\s*COCK\b/],['STOP COCK',/\bSTOP\s*COCK\b/],
  ['ANGLE COCK',/\b(?:ANGLE\s*COCK|A\/COCK)\b/],['BIB COCK',/\b(?:BIB\s*COCK|B\/COCK|BIBCOCK)\b/],
  ['PILLAR COCK',/\bPILLAR\s*COCK\b/],['BASIN MIXER',/\bBASIN\s*MIXER\b/],['SINK MIXER',/\bSINK\s*MIXER\b/],
  ['WALL MIXER',/\bWALL\s*\w*\s*MIXER\b/],['HEALTH FAUCET',/\bHEALTH\s*FAUCET\b/],
  ['WALL HUNG',/\bWALL\s*HUNG\b/],['URINAL',/\bURINAL\b/],['BALL VALVE',/\bBALL\s*VALVE\b/],
  ['GATE VALVE',/\bGATE\s*VALVE\b/],['ELBOW',/\bELBOW\b/],['COUPLER',/\bCOUPL(?:ER|ING)\b/],
  ['DIVERTER',/\bDIVERTER\b/],['PIPE',/\bPIPE\b/],['TEE',/\bTEE\b/],['PLUG',/\bPLUG\b/],
  ['UNION',/\bUNION\b/],['BEND',/\bBEND\b/],['BUSH',/\bBUSH\b/],['ELBOW',/\bELBOW\b/],
  ['SWAN NECK',/\bSWAN\s*NECK\b/],['CLOSET',/\b(?:CLOSET|WC)\b/],['BASIN',/\bBASIN\b/],
];
function normalizeWords(value,rules=DEFAULT_MAPPING_RULES) {
  let s=text(value).toUpperCase().normalize('NFKC');
  s=s.replace(/\bBIT\s+COCK\b/g,'BIB COCK').replace(/\bB\/C\b/g,'BIB COCK').replace(/\bALPHA PINE\b/g,'ALFA PINE').replace(/\bSQUARE SH\b/g,'SQUARE SHOWER').replace(/\bOH\b|\bO[.\s/]H[.]?/g,'OVERHEAD').replace(/\bBIBCOCK\b/g,'BIB COCK').replace(/\bLONGBODY\b|\bL\/BODY\b/g,'LONG BODY').replace(/\bOVER HEAD\b/g,'OVERHEAD').replace(/\bW\/H\b|\bW\//g,'WITH ').replace(/\bFLG\b/g,'FLANGE').replace(/\bSSARM\b/g,'SS ARM');
  for(const [from,to] of Object.entries(rules.words).sort((a,b)=>b[0].length-a[0].length)) {
    if(from==='TWO WAY'&&!/\b(COCK|MIXER|FAUCET)\b/.test(s))continue;
    const escaped=from.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    s=s.replace(new RegExp('(?<![A-Z0-9])'+escaped+'(?![A-Z0-9])','g'),to);
  }
  return s;
}
// Keep master-code colours and description colours as evidence, not a blind union.
function explicitColours(value,rules) {
  const raw=normalizeWords(value,rules).replace(modelPattern,(m,prefix)=>nonModels.has(key(prefix))?m:' ');
  return [...variantTokens(raw,rules)].filter(v=>!finishes.has(v)).sort();
}
const colourSet = a => new Set(String(a||'').split('|').filter(Boolean));
function colourCompatible(wanted,actual){
  // A plain white/ivory request may match P.WH/P.IV, but protected shades
  // must be explicitly evidenced when requested.
  const a=colourSet(actual);
  return [...colourSet(wanted)].every(c=>a.has(c)||(c==='WH'&&a.has('P.WH'))||(c==='IV'&&a.has('P.IV')));
}
function colourSpecificity(wanted,actual){
  const w=colourSet(wanted),a=colourSet(actual);
  if(!w.size)return 0;
  if(!colourCompatible(wanted,actual))return -100;
  const extras=[...a].filter(c=>!w.has(c)&&!(c==='P.WH'&&w.has('WH'))&&!(c==='P.IV'&&w.has('IV')));
  return 30-extras.length*8;
}
function attributes(name, code='',rules=DEFAULT_MAPPING_RULES,master=false) {
  const s=normalizeWords(name,rules);
  const clean=s.replace(modelPattern,(m,prefix)=>nonModels.has(key(prefix))?m:' ');
  const desc=explicitColours(s,rules), codeColours=explicitColours(code,rules);
  const shades=new Set([...desc,...codeColours]);
  if(master){
    // Official descriptions sometimes say P.WH while the code is /WH.
    if(shades.has('P.WH'))shades.delete('WH');
    if(shades.has('P.IV'))shades.delete('IV');
  }
  const color=[...shades].sort().join('|');
  const specs={};
  const isFitting=/\b(?:CPVC|UPVC|PVC|SWR|AGRI|REDUCER|BUSH|TEE|ELBOW|COUPLER|ADAPTOR|FTA|MTA)\b/.test(clean)&&!/\b(?:SHOWER|SINK|BASIN|CLOSET)\b/.test(clean);
  for(const m of clean.matchAll(/\b(\d+(?:\.\d+)?)\s*(?:MM|CM|INCH(?:ES)?|["”])?\s*[X×]\s*(\d+(?:\.\d+)?)\s*(?:MM|CM|INCH(?:ES)?|["”])?/g))
    (specs[isFitting?'reducer':'dimensions']||=[]).push(m[1]+'X'+m[2]);
  for(const m of clean.replace(/\b\d+(?:\.\d+)?\s*(?:MM|CM|INCH(?:ES)?|["”])?\s*[X×]\s*\d+(?:\.\d+)?\s*(?:MM|CM|INCH(?:ES)?|["”])?/g," ").matchAll(/\b(\d+(?:\.\d+)?)\s*(MM|CM|INCH(?:ES)?|")/g)){
    const unit=['MM','CM'].includes(m[2])?'MM':'IN';
    const value=Number(m[1])*(m[2]==='CM'?10:1);
    (specs[unit]||=[]).push(value);
  }
  for(const m of clean.matchAll(/\b(CPVC|UPVC|PVC)\b/g))(specs.material||=[]).push(m[1]);
  for(const m of clean.matchAll(/\b(?:SCH(?:EDULE)?|CLASS)\s*[- ]?\s*(\d+)\b/g))(specs.grade||=[]).push(m[1]);
  for(const m of clean.matchAll(/\bSDR\s*[- ]?\s*(\d+(?:\.\d+)?)\b/g))(specs.sdr||=[]).push(m[1]);
  for(const m of clean.matchAll(/\b(?:PN|PRESSURE CLASS)\s*[- ]?\s*(\d+(?:\.\d+)?)\b/g))(specs.pressure||=[]).push(m[1]);
  for(const m of clean.matchAll(/\b(\d+(?:\.\d+)?)\s*(?:METRES?|METERS?|MTR|M)\b/g))(specs.length||=[]).push(m[1]);
  for(const m of clean.matchAll(/\b(45|90|135)\s*(?:°|DEG(?:REE)?S?\b)/g))(specs.angle||=[]).push(m[1]);
  for(const m of clean.matchAll(/\b([PS])[\s-]*TRAP\b/g))(specs.trap||=[]).push(m[1]);
  for(const m of clean.matchAll(/\b(MALE|FEMALE)\s*(?:THREAD|THREADED|THD)\b/g))(specs.thread||=[]).push(m[1]);
  for(const m of clean.matchAll(/\b(BRASS|PLASTIC)\b/g))(specs.material||=[]).push(m[1]);
  for(const m of clean.matchAll(/\b(SWR|AGRI)\b/g))(specs.pipeClass||=[]).push(m[1]);
  for(const m of clean.matchAll(/\b(NON[ -]?HEX|HEX)\b/g))(specs.hex||=[]).push(m[1].replace(/[ -]/g,''));
  for(const m of clean.matchAll(/\b(WITHOUT[ -]?PEDESTAL|HALF[ -]?PEDESTAL|PEDESTAL|WALL[ -]?HUNG|ONE[ -]?PIECE)\b/g))(specs.ceramicForm||=[]).push(m[1].replace(/[ -]/g,''));
  for(const m of clean.matchAll(/\b(DISPLAY|COMBO|REGULAR|INDIVIDUAL)\b/g))(specs.pack||=[]).push(m[1]);
  for(const m of clean.matchAll(/\b(SINGLE|DOUBLE)[ -]LEVER\b/g))(specs.lever||=[]).push(m[1]);
  for(const m of clean.matchAll(/\b(LEFT|RIGHT)\s*(?:HAND|HANDLE|HANDLED)\b/g))(specs.hand||=[]).push(m[1]);
  for(const m of clean.matchAll(/\b(\d+)\s*(IN\s*\d+|WAY)\b/g))(specs[m[2]==='WAY'?'way':'in']||=[]).push(key(m[0]));
  for(const k of Object.keys(specs))specs[k]=[...new Set(specs[k])].sort().join('|');
  return {color,specs,type:types.find(([,re])=>re.test(clean))?.[0]||''};
}
function differences(a,b){
  const out=[];
  if(a.color&&b.color&&!colourCompatible(a.color,b.color))out.push('Colour differs');
  if(a.color&&!b.color)out.push('Master colour not specified');
  if(a.type&&b.type&&a.type!==b.type)out.push('Product type differs');
  for(const k of Object.keys(a.specs)){
    if(b.specs[k]&&a.specs[k]!==b.specs[k])out.push(k+' differs');
    else if(!b.specs[k])out.push('Master '+k+' not specified');
  }
  if((a.specs.in&&b.specs.way)||(a.specs.way&&b.specs.in))out.push('Confirm in-one versus multi-way specification');
  return out;
}
function coreName(value,rules=DEFAULT_MAPPING_RULES){
  let s=normalizeWords(value,rules).replace(modelPattern,(m,prefix)=>nonModels.has(key(prefix))?m:' ');
  s=s.replace(/\bSS\s*[- ]?ARM\b/g,'ARM').replace(/\bP\.(WH|IV)\b/g,' ').replace(/\b[A-Z]+\b/g,w=>(rules.colours[w]||variantAliases[w]||rules.brands[w]||finishes.has(w))?' ':w);
  return key(s);
}
const stop=new Set('THE AND WITH FOR OF A AN PEARL PRODUCT STANDARD ITEM MM CM WHITE WH WHT BLUE BLU BLACK CHROME'.split(' '));
function tokens(s){
  return new Set((text(s).toUpperCase().replace(codePattern,' ').replace(/B\/COCK|BIBCOCK/g,'BIB COCK').replace(/A\/COCK/g,'ANGLE COCK').match(/[A-Z]+|\d+(?:\.\d+)?/g)||[]).filter(w=>w.length>1&&!stop.has(w)));
}
function similarity(a,b){
  let n=0;for(const t of a)if(b.has(t))n++;
  return a.size+b.size? n/(a.size+b.size-n):0;
}
const grams=w=>new Set(Array.from({length:Math.max(0,w.length-2)},(_,i)=>w.slice(i,i+3)));
function closeWord(a,b){
  if(Math.abs(a.length-b.length)>2)return false;
  let prev=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){
    const next=[i];
    for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]+1,prev[j]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));
    if(Math.min(...next)>2)return false;
    prev=next;
  }
  return prev[b.length]<=2;
}
const masterCodeHeaders=['DMSMASTERCODE','DMSITEMCODE','ITEMCODE','PRODUCTCODE','SKUCODE','SKU','CODE'];
const nameHeaders=['ITEMDESCRIPTION','PRODUCTNAME','ITEMNAME','PRODUCTDESCRIPTION','NAME','DESCRIPTION'];
const findColumn=(row,aliases)=>row.findIndex(v=>aliases.includes(header(v)));
function readSheets(buffer){
  const book=XLSX.read(buffer,{type:'array',cellDates:true,raw:true});
  return book.SheetNames.map(name=>{
    const sheet=book.Sheets[name],end=sheet['!ref']?XLSX.utils.decode_range(sheet['!ref']).e:null;
    return {name,rows:XLSX.utils.sheet_to_json(sheet,{header:1,raw:true,defval:null,blankrows:true,
      ...(end?{range:{s:{r:0,c:0},e:end}}:{})}),formatted:XLSX.utils.sheet_to_json(sheet,{header:1,raw:false,defval:null,blankrows:true,
      ...(end?{range:{s:{r:0,c:0},e:end}}:{})})};
  });
}
function findHeader(sheets,master){
  let best=null;
  for(const sheet of sheets){
    for(let i=0;i<Math.min(100,sheet.rows.length);i++){
      const row=sheet.rows[i]||[];
      const name=findColumn(row,master?['ITEMDESCRIPTION','PRODUCTNAME','ITEMNAME','PRODUCTDESCRIPTION','NAME','DESCRIPTION']:nameHeaders);
      const code=findColumn(row,masterCodeHeaders);
      if(name<0||(master&&code<0))continue;
      const relevant=row.filter(v=>['ALIAS','PARTNO','PARTNUMBER','MODELNUMBER','SKU','ITEMCODE','DMSMASTERCODE','DMSITEMCODE','ITEMGROUP','GROUP','PARENT','BRAND'].includes(header(v))).length;
      const score=relevant*4+(['NAME','DESCRIPTION'].includes(header(row[name]))?0:3)
        +(master&&header(sheet.name).includes('ITEMMASTER')?5:0);
      if(!best||score>best.score)best={sheet,index:i,name,code,score};
    }
  }
  if(best)return best;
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
  const segment=findColumn(row,['SEGMENT','SEGMENTS']);
  const crm=findColumn(row,['CRM','CRMCODE','CRMMODELCODE','BASECODE','MODELNUMBER']);
  const busy=findColumn(row,['BUSYITEMNAME','BUSYNAME','TALLYITEMNAME']);
  const baseUnit=findColumn(row,['BASEUNIT','BASEUNITS']),alternateUnit=findColumn(row,['ALTUNIT','ALTERNATEUNIT','ALTUNITNAME']);
  const division=findColumn(row,['PRODUCTDIVISION','DIVISION']),conversion=findColumn(row,['CONVERSIONFACTOR','CONVERSION']);
  const items=[],seen=new Set();
  for(let i=h.index+1;i<h.sheet.rows.length;i++){
    const r=h.sheet.rows[i]||[],rawSku=r[h.code];
    if(typeof rawSku==='number'&&(!Number.isSafeInteger(rawSku)||Math.abs(rawSku)>=1e15))throw Error('A master SKU has lost numeric precision. Restore it as text.');
    if(rawSku instanceof Date)throw Error('A master SKU was converted to a date. Restore the original code as text in the source workbook.');
    const sku=cell(h.sheet.formatted[i]||r,h.code),name=cell(r,h.name);
    if(!sku||!name)continue;
    if(seen.has(sku))throw Error('Duplicate Item Master SKU: '+sku+'. Resolve duplicate master rows before mapping.');
    seen.add(sku);
    const item={sku,name,group:cell(r,group),brand:cell(r,brand),color:cell(r,color),segment:cell(r,segment),crm:cell(h.sheet.formatted[i]||r,crm),
      busyName:cell(r,busy),baseUnit:cell(r,baseUnit),alternateUnit:cell(r,alternateUnit),division:cell(r,division),conversion:cell(r,conversion)};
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
  const skuCols=headers.map((v,i)=>['ITEMCODE','PRODUCTCODE','SKUCODE','SKU','DMSCODE','DMSMASTERCODE','DMSITEMCODE','DMSITEMCODESKU','ALIAS','PARTNO','PARTNUMBER','MODELNUMBER','MODELNO','MODEL'].includes(header(v))?i:-1).filter(i=>i>=0);
  const group=findColumn(headerRow,['ITEMGROUP','PRODUCTGROUP','GROUP','PARENT','CATEGORY','CATEGORYNAME']);
  const brand=findColumn(headerRow,['BRAND','BRANDNAME']),color=findColumn(headerRow,['COLOR','COLOUR']);
  const rows=[];
  for(let i=h.index+1+(hasSub?1:0);i<h.sheet.rows.length;i++){
    const r=h.sheet.rows[i]||[],name=cell(r,h.name);
    if(!name||/^(GRAND TOTAL|TOTAL)$/i.test(name))continue;
    if(skuCols.some(j=>r[j] instanceof Date||(typeof r[j]==='number'&&Math.abs(r[j])>=1e15)))
      throw Error('A source code at row '+(i+1)+' was converted to a date or lost numeric precision. Restore it as text.');
    const original=Object.fromEntries(headers.map((v,j)=>[v,r[j]??null]));
    const formatted=h.sheet.formatted[i]||r;
    rows.push({sourceRow:i+1,name,sku:skuCols.map(j=>cell(formatted,j)).filter(Boolean).join(' | '),
      alias:cell(formatted,findColumn(headerRow,['ALIAS'])),group:cell(r,group),brand:cell(r,brand),color:cell(r,color),original});
  }
  return {sheetName:h.sheet.name,headers,rows,hasAlias:headerRow.filter(v=>header(v)==='ALIAS').length===1,
    hasDmsCode:headerRow.filter(v=>header(v)==='DMSCODE').length===1,hasDmsMasterCode:headerRow.filter(v=>header(v)==='DMSMASTERCODE').length===1};
}
export function masterVersion(items){
  let h=2166136261;
  for(const c of JSON.stringify(items)){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}
  return (h>>>0).toString(16).padStart(8,'0');
}
export function buildItemIndex(items,rules=DEFAULT_MAPPING_RULES){
  rules=validateRules(rules);
  const bySku=new Map(),byNorm=new Map(),byBase=new Map(),byName=new Map(),byCore=new Map(),inverted=new Map(),wordGrams=new Map(),bySpec=new Map(),byNumber=new Map();
  const add=(map,k,i)=>{if(!k)return;const list=map.get(k)||[];list.push(i);map.set(k,list);};
  const prepared=items.map((m,i)=>{
    bySku.set(m.sku,i);add(byNorm,key(m.sku),i);
    const model=modelCodes(m.sku)[0];
    for(const b of new Set([key(m.sku.split('/')[0]),model?.base,key(m.crm)]))add(byBase,b,i);
    if(model)add(byNumber,model.number,i);
    add(byName,key(normalizeWords(m.name,rules)),i);
    add(byCore,coreName(m.name,rules),i);
    if(m.busyName){add(byName,key(normalizeWords(m.busyName,rules)),i);add(byCore,coreName(m.busyName,rules),i);}
    const t=tokens(normalizeWords(m.name,rules));
    for(const w of t)add(inverted,w,i);
    const attrs=attributes(m.name+' '+(m.color||''),m.sku,rules,true);
    add(bySpec,specKey(attrs),i);
    return {...m,t,attrs};
  });
  for(const word of inverted.keys())if(word.length>=5&&!/\d/.test(word))for(const gram of grams(word)){
    if(!wordGrams.has(gram))wordGrams.set(gram,new Set());
    wordGrams.get(gram).add(word);
  }
  return {items:prepared,bySku,byNorm,byBase,byName,byCore,inverted,wordGrams,bySpec,byNumber,rules};
}
function specKey(a){
  const s=a.specs;
  return a.type&&(s.material||s.trap)&&(s.MM||s.IN||s.reducer)?JSON.stringify([a.type,s.material||'',s.trap||'',s.MM||'',s.IN||'',s.reducer||'']):'';
}
function itemAttrs(row,rules){return attributes(row.name+' '+row.color,row.sku,rules);}
function segmentOf(value){
  const s=key(value);
  if(s.includes('CPVC')||s.includes('UPVC'))return 'PIPE';
  if(s.includes('PTMT'))return 'PTMT';
  if(s.includes('BATHFITTING')||s.includes('CPFITTING'))return 'CP';
  if(s.includes('CERAMIC')||s.includes('SANITARYWARE'))return 'SANITARY';
  return '';
}
function brandOf(explicit,description,sku,rules){
  const normalize=v=>rules.brands[key(v)]||key(v);
  if(explicit)return normalize(explicit);
  const found=(text(description).toUpperCase().match(/[A-Z]+/g)||[]).map(w=>rules.brands[w]||(finishes.has(w)?w:null)).filter(Boolean);
  if(found.length)return found[0];
  return text(sku).toUpperCase().split('/').slice(1).find(p=>Object.values(rules.brands).includes(p))||'';
}
function resolveColour(row,index){
  const raw=(row.name+' '+row.sku+' '+row.color).toUpperCase();
  if(!/\bBL\b/.test(raw)||/\b(?:BLACK|BLK|BLUE|BLU)\b/.test(raw))return {row,unresolved:false};
  const models=[...modelCodes(row.name),...modelCodes(row.sku)];
  const known=source=>index.byBase.get(source.base)||[];
  const indices=[...new Set(models.flatMap(known))];
  const explicit=itemAttrs(row,index.rules).color.split('|').filter(Boolean);
  const colours=new Set();
  for(const i of indices){
    const actual=index.items[i].attrs.color.split('|');
    if(!explicit.every(c=>actual.includes(c)))continue;
    for(const c of ['BLK','BLU'])if(actual.includes(c))colours.add(c);
  }
  if(colours.size!==1)return {row,unresolved:true};
  const colour=[...colours][0];
  return {row:{...row,color:[row.color,colour].filter(Boolean).join(' ')},unresolved:false,colour};
}
function candidateDiff(row,m,rules,attrs=itemAttrs(row,rules)){
  const d=differences(attrs,m.attrs);
  const model=modelCodes(m.sku)[0], variants=masterVariants(m.sku,rules);
  const allSource=[...modelCodes(row.name),...modelCodes(row.sku)];
  const source=allSource.filter(x=>x.base===model?.base);
  if(source.some(x=>[...variantTokens(x.tail,rules)].some(h=>finishes.has(h)?!variants.has(h):!colourCompatible(h,m.attrs.color))))d.push('Code variant differs');
  const legacyTarget=x=>Object.entries(rules.legacyModels).find(([from])=>key(from)===x.base)?.[1];
  if(model&&allSource.some(x=>x.base!==model.base&&key(legacyTarget(x))!==model.base))d.push('Source model differs');
  const aBrand=brandOf(row.brand,row.name,row.sku,rules),bBrand=brandOf(m.brand,m.name,m.sku,rules);
  if(aBrand&&bBrand&&aBrand!==bBrand)d.push('Brand differs');
  if(aBrand&&!bBrand)d.push('Master brand not specified');
  const a=segmentOf(row.group),b=segmentOf(m.group||m.segment);
  if(a&&b&&a!==b)d.push('Segment differs');
  return d;
}
export function validateItemSelection(row,sku,index){
  const i=index.bySku.get(sku);
  if(i===undefined)return {valid:false,reason:'SKU is not in the current Item Master.'};
  const resolved=resolveColour(row,index),item=index.items[i],diff=candidateDiff(resolved.row,item,index.rules);
  if(resolved.unresolved)diff.push('BL colour is ambiguous');
  return {valid:!diff.length,reason:diff.join('; '),item};
}
export const mappingIdentity=(party,row)=>JSON.stringify([key(party),key(row.sku),key(row.name),key(row.group),key(row.brand),key(row.color)]);
export function matchItem(row,index,party='',approved={},preferences={}){
  const colourResolution=resolveColour(row,index),effective=colourResolution.row;
  const sourceModels=[...modelCodes(row.name),...modelCodes(row.sku)];
  const legacy=sourceModels.map(m=>Object.entries(index.rules.legacyModels).find(([from])=>key(from)===m.base)?.[1]).filter(Boolean);
  const supplied=[...row.sku.split(' | ').filter(Boolean),...codesIn(row.name),
    ...sourceModels.map(m=>m.base)];
  const exact=new Set(),base=new Set();
  for(const code of supplied){
    for(const i of index.byNorm.get(key(code))||[])exact.add(i);
    for(const i of index.byBase.get(key(code))||[])base.add(i);
  }
  const nameMatches=exact.size?[]:[...new Set(index.byName.get(key(normalizeWords(row.name,index.rules)))||[])];
  const coreMatches=exact.size?[]:[...new Set(index.byCore.get(coreName(row.name,index.rules))||[])];
  const legacyPool=legacy.flatMap(m=>index.byBase.get(key(m))||[]);
  const sourceAttrs=itemAttrs(effective,index.rules),specPool=index.bySpec.get(specKey(sourceAttrs))||[];
  const nearModels=[...new Set(sourceModels.flatMap(m=>index.byNumber.get(m.number)||[]))]
    .filter(i=>sourceAttrs.type&&sourceAttrs.type===index.items[i].attrs.type&&
      !differences(sourceAttrs,index.items[i].attrs).length);
  let pool=exact.size?[...exact]:base.size?[...base]:legacyPool.length?[...new Set(legacyPool)]:(nameMatches.length||coreMatches.length)?[...new Set([...nameMatches,...coreMatches])]:specPool;
  const knownModels=sourceModels.filter(m=>index.byBase.has(m.base));
  const modelKeys=new Set(knownModels.map(m=>m.base));
  const explicitBrand=brandOf(row.brand,row.name,row.sku,index.rules);
  const hints=new Set(knownModels.flatMap(m=>[...variantTokens(m.tail,index.rules)]));
  if(explicitBrand)hints.add(explicitBrand);
  for(const c of colourSet(sourceAttrs.color))hints.add(c);
  if(colourResolution.colour)hints.add(colourResolution.colour);
  let variantPool=[];
  if(!exact.size&&base.size&&modelKeys.size===1){
    variantPool=[...base].filter(i=>[...hints].every(h=>finishes.has(h)?brandOf(index.items[i].brand,index.items[i].name,index.items[i].sku,index.rules)===h:colourCompatible(h,index.items[i].attrs.color)));
    const requestedColours=coloursOf(hints);
    if(requestedColours.length){
      const max=Math.max(...variantPool.map(i=>colourSpecificity(requestedColours.join('|'),index.items[i].attrs.color)));
      const same=variantPool.filter(i=>colourSpecificity(requestedColours.join('|'),index.items[i].attrs.color)===max);
      if(same.length)variantPool=same;
    }
    if(variantPool.length)pool=variantPool;
  }
  if(!pool.length&&legacyPool.length)pool=[...new Set(legacyPool)];
  if(!pool.length&&nearModels.length)pool=nearModels;
  if(!pool.length){
    const sourceWords=[...tokens(normalizeWords(row.name,index.rules))];
    const expanded=new Set(sourceWords.filter(w=>index.inverted.has(w)));
    for(const word of sourceWords)if(word.length>=5&&!index.inverted.has(word)&&!/\d/.test(word)){
      const possible=new Set([...grams(word)].flatMap(g=>[...(index.wordGrams.get(g)||[])]));
      for(const w of possible)if(closeWord(word,w))expanded.add(w);
    }
    const t=[...expanded].sort((a,b)=>index.inverted.get(a).length-index.inverted.get(b).length).slice(0,5);
    const counts=new Map();for(const w of t)for(const i of index.inverted.get(w)){counts.set(i,(counts.get(i)||0)+1);}
    pool=[...counts].sort((a,b)=>b[1]-a[1]).slice(0,80).map(([i])=>i);
  }
  const t=tokens(normalizeWords(row.name,index.rules));
  const ranked=pool.map(i=>{
    const m=index.items[i],diff=candidateDiff(effective,m,index.rules,sourceAttrs),sim=similarity(t,m.t);
    if(colourResolution.unresolved)diff.push('BL colour is ambiguous');
    let score=exact.has(i)?(supplied.includes(m.sku.toUpperCase())?100:98):base.has(i)?Math.round(80+18*sim):nameMatches.includes(i)?94:coreMatches.includes(i)?Math.max(80,Math.round(88*sim)):Math.round(88*sim);
    if(diff.length)score=Math.min(score,59);
    const specificity=colourSpecificity(sourceAttrs.color,m.attrs.color);
    const codeShade=sourceAttrs.color&&colourCompatible(sourceAttrs.color,explicitColours(m.sku,index.rules).join('|'))?1:0;
    const plain=colourSet(m.attrs.color).size;
    const preferenceScore=(!explicitBrand&&preferences.finish&&brandOf(m.brand,m.name,m.sku,index.rules)===preferences.finish?3:0)+(!sourceAttrs.color&&!colourResolution.unresolved&&preferences.color&&colourCompatible(preferences.color,m.attrs.color)?2:0);
    const attrs=sourceAttrs,specKeys=Object.keys(attrs.specs);
    const specMatches=specKeys.filter(k=>attrs.specs[k]===m.attrs.specs[k]).length;
    const evidence={model:exact.has(i)||base.has(i)?1:0,name:sim,
      brand:explicitBrand?(diff.includes('Brand differs')?0:1):null,
      colour:attrs.color?(colourCompatible(attrs.color,m.attrs.color)?1:0):null,
      specification:specKeys.length?specMatches/specKeys.length:null};
    const active=Object.entries(evidence).filter(([,v])=>v!==null);
    const weight=active.reduce((n,[k])=>n+index.rules.weights[k],0);
    const evidenceScore=weight?Math.round(active.reduce((n,[k,v])=>n+v*index.rules.weights[k],0)/weight*100):0;
    return {sku:m.sku,name:m.name,group:m.group,score,differences:diff,sim,evidence,evidenceScore,specificity,preferenceScore,codeShade,plain};
  }).sort((a,b)=>a.differences.length-b.differences.length||(exact.size||base.size||coreMatches.length||nameMatches.length?0:b.sim-a.sim)||b.specificity-a.specificity||b.codeShade-a.codeShade||Math.max(1,a.plain)-Math.max(1,b.plain)||b.preferenceScore-a.preferenceScore||(exact.size||base.size?b.score-a.score:b.evidenceScore-a.evidenceScore)||b.score-a.score||b.evidenceScore-a.evidenceScore||a.sku.localeCompare(b.sku));
  const candidates=ranked.slice(0,base.size?30:5), best=ranked[0], usable=ranked.filter(c=>!c.differences.length);
  const suggestedSkus=candidates.map(c=>c.sku);
  const displayStatus=(status,method)=>({
    'VERIFIED EXACT MATCH':'EXACT SKU','MANUALLY VERIFIED':'APPROVED',
    'CODE MATCH - REVIEW REQUIRED':'REVIEW CONFLICT','ATTRIBUTE CONFLICT':'REVIEW CONFLICT',
    'MULTIPLE POSSIBLE MATCHES':'REVIEW VARIANT','SUGGESTED SKU - REVIEW REQUIRED':'REVIEW VARIANT',
    'MANUAL REVIEW REQUIRED':'REVIEW NAME MATCH','UNMAPPED':'NO MATCH',
    'HIGH CONFIDENCE MATCH':method==='Unique exact description'?'EXACT NAME MATCH':'EXACT MODEL + VARIANT'
  }[status]||status);
  const result=(status,method,reason='',sku='',score=best?.score||0)=>{
    const primarySuggestedSku=status==='UNMAPPED'?'':sku||best?.sku||'';
    const master=index.items[index.bySku.get(primarySuggestedSku)];
    return {...row,party,status,displayStatus:displayStatus(status,method),method,reason,mappedSku:sku,primarySuggestedSku,score,candidates,suggestedSkus,
      masterBrand:master?brandOf(master.brand,master.name,master.sku,index.rules):'',masterGroup:master?.group||'',colourResolution:colourResolution.colour||''};
  };
  const prior=approved[mappingIdentity(party,row)];
  if(prior){
    const checked=validateItemSelection(row,prior.sku,index);
    if(checked.item&&(checked.valid||(prior.conflictOverride&&prior.reason))&&key(checked.item.name)===key(prior.name)&&key(checked.item.group)===key(prior.group))
      return {...result('MANUALLY VERIFIED','Previously approved mapping','',prior.sku,100),approvedBy:prior.approvedBy,approvedAt:prior.approvedAt,remarks:prior.reason};
  }
  if(legacyPool.length&&!exact.size&&!base.size&&best)
    return {...result('SUGGESTED SKU - REVIEW REQUIRED','Legacy model alias','Confirm legacy model and specifications.',best.sku),displayStatus:'REVIEW MODEL NUMBER'};
  if(nearModels.length&&!exact.size&&!base.size&&!nameMatches.length&&best&&nearModels.some(i=>index.items[i].sku===best.sku))
    return {...result('SUGGESTED SKU - REVIEW REQUIRED','Similar model number','Model prefix differs. Confirm the product and specifications.',best.sku),displayStatus:'REVIEW MODEL NUMBER'};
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
    const finishHints=!!explicitBrand||[...hints].some(h=>finishes.has(h));
    const colourHints=!!sourceAttrs.color||colourResolution.unresolved||coloursOf(hints).length>0;
    const applied=[];
    for(const [hint,alreadySpecified] of [[preferences.finish,finishHints],[preferences.color,colourHints]]){
      if(!hint||alreadySpecified)continue;
      let narrowed=preferred.filter(i=>masterVariants(index.items[i].sku,index.rules).has(hint));
      if(!finishes.has(hint)){
        const plain=narrowed.filter(i=>sameColours(masterVariants(index.items[i].sku,index.rules),[hint]));
        if(plain.length)narrowed=plain;
      }
      if(narrowed.length&&narrowed.length<preferred.length){preferred=narrowed;applied.push(hint);}
    }
    if(preferred.length===1&&applied.length){
      const m=index.items[preferred[0]],diff=candidateDiff(row,m,index.rules);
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
  if(!exact.size&&!base.size&&!supplied.length&&coreMatches.length&&best&&!best.differences.length){
    const compatible=ranked.filter(c=>!c.differences.length&&c.specificity===best.specificity&&c.codeShade===best.codeShade&&coreMatches.includes(index.bySku.get(c.sku)));
    if(compatible.length===1&&sourceAttrs.color&&best.specificity===30)
      return result('HIGH CONFIDENCE MATCH','Unique exact description','',best.sku);
    if(compatible.length)return result('SUGGESTED SKU - REVIEW REQUIRED','Normalized description and attributes','Confirm the suggested variant.'+(best.preferenceScore?' Default preferences used for unspecified attributes.':''),best.sku);
  }
  if(!exact.size&&!base.size&&!supplied.length&&nameMatches.length===1&&best&&!best.differences.length)
    return result('HIGH CONFIDENCE MATCH','Unique exact description','',best.sku);
  if(!exact.size&&!base.size&&!supplied.length&&!nameMatches.length&&specPool.length===1&&best&&!best.differences.length)
    return {...result('HIGH CONFIDENCE MATCH','Unique specification','',best.sku),displayStatus:'EXACT SPECIFICATION'};
  if((exact.size||base.size)&&usable.length>1)return result('MULTIPLE POSSIBLE MATCHES','Code candidates','Confirm the correct variant.');
  if(best?.differences.length&&(exact.size||base.size||nameMatches.length||coreMatches.length))return result('ATTRIBUTE CONFLICT','Code validation',best.differences.join('; '));
  if(best&&best.score>=45)return result('MANUAL REVIEW REQUIRED','Description similarity','Confirm the official SKU.');
  return result('UNMAPPED','No reliable match','No sufficiently supported candidate.');
}
export function approveItem(row,sku,index,{allowConflict=false,reason=''}={}){
  const check=validateItemSelection(row,sku,index);
  if(!check.valid&&!(check.item&&allowConflict&&reason.trim()))throw Error(check.reason);
  return {...row,mappedSku:sku,primarySuggestedSku:sku,status:'MANUALLY VERIFIED',displayStatus:'APPROVED',method:'Manual verification',reason:'',score:100,
    masterBrand:brandOf(check.item.brand,check.item.name,check.item.sku,index.rules),masterGroup:check.item.group,conflictOverride:!check.valid};
}
export function approvalEntry(row,index){
  const m=index.items[index.bySku.get(row.mappedSku)];
  return {identity:mappingIdentity(row.party,row),value:{sku:m.sku,name:m.name,group:m.group}};
}
