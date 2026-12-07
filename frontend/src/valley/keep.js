// What the valley keeps in the browser (IndexedDB) between visits: the numbers the workers work
// out (the same every time for a given version of the valley) and a picture of its first frame
// for each window size, shown at once on the next visit while the 3D starts.
// Change VERSION when the shape or the look of the valley changes.
const VERSION = 1;

function store(mode, use) {
  return new Promise((done, fail) => {
    const open = indexedDB.open("aio-valley", VERSION);
    open.onupgradeneeded = () => { const db = open.result; for (const name of [...db.objectStoreNames]) db.deleteObjectStore(name); db.createObjectStore("kept"); };
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const db = open.result, tx = db.transaction("kept", mode), req = use(tx.objectStore("kept"));
      tx.oncomplete = () => { db.close(); done(req.result); };
      tx.onerror = tx.onabort = () => { db.close(); fail(tx.error); };
    };
  });
}
export const kept = (key) => store("readonly", (s) => s.get(key)).catch(() => undefined);
export const keep = (key, value) => store("readwrite", (s) => s.put(value, key)).catch(() => {});
export const posterKey = (w, h) => `poster-${w}x${h}`;
