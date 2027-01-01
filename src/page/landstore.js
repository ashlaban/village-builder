// @sys page/landstore: the land last raised, kept whole on the device, so that a game gone back to does not wait for it to be made again
// ======== the land kept (1 Jan 2027) ========
// A phone throws the page away behind another app, whatever memory it holds, and half the wait on return was the land raised again from its
// seed. The land as the generator made it, before a game is laid on it, is kept in a database of its own (some 14 MB for a medium map):
// one land, the last. It is read only by a build whose generator is the same to the letter (LAND_CODE, from build.js), on the same seed and
// options; else the land is raised as before and kept in its place. Nothing depends on it: without storage it is always raised.
const LAND_CODE = '__LAND_ID__',
  LAND_WAIT = 3000; // ms to wait for the database: a browser may leave it without an answer
let landDb = null;
const openLands = () =>
  new Promise((res, rej) => {
    const r = indexedDB.open('village-builder-land', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('lands');
    r.onsuccess = () => res((landDb = r.result));
    r.onerror = () => rej(r.error);
    setTimeout(() => rej(new Error('no answer')), LAND_WAIT);
  });
// What a land is known by. A save tells its latitude only as it is laid on the land, so without one it is the generator's own, 59.
const landKey = (seed, opt) => `${LAND_CODE} ${seed} ${JSON.stringify({ ...opt, lat: opt.lat ?? 59 })}`;
/** @returns {Promise<any>} the world as generated, or null */
async function keptLand(key) {
  try {
    const d = landDb || (await openLands());
    return await new Promise((res) => {
      const q = d.transaction('lands').objectStore('lands').get('last');
      q.onsuccess = () => res(q.result && q.result.key === key ? q.result.world : null);
      q.onerror = () => res(null);
      setTimeout(() => res(null), LAND_WAIT);
    });
  } catch (e) {
    return null;
  }
}
// The copy is taken before this returns, so the world may be changed at once.
function keepLand(key, world) {
  try {
    if (landDb) landDb.transaction('lands', 'readwrite').objectStore('lands').put({ key, world }, 'last');
  } catch (e) {
    console.warn('The land could not be kept', e);
  }
}
