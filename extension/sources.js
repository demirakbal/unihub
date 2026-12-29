// Separate storage keeps existing workspaces, notes and migration data intact.
const PREFIX = 'sources:';
const COURSE = /^[1-9][0-9]{0,17}$/;
export function validateExcerpt(value) {
  if (!value || !COURSE.test(value.courseKey) ||
      !['announcement', 'assignment', 'criteria', 'document'].includes(value.kind) ||
      typeof value.title !== 'string' || !value.title.trim() || value.title.length > 500 ||
      typeof value.text !== 'string' || !value.text.trim() || value.text.length > 60000 ||
      typeof value.retrievedAt !== 'string' || !Number.isFinite(Date.parse(value.retrievedAt))) {
    throw new Error('Select some course text on a supported Brightspace page, then review it again.');
  }
  const url = new URL(value.url);
  let key;
  const topic = url.pathname.match(/^\/d2l\/le\/lessons\/([1-9][0-9]{0,17})\/topics\/([0-9]+)$/);
  const news = url.pathname.match(/^\/d2l\/le\/news\/([1-9][0-9]{0,17})\/([0-9]+)\/view$/);
  const assignmentPaths = ['/d2l/lms/dropbox/user/folder_submit_files.d2l', '/d2l/lms/dropbox/user/folder_user_view_feedback.d2l'];
  if (topic && topic[1] === value.courseKey && ['criteria', 'document'].includes(value.kind) && !url.search) key = `topic:${topic[2]}`;
  if (news && news[1] === value.courseKey && value.kind === 'announcement' && !url.search) key = `news:${news[2]}`;
  if (value.kind === 'assignment' && assignmentPaths.includes(url.pathname) &&
      url.searchParams.get('ou') === value.courseKey && /^\d+$/.test(url.searchParams.get('db') || '') &&
      [...url.searchParams.keys()].every(k => ['ou', 'db'].includes(k))) key = `dropbox:${url.searchParams.get('db')}`;
  if (url.origin !== 'https://brightspace.rug.nl' || url.username || url.password || url.hash || !key || key !== value.sourceKey) {
    throw new Error('This source could not be matched to its course. Nothing was saved.');
  }
  return { courseKey: value.courseKey, sourceKey: key, kind: value.kind,
    title: value.title.trim(), text: value.text.trim(), url: url.href,
    retrievedAt: value.retrievedAt, coverage: 'selected-excerpt' };
}
export async function readSources(courseKey) {
  if (!COURSE.test(courseKey)) throw new Error('Invalid course.');
  const key = PREFIX + courseKey;
  const record = (await chrome.storage.local.get(key))[key] ?? { version: 1, items: [] };
  if (record.version !== 1 || !Array.isArray(record.items)) throw new Error('Saved sources need a newer Uni Hub version. Nothing was changed.');
  for (const item of record.items) {
    if (!item || !Array.isArray(item.versions) || !item.versions.length) throw new Error('Saved source history could not be read. Nothing was changed.');
    for (const version of item.versions) {
      validateExcerpt(version);
      if (version.courseKey !== courseKey || version.sourceKey !== item.sourceKey) throw new Error('Saved source history could not be matched. Nothing was changed.');
    }
  }
  return record;
}
export function excerptState(record, excerpt) {
  const item = record.items.find(item => item.sourceKey === excerpt.sourceKey);
  if (item?.versions.some(version => version.text === excerpt.text)) return 'unchanged';
  return item ? 'different' : 'new';
}
export async function saveExcerpt(value) {
  const excerpt = validateExcerpt(value);
  return navigator.locks.request(PREFIX + excerpt.courseKey, async () => {
    const record = await readSources(excerpt.courseKey);
    const state = excerptState(record, excerpt);
    if (state === 'unchanged') return state;
    const version = { ...excerpt, id: crypto.randomUUID(), savedAt: new Date().toISOString() };
    const existing = record.items.find(item => item.sourceKey === excerpt.sourceKey);
    const items = existing
      ? record.items.map(item => item === existing ? { ...item, versions: [...item.versions, version] } : item)
      : [...record.items, { sourceKey: excerpt.sourceKey, versions: [version] }];
    await chrome.storage.local.set({ [PREFIX + excerpt.courseKey]: { ...record, items } });
    return state;
  });
}
