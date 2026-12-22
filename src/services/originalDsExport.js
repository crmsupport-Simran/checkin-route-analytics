import * as XLSX from 'xlsx';
import {unzipSync,zipSync,strFromU8,strToU8} from 'fflate';
import {isUnverifiedMapping} from './itemMapping.js';

const norm=v=>String(v??'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'');
const xmlEscape=v=>String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const xmlDecode=v=>String(v).replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi,(_,e)=>
  e[0]==='#'?String.fromCodePoint(e[1].toLowerCase()==='x'?parseInt(e.slice(2),16):Number(e.slice(1))):
    ({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[e]||_));
function attr(tag,name){
  const escaped=name.replace(/[^\w:-]/g,'\\$&');
  const m=tag.match(new RegExp('(?:^|\\s)'+escaped+'\\s*=\\s*(["\'])([\\s\\S]*?)\\1'));
  return m?xmlDecode(m[2]):'';
}
const targetHeaders={alias:'ALIAS','dms-code':'DMSCODE','dms-master-code':'DMSMASTERCODE'};
function locateTarget(book,sheetName,target){
  const expected=targetHeaders[target];
  if(!expected)throw Error('Choose an existing Alias or DMS Code column.');
  const label=target==='alias'?'Alias':target==='dms-master-code'?'DMS Master Code':'DMS Code';
  const sheet=book.Sheets[sheetName];
  if(!sheet)throw Error('The original DS worksheet was not found.');
  const range=sheet['!ref']?XLSX.utils.decode_range(sheet['!ref']):null;
  if(!range)throw Error('The original DS worksheet is empty.');
  const rows=XLSX.utils.sheet_to_json(sheet,{header:1,raw:true,defval:null,blankrows:true,
    range:{s:{r:0,c:0},e:{r:Math.min(99,range.e.r),c:range.e.c}}});
  const names=new Set(['ITEMNAME','ITEMDESCRIPTION','PRODUCTNAME','PRODUCTDESCRIPTION','NAME','DESCRIPTION']);
  for(let r=0;r<rows.length;r++){
    const row=rows[r], aliases=row.map((v,c)=>norm(v)===expected?c:-1).filter(c=>c>=0);
    if(!row.some(v=>names.has(norm(v))))continue;
    if(aliases.length!==1)throw Error(aliases.length?'Multiple '+label+' columns found. The DS export cannot choose safely.':
      'This DS file has no '+label+' column. No columns will be added.');
    return {column:aliases[0],headerRow:r+1};
  }
  throw Error('Could not locate the DS item header and '+label+' column.');
}
function sheetPath(parts,name){
  const workbook=strFromU8(parts['xl/workbook.xml']||new Uint8Array());
  const rels=strFromU8(parts['xl/_rels/workbook.xml.rels']||new Uint8Array());
  const tag=[...workbook.matchAll(/<(?:[\w.-]+:)?sheet\b[^>]*\/?>/g)].find(m=>attr(m[0],'name')===name);
  const id=tag&&(attr(tag[0],'r:id')||attr(tag[0],'id'));
  const rel=[...rels.matchAll(/<(?:[\w.-]+:)?Relationship\b[^>]*\/?>/g)].find(m=>attr(m[0],'Id')===id);
  const target=rel&&attr(rel[0],'Target');
  if(!target||attr(rel[0],'TargetMode')==='External')throw Error('Cannot locate the original worksheet part.');
  const segments=(target.startsWith('/')?target.slice(1):'xl/'+target).split('/');
  const normalized=[];
  for(const s of segments){if(s==='..')normalized.pop();else if(s&&s!=='.')normalized.push(s);}
  const path=normalized.join('/');
  if(!parts[path])throw Error('The original worksheet part is missing.');
  return path;
}
function updateRow(body,number,column,sku,prefix){
  const col=XLSX.utils.encode_col(column), ref=col+number;
  const cellRe=/<((?:[\w.-]+:)?c)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1\s*>)/g;
  const cells=[...body.matchAll(cellRe)];
  const current=cells.find(m=>attr(m[2],'r')===ref);
  const content='<'+prefix+'is><'+prefix+'t>'+xmlEscape(sku)+'</'+prefix+'t></'+prefix+'is>';
  if(current){
    if(/<(?:[\w.-]+:)?f\b/.test(current[3]||''))throw Error('Destination cell '+ref+' contains a formula. Export stopped to preserve it.');
    if(/<(?:[\w.-]+:)?extLst\b/.test(current[3]||''))throw Error('Destination cell '+ref+' contains cell extensions. Export stopped to preserve them.');
    const attrs=current[2].replace(/\s+t\s*=\s*(["'])[\s\S]*?\1/g,'');
    const replacement='<'+current[1]+attrs+' t="inlineStr">'+content+'</'+current[1]+'>';
    return body.slice(0,current.index)+replacement+body.slice(current.index+current[0].length);
  }
  if(cells.some(m=>!attr(m[2],'r')))throw Error('A worksheet cell has no address. Export stopped to preserve the layout.');
  const next=cells.find(m=>{
    const address=attr(m[2],'r'), match=address.match(/^([A-Z]+)\d+$/);
    return match&&XLSX.utils.decode_col(match[1])>column;
  });
  const cell='<'+prefix+'c r="'+ref+'" t="inlineStr">'+content+'</'+prefix+'c>';
  const extension=body.search(/<(?:[\w.-]+:)?extLst\b/);
  const position=next?next.index:extension>=0?extension:body.length;
  return body.slice(0,position)+cell+body.slice(position);
}
function patchWorksheet(xml,updates,column){
  const remaining=new Map(updates);
  const result=xml.replace(/<((?:[\w.-]+:)?row)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1\s*>)/g,(all,tag,attrs,body)=>{
    if(body===undefined)return all;
    const number=Number(attr(attrs,'r')), sku=remaining.get(number);
    if(sku===undefined)return all;
    const prefix=tag.slice(0,-3);
    remaining.delete(number);
    return '<'+tag+attrs+'>'+updateRow(body,number,column,sku,prefix)+'</'+tag+'>';
  });
  if(remaining.size)throw Error('Some source rows were not found in the original worksheet. Export stopped.');
  return result;
}
function csvRecords(input,delimiter){
  const records=[];let row=[],start=0,i=0,quoted=false;
  if(input.charCodeAt(0)===0xfeff){start=1;i=1;}
  while(i<input.length){
    const c=input[i];
    if(quoted){if(c==='"'){if(input[i+1]==='"'){i+=2;continue;}quoted=false;}i++;continue;}
    if(c==='"'&&i===start){quoted=true;i++;continue;}
    if(c===delimiter||c==='\r'||c==='\n'){
      row.push({start,end:i,value:input.slice(start,i).replace(/^"([\s\S]*)"$/,'$1').replace(/""/g,'"')});
      if(c===delimiter){i++;start=i;continue;}
      records.push(row);row=[];i+=c==='\r'&&input[i+1]==='\n'?2:1;start=i;continue;
    }
    i++;
  }
  if(quoted)throw Error('The DS CSV contains an unterminated quoted field.');
  if(start<input.length||row.length){row.push({start,end:i,value:input.slice(start,i).replace(/^"([\s\S]*)"$/,'$1').replace(/""/g,'"')});records.push(row);}
  return records;
}
function patchCsv(bytes,updates,column,headerRow,target){
  let input;
  try{input=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);}
  catch{throw Error('This CSV is not UTF-8. Save a copy as UTF-8 CSV before exporting.');}
  let records;
  for(const delimiter of [',',';','\t']){
    const candidate=csvRecords(input,delimiter);
    if(norm(candidate[headerRow-1]?.[column]?.value)===targetHeaders[target]){records=candidate;break;}
  }
  if(!records)throw Error('Could not verify the original CSV delimiter and destination column.');
  const edits=[];
  for(const [row,sku] of updates){
    const field=records[row-1]?.[column];
    if(!field)throw Error('A CSV row is missing its destination field. Export stopped.');
    const quoted=input[field.start]==='"';
    const value=quoted?'"'+sku.replace(/"/g,'""')+'"':/[",;\t\r\n]/.test(sku)?'"'+sku.replace(/"/g,'""')+'"':sku;
    edits.push({start:field.start,end:field.end,value});
  }
  for(const e of edits.sort((a,b)=>b.start-a.start))input=input.slice(0,e.start)+e.value+input.slice(e.end);
  return new TextEncoder().encode(input);
}
export function exportOriginalDs(buffer,party,index,fileName,target='alias',approvedOnly=false){
  const bytes=new Uint8Array(buffer);
  const isZip=bytes[0]===0x50&&bytes[1]===0x4b;
  const isOle=bytes[0]===0xd0&&bytes[1]===0xcf;
  if(isOle)throw Error('Legacy binary XLS cannot be safely patched here. Save a copy as XLSX in Excel, then upload that DS copy.');
  if(!isZip&&!/\.csv$/i.test(fileName))throw Error('Unsupported DS format. Use an XLSX workbook or UTF-8 CSV with an Alias column.');
  const book=XLSX.read(bytes,{type:'array'});
  const {column,headerRow}=locateTarget(book,party.sheetName,target);
  const updates=new Map();
  for(const row of party.rows){
    if(isUnverifiedMapping(row)||(approvedOnly&&row.status!=='MANUALLY VERIFIED'))continue;
    if(!index.bySku.has(row.mappedSku))throw Error('A mapped SKU is missing from the current Item Master.');
    if(row.sourceRow<=headerRow||updates.has(row.sourceRow))throw Error('Invalid or duplicate DS source row.');
    updates.set(row.sourceRow,row.mappedSku);
  }
  if(!updates.size)throw Error('No verified aliases are available to export. Review and confirm mappings first.');
  if(!isZip)return patchCsv(bytes,updates,column,headerRow,target);
  const parts=unzipSync(bytes);
  if(Object.keys(parts).some(p=>/^_xmlsignatures\//i.test(p)))throw Error('This workbook is digitally signed. Editing would invalidate its signature.');
  const path=sheetPath(parts,party.sheetName);
  const xml=strFromU8(parts[path]);
  parts[path]=strToU8(patchWorksheet(xml,updates,column));
  return zipSync(parts,{level:6});
}
export function downloadOriginalDs(bytes,fileName){
  const blob=new Blob([bytes],{type:/\.csv$/i.test(fileName)?'text/csv':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  const url=URL.createObjectURL(blob), a=document.createElement('a');
  a.href=url;a.download=fileName;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
