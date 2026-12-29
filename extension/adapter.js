// Runs only after a popup click, in the active tab's isolated world.
// No page clicks, form submissions, cookie access or internal API requests.
export function captureSelection(kind, includeFiles = true) {
  const here = new URL(location.href);
  if (here.origin !== "https://brightspace.rug.nl" ||
      /login|auth|logout/i.test(here.pathname) || document.querySelector('input[type="password"]')) {
    return { error: "AUTH_REQUIRED" };
  }
  const selection = window.getSelection();
  const text = selection?.toString().trim() || "";
  if (text.length > 60000) return { error: "PARSE_FAILED" };
  let source = new URL(here.href);
  let sourceKey;
  let courseKey;
  let title = document.title;
  const news = here.pathname.match(/^\/d2l\/le\/news\/([1-9][0-9]{0,17})\/([0-9]+)\/view$/);
  const topic = here.pathname.match(/^\/d2l\/le\/lessons\/([1-9][0-9]{0,17})\/topics\/([0-9]+)$/);
  if (kind === "announcement" && news) {
    courseKey = news[1];
    sourceKey = `news:${news[2]}`;
    source.search = "";
  } else if (kind === "assignment") {
    const allowed = new Set(["/d2l/lms/dropbox/user/folder_submit_files.d2l",
      "/d2l/lms/dropbox/user/folder_user_view_feedback.d2l"]);
    courseKey = here.searchParams.get("ou");
    if (!/^[1-9][0-9]{0,17}$/.test(courseKey || "") ||
        (!allowed.has(here.pathname) && !["/d2l/lms/dropbox/user/folders_list.d2l",
          "/d2l/lms/dropbox/dropbox.d2l"].includes(here.pathname))) return { error: "UNSUPPORTED_TYPE" };
    const isAssignment = u => u.origin === here.origin && allowed.has(u.pathname) &&
      u.searchParams.get("ou") === courseKey && /^\d+$/.test(u.searchParams.get("db") || "");
    if (!isAssignment(source)) {
      // A selected list row may expose a stable folder ID without opening submission UI.
      const element = selection?.anchorNode?.nodeType === Node.ELEMENT_NODE
        ? selection.anchorNode : selection?.anchorNode?.parentElement;
      const row = element?.closest('tr, [role="row"]');
      if (!row || !selection?.focusNode || !row.contains(selection.focusNode)) return { error: "PARSE_FAILED" };
      const links = [...row.querySelectorAll("a[href]")].filter(a => {
        try { return isAssignment(new URL(a.href)); } catch { return false; }
      });
      const ids = new Set(links.map(a => new URL(a.href).searchParams.get("db")));
      if (ids.size !== 1) return { error: "PARSE_FAILED" };
      source = new URL(links[0].href);
      title = links[0].innerText.trim() || title;
    }
    sourceKey = `dropbox:${source.searchParams.get("db")}`;
    const db = source.searchParams.get("db");
    source.search = new URLSearchParams({ ou: courseKey, db }).toString();
  } else if (["criteria", "document"].includes(kind) && topic) {
    courseKey = topic[1];
    sourceKey = `topic:${topic[2]}`;
    source.search = "";
  } else {
    return { error: "UNSUPPORTED_TYPE" };
  }
  source.hash = "";
  // Inspect open shadow roots for ordinary file links; never inspect login frames.
  const anchors = [];
  function visit(root) {
    anchors.push(...root.querySelectorAll("a[href]"));
    for (const element of root.querySelectorAll("*")) {
      if (element.shadowRoot) visit(element.shadowRoot);
    }
  }
  if (includeFiles && ["criteria", "document"].includes(kind)) visit(document);
  const files = [...new Set(anchors.map(a => a.href).filter(href => {
    try {
      const u = new URL(href);
      return u.origin === here.origin && new RegExp(`^/content/enforced/${courseKey}[-/]`).test(u.pathname) &&
        !u.search && !u.hash && !u.pathname.includes("..") && !/%2e/i.test(u.pathname);
    } catch { return false; }
  }))].slice(0, 100);
  return { kind, courseKey, sourceKey, url: source.href,
    retrievedAt: new Date().toISOString(), title: title.slice(0, 500), text,
    coverage: "partial", errors: [], assignment: null, parentKey: null,
    document: null, files, pageUrl: here.href };
}

