# ChatGPT tutor connection

The dashboard uses `host.py` to launch `chatgpt-host.mjs` through the existing Brave native registration. It uses the bundled Node runtime at `~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node`. The tutor connects automatically on Send. Settings contains Sign out; course pages have no manual connection controls. Credentials live only in the owner-only `~/Library/Application Support/Uni Hub ChatGPT/` directory. Never copy them into source, logs or browser storage.

Keep other-app credit use OFF in ChatGPT Settings → Usage. Only included allowance is authorized. The helper has no API-key/provider fallback or inference retries; it stops on quota errors. This account setting controls credit access; the helper cannot independently enforce it if the user later changes that setting. It accepts requests only from the existing Uni Hub extension origin with a native-session key on loopback port 11435. Text passages, a selected page image, or an explicitly selected whole saved PDF/PPTX are sent only on Send. Whole-document mode sends the original inline file (maximum 20 MiB and 200 pages/slides); follow-ups resend it and use more allowance. PDFs include page visuals; PPTX is text-only, so save a PDF export for diagrams. Review whole document sends nothing. The send arrow becomes a square Stop button during an answer; stopping aborts the request and retains sign-in. There is no idle pause or sign-out timer. The helper loads the saved sign-in on restart and renews access tokens on Send as needed. Settings → Sign out revokes the session. Provider expiration or revocation can still require a new sign-in. Prompts are never automatically replayed after a connection error.

The model picker offers GPT-6.2 Sol and GPT-6.3 Astra. Chats default to Sol with medium reasoning. Brain builds default to Astra with high reasoning. Unsupported saved model choices fall back to these defaults.

Final answers use the Responses WebSocket transport through the bundled faye-websocket client, using the same saved plan sign-in. Additional instructions use response.steer on that active response; acceptance is not treated as a finished answer. The helper waits for the provider continuation and never replays a failed steering instruction automatically. Search planning still uses HTTP. Exact stop/pause/cancel messages stop the local request; they are not submitted as steering. Interactive quizzes return validated choices, rendered as buttons that submit a selected answer. These source changes require extension reload to restart the native helper; live WebSocket/steering behavior has not been verified.

### Generated tutor files

Tutor replies can include structured `files` entries. The extension validates names and content, asks the authenticated local helper to generate bytes, and stores downloadable Blobs with the reply in the existing chat database. No generated code is executed. Text/source files support arbitrary filename extensions; other binary files require base64 data. PDF, PPTX, DOCX and XLSX use the fixed `render-file.py` renderer with the existing bundled Python runtime (ReportLab, python-pptx, python-docx, openpyxl). This requires that local runtime to remain available. Documents use simple text-based layouts; this is not the ChatGPT app document execution environment. A reply supports up to four files and 60,000 total source characters. Downloaded files follow the browser download settings. Renderer errors are shown beside the answer.


### Original storage and recovery

Uni Hub 0.17 uses helper protocol 30. Reload the extension after updating. A download stays staged in IndexedDB until the helper confirms the source, version and SHA-256 digest of the Desktop file. The same browser file ID then points to a Desktop reference. Use **Finish local save** after a failed transfer. Text, OCR, maps and citations retain their identifiers. The dashboard can reuse up to 128 MiB of recently opened originals in memory. Original reads bypass durable job results.

**Settings → Brain storage → Check storage** lists current browser copies that match a registered Desktop version byte for byte. It excludes previous revisions, shared records, pending saves and uncertain matches. The byte count measures original content. Browser disk space can differ. Each removal requires a separate confirmation and fresh verification. The checker leaves earlier helper records and Desktop archives alone.

For a missing source restore the file to its original location, then refresh Brain. An explicit re-add after archival can download the original again. Revisions made through Uni Hub preserve older bytes in the course history. A manual overwrite outside Uni Hub may permanently lose the old bytes. Keep independent backups of irreplaceable files.

### Focused Brain builds

Build Brain indexes saved text locally and sends selected passages and targeted page images through the signed-in helper. It caches analysis by course, source, content, and model settings. An interrupted or incomplete build keeps its completed groups. A coverage gap or missing assessment evidence leaves a partial map for review. The previous active Brain remains available. The 20-minute timer measures the current session from Build Brain. A resumed session cannot establish a full cold build time.

### Regular course tutor tools

Automatic uses saved sources and general knowledge with web access off. Course only and Selected materials require saved citations and disable learning memory and public web tools. Web enabled allows public searches and reading public HTTPS text pages and PDFs
(up to 10 MB, five pages per read). The tutor can calculate numeric expressions, search more saved
course passages and request original saved PDF/image pages during its answer. It
receives no source-editing, terminal or general browser-control tools. Public requests
carry no sign-in cookies; authenticated Brightspace content still uses saved materials.
PDF extraction uses the existing bundled Python and pypdf. The calculator interprets
a restricted arithmetic AST without eval, exec, files or network access.

Course tools use authenticated turn-bound callbacks from the active page. Stop ends
pending callbacks. Evidence selected by tools is retained with the answer; citation
buttons open that exact saved evidence and original image. Learning memory is stored
per course and included in Automatic and Web enabled modes. Users can inspect, correct or forget notes through
chat. No learning-memory form is shown in Tutor’s Brain.

Deleting a brain source persists an exclusion and archives its Desktop copy under
`Desktop/Uni Hub Brains/.unihub-trash/<course id>/`. Other sources stay intact. Empty
category/course folders are removed; archives live outside those course folders.
Explicitly adding a material again clears its exclusion. The local-library badge
opens only the fixed Uni Hub Brains root in Finder. Materials collection shares the
dashboard shell at `hub.html#materials`; `materials.html` redirects there.

Focused checks: `tests/tutor-tools.test.mjs`, `tests/brain-deletion.test.mjs`,
`tests/regular-tutor-browser.cjs`, `tests/manifest-browser.cjs` and
`tests/regular-tutor-live.cjs`. Browser checks use disposable profiles and synthetic
materials. The live check uses the existing ChatGPT plan sign-in inside a separate
helper process, with an isolated loopback port and temporary brain folders. It never
prints credentials or copies the user’s course materials.
