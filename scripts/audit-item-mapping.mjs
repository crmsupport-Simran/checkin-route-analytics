import {readFileSync} from 'node:fs';
import {parseItemMaster,parsePartyItems,buildItemIndex,matchItem} from '../src/services/itemMapping.js';
const args=process.argv.slice(2);
if(args.length<2){
  console.error('Usage: node scripts/audit-item-mapping.mjs master.xlsx report.xlsx [report.xlsx ...]');
  process.exit(1);
}
const index=buildItemIndex(parseItemMaster(readFileSync(args[0])));
for(const file of args.slice(1)){
  const parsed=parsePartyItems(readFileSync(file)),counts={};
  const historical=/mapping/i.test(file.split(/[\\/]/).at(-1))||parsed.headers.some(h=>/^(Import Decision|Match Status|Mapping Status)$/i.test(h));
  for(const source of parsed.rows){
    const row=historical?{...source,sku:'',alias:''}:source;
    const result=matchItem(row,index,file);
    counts[result.displayStatus]=(counts[result.displayStatus]||0)+1;
  }
  console.log(JSON.stringify({file,rows:parsed.rows.length,historical,counts,accuracy:'Not measured without independently verified labels'}));
}