export async function readOriginal(fileUrl, expectedPage, courseKey) {
  // The popup can only ask for a link still present on the reviewed source page.
  if (location.href !== expectedPage || location.origin !== "https://brightspace.rug.nl" ||
      document.querySelector('input[type="password"]')) return { error: "AUTH_REQUIRED" };
  const u = new URL(fileUrl);
  const topic = location.pathname.match(/^\/d2l\/le\/lessons\/([1-9][0-9]{0,17})\/topics\/[0-9]+$/);
  if (!topic || topic[1] !== courseKey) return { error: "FORBIDDEN" };
  if (u.origin !== location.origin || !new RegExp(`^/content/enforced/${courseKey}[-/]`).test(u.pathname) ||
      u.search || u.hash || u.pathname.includes("..") || /%2e/i.test(u.pathname)) return { error: "FORBIDDEN" };
  let found = false;
  function visit(root) {
    if ([...root.querySelectorAll("a[href]")].some(a => a.href === fileUrl)) found = true;
    for (const e of root.querySelectorAll("*")) if (e.shadowRoot) visit(e.shadowRoot);
  }
  visit(document);
  if (!found) return { error: "DOCUMENT_UNAVAILABLE" };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(fileUrl, { method: "GET", credentials: "same-origin",
      redirect: "error", cache: "no-store", signal: controller.signal });
    if (!response.ok) return { error: response.status === 401 ? "AUTH_REQUIRED" :
      response.status === 403 ? "FORBIDDEN" : response.status === 429 ? "RATE_LIMITED" : "DOCUMENT_UNAVAILABLE" };
    if (response.headers.get("content-type")?.split(";")[0].trim() !== "application/pdf")
      return { error: "UNSUPPORTED_TYPE" };
    const limit = 12 * 1024 * 1024;
    if (Number(response.headers.get("content-length")) > limit || !response.body)
      return { error: "UNSUPPORTED_TYPE" };
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) { await reader.cancel(); return { error: "UNSUPPORTED_TYPE" }; }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-" ||
        !new TextDecoder().decode(bytes.slice(-2048)).includes("%%EOF")) return { error: "PARSE_FAILED" };
    let binary = "";
    for (let i = 0; i < bytes.length; i += 8192)
      binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return { document: { url: fileUrl, bytesBase64: btoa(binary), mime: "application/pdf" } };
  } catch {
    return { error: "DOCUMENT_UNAVAILABLE" };
  } finally { clearTimeout(timeout); }
}

export function discoverCourses() {
  const here = new URL(location.href);
  if (here.origin !== "https://brightspace.rug.nl" || document.querySelector('input[type="password"]'))
    return { error: "AUTH_REQUIRED" };
  if (!/^\/d2l\/home(?:\/[1-9][0-9]{0,17})?\/?$/.test(here.pathname))
    return { error: "UNSUPPORTED_TYPE" };
  const courses = new Map();
  function visit(root) {
    for (const anchor of root.querySelectorAll("a[href]")) {
      if (!anchor.getClientRects().length || getComputedStyle(anchor).visibility === "hidden") continue;
      let url;
      try { url = new URL(anchor.href); } catch { continue; }
      const match = url.pathname.match(/^\/d2l\/home\/([1-9][0-9]{0,17})\/?$/);
      if (url.origin !== here.origin || !match) continue;
      const courseKey = match[1];
      const label = (anchor.getAttribute("aria-label") || anchor.getAttribute("title") || anchor.innerText || "").trim();
      const name = label && !/^(home|course home|open course)$/i.test(label)
        ? label.slice(0, 500) : `Course ${courseKey}`;
      if (!courses.has(courseKey) || name !== `Course ${courseKey}`)
        courses.set(courseKey, { courseKey, name, url: `${here.origin}/d2l/home/${courseKey}` });
    }
    for (const element of root.querySelectorAll("*")) if (element.shadowRoot) visit(element.shadowRoot);
  }
  visit(document);
  const found = [...courses.values()].slice(0, 500);
  return { courses: found, pageUrl: here.origin + here.pathname,
    retrievedAt: new Date().toISOString(), coverage: found.length ? "partial" : "blocked",
    errors: found.length ? [] : ["PARSE_FAILED"] };
}

// One read-only page per popup request. Closing the popup prevents further pages.
// Contract: https://docs.valence.desire2learn.com/res/enroll.html
export async function discoverEnrollmentPage(bookmark = '') {
  if (location.origin !== 'https://brightspace.rug.nl' || document.querySelector('input[type="password"]'))
    return { error: 'AUTH_REQUIRED' };
  if (typeof bookmark !== 'string' || bookmark.length > 500) return { error: 'INVALID_PAGE' };
  const url = new URL('/d2l/api/lp/1.49/enrollments/myenrollments/', location.origin);
  url.searchParams.set('orgUnitTypeId', '3');
  url.searchParams.set('canAccess', 'true');
  if (bookmark) url.searchParams.set('bookmark', bookmark);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(url.href, { method: 'GET', credentials: 'same-origin',
      redirect: 'error', cache: 'no-store', signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!response.ok) return { error: response.status === 429 ? 'RATE_LIMITED' :
      [401,403].includes(response.status) ? 'AUTH_REQUIRED' : 'LIST_UNAVAILABLE' };
    if (!response.headers.get('content-type')?.includes('application/json')) return { error: 'AUTH_REQUIRED' };
    const data = await response.json();
    if (!Array.isArray(data.Items) || data.Items.length > 1000 || typeof data.PagingInfo?.HasMoreItems !== 'boolean')
      return { error: 'INVALID_PAGE' };
    const courses = [];
    for (const item of data.Items) {
      const org = item?.OrgUnit;
      const key = String(org?.Id ?? '');
      if (!/^[1-9][0-9]{0,17}$/.test(key) || typeof org?.Name !== 'string' || !org.Name.trim() ||
          typeof item.Access?.CanAccess !== 'boolean') return { error: 'INVALID_PAGE' };
      if (item.Access.CanAccess) courses.push({ courseKey: key, name: org.Name.trim().slice(0,500),
        url: `${location.origin}/d2l/home/${key}`, pinned: false });
    }
    const more = data.PagingInfo.HasMoreItems;
    const next = String(data.PagingInfo.Bookmark ?? '');
    if (more && (!next || next === bookmark || next.length > 500)) return { error: 'INVALID_PAGE' };
    return { courses, more, bookmark: next };
  } catch { return { error: 'LIST_UNAVAILABLE' }; }
  finally { clearTimeout(timeout); }
}
