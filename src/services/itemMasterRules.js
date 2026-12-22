export const DEFAULT_MAPPING_RULES = {
  brands: { PEARL: 'PL', SPARSH: 'SP', ELEGANT: 'EL' },
  colours: { WH:'WH', WHITE:'WH', BLU:'BLU', BLUE:'BLU', IV:'IV', IVORY:'IV', GD:'GLD', GL:'GLD', GLD:'GLD', GOLD:'GLD',
    CH:'CH', CHR:'CH', CHROME:'CH', BK:'BLK', BLK:'BLK', BLACK:'BLK', GRAY:'GRY', GREY:'GRY', GRY:'GRY',
    PINK:'PNK', PK:'PNK', PNK:'PNK', YELLOW:'YEL', YE:'YEL', YEL:'YEL', PUR:'PRP', PURPLE:'PRP', PRP:'PRP', GRN:'GRN', GREEN:'GRN', LW:'LW', DW:'DW', MGT:'MGT', MAGENTA:'MGT', AB:'AB', ORG:'ORG', ORANGE:'ORG', SAF:'SAF', SAFFRON:'SAF', RED:'RED', COPPER:'COPPER', SILVER:'SILVER', BEIGE:'BEIGE', BROWN:'BROWN', BRONZE:'BRONZE' },
  words: { BIBCOCK:'BIB COCK', 'L/BODY':'LONG BODY', 'A/COCK':'ANGLE COCK', 'S/C':'STOP COCK',
    'C/S/C':'CONCEALED STOP COCK', 'W/MIXTURE':'WALL MIXER', 'TWO WAY':'2 IN 1', 'S/L':'SINGLE LEVER' },
  legacyModels: {},
  weights: { model:40, name:25, brand:15, colour:10, specification:10 }
};
export const skuKey = value => String(value ?? '').trim().toUpperCase().replace(/\s+/g,' ');
export function validateRules(rules) {
  if (!rules || typeof rules !== 'object') throw Error('Invalid mapping rules.');
  const out = {};
  for (const field of ['brands','colours','words','legacyModels']) {
    const entries=rules[field];
    if (!entries || typeof entries !== 'object' || Array.isArray(entries) || Object.keys(entries).length>500) throw Error('Invalid dictionary: '+field);
    out[field]={};
    for (const [from,to] of Object.entries({...DEFAULT_MAPPING_RULES[field],...entries})) {
      if (!skuKey(from)||typeof to!=='string'||!skuKey(to)||from.length>100||to.length>100) throw Error('Invalid entry in '+field);
      out[field][skuKey(from)]=skuKey(to);
    }
  }
  out.weights={};
  for (const key of ['model','name','brand','colour','specification']) {
    const n=Number(rules.weights?.[key]);
    if (!Number.isFinite(n)||n<0||n>100) throw Error('Invalid weight: '+key);
    out.weights[key]=n;
  }
  if (!Object.values(out.weights).some(Boolean)) throw Error('At least one weight must be positive.');
  return out;
}
export function validateMaster(items) {
  if (!Array.isArray(items)||!items.length||items.length>200000) throw Error('Master must contain 1–200,000 items.');
  const seen=new Set();
  return items.map((item,i)=>{
    const sku=String(item.sku??'').trim(),name=String(item.name??'').trim(),key=skuKey(sku);
    if (!sku||!name||sku.length>200||name.length>1000) throw Error('Invalid master item at row '+(i+1));
    if (seen.has(key)) throw Error('Duplicate master SKU: '+sku);
    seen.add(key);
    return Object.fromEntries(['sku','name','crm','busyName','brand','group','segment','color','baseUnit','alternateUnit','division','conversion'].map(k=>[k,String(({...item,sku,name})[k]??'').trim()]));
  });
}
export function mergeMaster(current, incoming, mode) {
  const fresh=validateMaster(incoming);
  if (mode==='replace') return fresh;
  if (mode!=='update') throw Error('Choose replace or update.');
  const result=new Map((current||[]).map(item=>[skuKey(item.sku),item]));
  for (const item of fresh) result.set(skuKey(item.sku),item);
  return [...result.values()];
}
export function masterChanges(previous, next) {
  const old=new Map((previous||[]).map(i=>[skuKey(i.sku),JSON.stringify(i)]));
  let added=0,changed=0;
  for(const item of next){const key=skuKey(item.sku);if(!old.has(key))added++;else if(old.get(key)!==JSON.stringify(item))changed++;old.delete(key);}
  return {added,changed,removed:old.size};
}
export function validateApproval(entry, items, version) {
  if(!entry||typeof entry.identity!=='string'||entry.identity.length>3000||!entry.identity||entry.version!==version)throw Error('Approval must refer to the active master version.');
  const item=items.find(i=>i.sku===entry.sku);
  if(!item)throw Error('Approved SKU is missing from the active master.');
  return {identity:entry.identity,sku:item.sku,name:item.name,group:item.group,version,
    conflictOverride:entry.conflictOverride===true&&!!String(entry.reason||'').trim(),
    reason:String(entry.reason||'').slice(0,1000),distributor:String(entry.distributor||'').slice(0,200),
    originalName:String(entry.originalName||'').slice(0,1000),originalAlias:String(entry.originalAlias||'').slice(0,1000),
    normalizedName:String(entry.normalizedName||'').slice(0,1000)};
}
