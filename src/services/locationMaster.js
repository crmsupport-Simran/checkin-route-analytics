const DB_NAME = 'checkin-location-master';
const STORE = 'imports';
const SOURCE_URL = `${import.meta.env.BASE_URL}location-master-source.csv.gz`;
const idb = () => new Promise((resolve, reject) => {
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
  request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
});
export async function getSavedLocationImport() {
  try { const db = await idb(); return await new Promise((resolve, reject) => { const r = db.transaction(STORE).objectStore(STORE).get('user-import'); r.onsuccess = () => resolve(r.result?.records || []); r.onerror = () => reject(r.error); }); } catch { return []; }
}
export async function saveLocationImport(records) {
  const db = await idb();
  const previous = await new Promise((resolve, reject) => { const r = db.transaction(STORE).objectStore(STORE).get('user-import'); r.onsuccess = () => resolve(r.result?.records || []); r.onerror = () => reject(r.error); });
  const signature = (row) => JSON.stringify(Object.fromEntries(Object.entries(row).filter(([field]) => !['id', 'location_id', 'sourceIndex'].includes(field)).sort(([a], [b]) => a.localeCompare(b))));
  const merged = new Map(previous.map((row) => [signature(row), row])); for (const row of records) merged.set(signature(row), row);
  return new Promise((resolve, reject) => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put({ id: 'user-import', records: [...merged.values()], savedAt: new Date().toISOString() }); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
}
export async function loadBundledLocations(onProgress = () => {}) {
  const response = await fetch(SOURCE_URL);
  if (!response.ok) throw new Error('The bundled Indian PIN directory could not be loaded. Refresh the page or check the site deployment.');
  onProgress('Downloading the bundled directory…');
  return runWorker({ kind: 'bundled', buffer: await response.arrayBuffer() }, onProgress);
}
export async function parseLocationFile(file, onProgress = () => {}) {
  onProgress('Reading imported file…');
  let request;
  if (/\.json$/i.test(file.name)) {
    request = { kind: 'json', buffer: await file.arrayBuffer() };
  } else {
    request = { kind: 'file', buffer: await file.arrayBuffer() };
  }
  return runWorker(request, onProgress);
}
function runWorker(payload, onProgress) { return new Promise((resolve, reject) => {
  const worker = new Worker(new URL('./locationWorker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => { if (data.error) { worker.terminate(); reject(new Error(data.error)); } else if (data.result) { worker.terminate(); resolve(data.result); } else if (data.progress) onProgress(data.progress); };
  worker.onerror = () => { worker.terminate(); reject(new Error('The location file could not be processed.')); };
  try { worker.postMessage(payload, payload.buffer ? [payload.buffer] : []); } catch (error) { worker.terminate(); reject(error); }
}); }
export function locationStats(records) {
  const uniquePins = new Map(); const states = new Set(); const districts = new Set(); const cities = new Set(); const talukas = new Set();
  const pinLocations = new Map(); let invalidPins = 0; let incompleteRows = 0; let duplicateRows = 0; const seen = new Set();
  for (const row of records) {
    const signature = JSON.stringify(Object.fromEntries(Object.entries(row).filter(([field]) => !['id', 'location_id', 'sourceIndex'].includes(field)).sort(([a], [b]) => a.localeCompare(b))));
    if (seen.has(signature)) duplicateRows++; else seen.add(signature);
    if (/^\d{6}$/.test(row.pincode)) {
      if (!uniquePins.has(row.pincode)) uniquePins.set(row.pincode, row);
      const set = pinLocations.get(row.pincode) || new Set(); set.add(`${row.state}|${row.district}|${row.taluka}|${row.city}`); pinLocations.set(row.pincode, set);
    } else invalidPins++;
    if (row.state && row.state.toUpperCase() !== 'NULL') states.add(row.state);
    if (row.district) districts.add(row.district); if (row.city) cities.add(row.city); if (row.taluka) talukas.add(row.taluka);
    if (!row.state || row.state.toUpperCase() === 'NULL' || !row.district || !row.city || !row.taluka) incompleteRows++;
  }
  return { uniquePins: uniquePins.size, states: states.size, districts: districts.size, cities: cities.size, talukas: talukas.size,
    records: records.length, invalidPins, incompleteRows, duplicateRows, ambiguousPins: [...pinLocations.values()].filter((set) => set.size > 1).length,
    uniquePinRecords: [...uniquePins.values()] };
}
export function toLocationCsv(records) {
  const fields = [['Country', 'country'], ['State', 'state'], ['District', 'district'], ['City', 'city'], ['Taluka', 'taluka'], ['Pincode', 'pincode']];
  const headers = fields.map(([label]) => label);
  return [headers.join(','), ...records.map((row) => fields.map(([, key]) => `"${String(row[key] ?? '').replaceAll('"', '""')}"`).join(','))].join('\r\n');
}
