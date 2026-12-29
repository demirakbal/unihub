export const LIBRARY_KEY = 'uniHubCoursesV1';
export async function readLibrary() {
  const all = await chrome.storage.local.get(null);
  const library = all[LIBRARY_KEY] ?? { version: 1, courses: [] };
  if (library.version !== 1 || !Array.isArray(library.courses)) throw new Error('Your library needs a newer version of Uni Hub. Nothing was changed.');
  return { ...library, courses: library.courses.map(c => ({ ...c, pinned: typeof all[`pin:${c.courseKey}`] === 'boolean' ? all[`pin:${c.courseKey}`] : c.pinned })) };
}
export const brainKeptKey=key=>'uniHubKeepBrain:'+key;
export async function setPin(key, pinned) {
  if (!/^[1-9][0-9]{0,17}$/.test(key) || typeof pinned !== 'boolean') throw new Error('Invalid course.');
  // Pins are separate from content. Unpinning cannot delete a workspace.
  // A new pin cycle needs a new decision, even if the last one was Keep.
  await navigator.locks.request('uni-hub-pin:'+key,()=>chrome.storage.local.set({
    [`pin:${key}`]: pinned, [brainKeptKey(key)]: false
  }));
}
export async function readWorkspace(key) {
  return (await chrome.storage.local.get(`workspace:${key}`))[`workspace:${key}`] ?? { notes: [] };
}
export async function addNote(key, title, text) {
  await navigator.locks.request(`workspace:${key}`, async () => {
    const workspace = await readWorkspace(key);
    await chrome.storage.local.set({ [`workspace:${key}`]: { ...workspace, notes: [...workspace.notes,
      { id: crypto.randomUUID(), title, text, savedAt: new Date().toISOString() }] } });
  });
}
