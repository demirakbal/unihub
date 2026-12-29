import {citationAnchor} from './tutor-core.js';
const labels = { document: 'Course topic', criteria: 'Assessment rules', assignment: 'Assignment', announcement: 'Announcement' };
function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}
function excerpt(version) {
  const section = node('section', undefined, 'source-excerpt');
  section.id=citationAnchor(version.id,-1);
  section.append(node('p', version.text, 'source-text'));
  const date = new Date(version.retrievedAt).toLocaleString();
  section.append(node('small', `Selected excerpt · Collected ${date}`));
  if (version.savedAt) section.append(node('small', ` · Saved ${new Date(version.savedAt).toLocaleString()}`));
  const link = node('a', 'View source in Brightspace ↗');
  link.href = version.url;
  link.target = '_blank';
  link.rel = 'noreferrer';
  section.append(link);
  return section;
}
export function renderSources(target, record, query = '') {
  target.replaceChildren();
  const term = query.trim().toLocaleLowerCase();
  const items = record.items.filter(item => item.versions.some(version =>
    `${version.title} ${version.text}`.toLocaleLowerCase().includes(term)));
  if (!items.length) {
    target.append(node('p', term ? 'No saved excerpts match your search.'
      : 'No course sources saved yet. Open a Brightspace topic, announcement or assignment, select useful text, then choose “Review selected text” in the Uni Hub extension.', 'empty'));
    return;
  }
  for (const item of [...items].reverse()) {
    const latest = item.versions[item.versions.length - 1];
    const article = node('article', undefined, 'note source-card');
    article.append(node('span', `${labels[latest.kind]} · ${item.versions.length} saved ${item.versions.length === 1 ? 'excerpt' : 'versions'}`, 'badge'));
    article.append(node('h3', latest.title));
    const detail = node('details');
    detail.append(node('summary', 'Read latest saved excerpt'), excerpt(latest));
    article.append(detail);
    if (item.versions.length > 1) {
      const history = node('details');
      history.append(node('summary', `Earlier excerpts (${item.versions.length - 1})`));
      history.append(node('p', 'Each version preserves the text selected at that time. A different selection does not necessarily mean Brightspace changed.'));
      for (const version of item.versions.slice(0, -1).reverse()) history.append(excerpt(version));
      article.append(history);
    }
    target.append(article);
  }
}
