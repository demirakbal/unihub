import { captureSelection } from './adapter.js';
import { readLibrary } from './library.js';
import { readSources, validateExcerpt, excerptState, saveExcerpt } from './sources.js';

const $ = id => document.getElementById(id);
let preview = null;
let busy = false;
const say = (message, error = false) => {
  $('collection-status').textContent = message;
  $('collection-status').dataset.error = String(error);
};
function clearPreview() {
  preview = null;
  $('source-preview').hidden = true;
  $('excerpt-text').textContent = '';
  $('save-excerpt').disabled = true;
  $('discard-excerpt').textContent = 'Discard preview';
}
$('source-kind').addEventListener('change', clearPreview);
$('discard-excerpt').addEventListener('click', () => {
  clearPreview();
  say('Preview closed. Your saved information is unchanged.');
  $('review-excerpt').focus();
});
$('review-excerpt').addEventListener('click', async () => {
  if (busy) return;
  busy = true;
  clearPreview();
  $('review-excerpt').disabled = true;
  $('source-kind').disabled = true;
  say('Reading only the text you selected…');
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !tab.url?.startsWith('https://brightspace.rug.nl/')) throw new Error('Open a Brightspace course page and select the text you want to keep first.');
    const result = (await chrome.scripting.executeScript({ target: { tabId: tab.id }, world: 'ISOLATED',
      func: captureSelection, args: [$('source-kind').value, false] }))[0]?.result;
    if (!result || result.error) throw new Error(result?.error === 'AUTH_REQUIRED'
      ? 'Sign in to Brightspace, open the course page and select its text again.'
      : 'This page or selection is not supported. Use a lesson topic, individual announcement, or assignment page. Embedded document text is not supported yet.');
    const excerpt = validateExcerpt(result);
    const library = await readLibrary();
    const course = library.courses.find(course => course.courseKey === excerpt.courseKey);
    if (!course) throw new Error('Find your courses first so this page can be matched to your library. Nothing was saved.');
    const record = await readSources(excerpt.courseKey);
    const state = excerptState(record, excerpt);
    $('excerpt-course').textContent = course.name;
    $('excerpt-title').textContent = excerpt.title;
    $('excerpt-text').textContent = excerpt.text;
    $('excerpt-source').href = excerpt.url;
    $('excerpt-time').textContent = `Collected ${new Date(excerpt.retrievedAt).toLocaleString()}`;
    $('excerpt-state').textContent = state === 'unchanged' ? 'Already saved · identical text'
      : state === 'different' ? 'Different selection · previous excerpts will be kept' : 'Not saved yet';
    $('save-excerpt').textContent = state === 'different' ? 'Save as another version' : 'Save this excerpt';
    $('save-excerpt').disabled = state === 'unchanged';
    preview = excerpt;
    $('source-preview').hidden = false;
    say(state === 'unchanged' ? 'This exact text is already saved. No duplicate is needed.' : 'Review the course and text below. Save only if you want to keep it.');
  } catch (error) {
    say(error.message || 'Could not read this selection. Reopen the page and try again.', true);
  } finally {
    busy = false;
    $('review-excerpt').disabled = false;
    $('source-kind').disabled = false;
  }
});
$('save-excerpt').addEventListener('click', async () => {
  if (!preview || busy) return;
  busy = true;
  for (const id of ['save-excerpt', 'discard-excerpt', 'review-excerpt', 'source-kind']) $(id).disabled = true;
  try {
    const result = await saveExcerpt(preview);
    $('excerpt-state').textContent = 'Saved on this device';
    $('discard-excerpt').textContent = 'Close preview';
    say(result === 'unchanged' ? 'This text is already saved. No duplicate was added.' : 'Excerpt saved in this course’s workspace. Earlier versions and notes were kept.');
    preview = null;
  } catch {
    say('Could not save this excerpt. Your preview is still here; try again. If storage is full, keep a copy before closing this popup.', true);
  } finally {
    busy = false;
    for (const id of ['discard-excerpt', 'review-excerpt', 'source-kind']) $(id).disabled = false;
    $('save-excerpt').disabled = !preview;
  }
});
