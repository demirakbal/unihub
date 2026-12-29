# UniHub user guide

UniHub brings your University of Groningen courses, timetable, school mail and study tools into one browser dashboard. This guide follows the controls in version 0.17.0.

**First time here?** Start with [installation](#install-unihub) and [account setup](#connect-your-accounts). If UniHub is already running, click its extension icon and choose **Open my Hub**.

| I want to… | Go to |
| --- | --- |
| Set up this block | [Find and pin courses](#find-and-pin-courses) |
| See only my practical group or add a deadline | [Calendar](#calendar) |
| Read school mail or reconnect Google | [Announcements](#announcements) |
| Download slides, readings or assignments | [Collect study materials](#collect-study-materials) |
| Read a scan, check a revision or take notes | [Originals, scans and notes](#originals-scans-and-notes) |
| Organize a course and check what is missing | [Build a Brain](#build-a-brain) |
| Ask a question and verify the answer | [Course tutor](#course-tutor) |
| Plan revision or practise exam questions | [Topic map and exam practice](#topic-map-and-exam-practice) |
| Update, recover or remove data | [Storage and cleanup](#storage-and-cleanup) |
| Get unstuck | [Troubleshooting](#troubleshooting) |

## Your first study session

Suppose you just started Introduction to Image Processing. You want Tuesday's practical on your calendar and a tutor that can point to the right lecture slide.

1. Open **Collect study materials → Fetch courses**. Then go to **All courses**, search for the course and choose **☆ Pin course**.
2. On **Your Dashboard**, refresh **Your calendar**. Select a practical you do not attend and choose **Hide all weeks**. Check that Tuesday's group is still visible.
3. Return to **Collect study materials**, choose the course and click **Load course materials**. Preview the first lecture, the syllabus and a past paper. Click **Add to Brain** on each one.
4. Open the course from the sidebar. Expand **Tutor’s brain** and search for a term from the lecture. You can already ask about readable saved sources before the course map is ready.
5. Choose **Build Brain**, review the selected originals and start the build. Check the [status and coverage](#is-the-brain-ready) before relying on the map.
6. In **New chat**, choose **Course only** and try the question below. Open the citation and compare the explanation with the slide.

> Which filter does our lecturer recommend for salt-and-pepper noise? Show the slide, explain why the filter works and give me one example to solve myself.

## Install UniHub

The public repository is a source release. It requires local configuration. The dashboard runs as an unpacked browser extension. Saving originals and using the tutor also require a separate macOS helper.

1. Download and extract the [repository](https://github.com/demirakbal/unihub) or clone it. Keep the whole project in a stable folder.
2. In Brave, enter `brave://extensions` in the address bar. In Chrome, enter `chrome://extensions`.
3. Enable **Developer mode**, choose **Load unpacked** and select the [extension](extension/) folder that contains `manifest.json`. Copy the extension ID shown on its card.
4. Open the extension menu and choose **Uni Hub → Open my Hub**. **Browse course materials** opens the collection page directly.
5. In **Settings → Appearance**, choose **Light** or **Dark**. Connect only the services you plan to use.

After changing local configuration or updating the source, click **Reload** on the extension card and reopen UniHub. Pause a running build first. Keep the same extension folder and browser profile to continue using your existing library.

### What each service needs

| Feature | What to set up |
| --- | --- |
| Course list and Brightspace content | A RUG Brightspace session and site access |
| Calendar | Pinned courses, Brightspace access and Rooster access |
| Announcements | A configured university mailbox, Gmail access and a Google session |
| Save originals to Desktop and sync files | [Mac helper](#configure-the-mac-helper), without a ChatGPT request |
| Tutor chat, course maps and detailed lessons | Mac helper and ChatGPT sign-in |

## Connect your accounts

Use the **same browser profile** for UniHub and the university websites. Granting site access lets the extension work on that site. You still need to sign in to the right account.

### Brightspace and Rooster

1. Open [RUG Brightspace](https://brightspace.rug.nl/) and finish university sign-in. Make sure your courses are visible.
2. In UniHub, choose **Collect study materials → Fetch courses**. Allow Brightspace access when prompted.
3. [Pin your courses](#find-and-pin-courses). On **Your Dashboard**, use the refresh icon beside **Your calendar** and allow access to [Rooster](https://rooster.rug.nl/).
4. If Rooster asks for authentication, open the site in the same profile, complete sign-in and refresh the calendar again. Check the import message for courses that could not be matched.

### University Gmail

The public source uses a placeholder address. Skip the first step if your local copy already has your university mailbox configured.

1. Replace `student@example.invalid` with the same university Gmail address in [school-mail.js](extension/school-mail.js), [school-mail-background.js](extension/school-mail-background.js) and [school-mail-observer.js](extension/school-mail-observer.js). Keep these edits private. Reload the extension.
2. Open [Gmail](https://mail.google.com/) and select your university inbox. If you have several Google accounts open, check the address on your profile menu.
3. On **Your Dashboard**, refresh **Announcements**. Choose **Allow Gmail access** if prompted.
4. If you see **Reconnect school Gmail**, click it. Choose your university account in the visible Google tab and complete sign-in there. Return to UniHub. It refreshes the list and tries to reopen the failed message if it is still visible.

### ChatGPT

1. [Configure the Mac helper](#configure-the-mac-helper) first. Then open **Settings → ChatGPT account → Sign in**.
2. Complete sign-in in the OpenAI tab. Return to UniHub and check the account status. Use **Continue sign in** if the connection is still pending.
3. If sending your first question started sign-in, send it again when connected. UniHub does not automatically replay a failed request.
4. Choose **Sign out** in Settings to end the helper session. Your locally saved courses and chats remain.

Chats and builds use your ChatGPT allowance. UniHub has no paid API fallback. If you want to use only included allowance, keep other-app credit use disabled in your ChatGPT account. The extension cannot enforce that account setting.

## Find and pin courses

- **Fetch courses** updates your accessible course list and preserves existing pins. It does not download the files in every course.
- Open **All courses** and search by name. Check the semester before choosing **☆ Pin course**. Inside a course, use **☆ Pin this course**.
- Pinned courses appear in the sidebar and under **Pinned for you**. Use **+** to choose another course. Click a course name to open its tutor, saved sources and notes. **Open in Brightspace** takes you to the original course.
- Click **★ Pinned** to unpin. This removes the shortcut and takes the course out of future pinned-course calendar imports. Your saved materials, notes and chats remain.

If an unpinned course has generated Brain data, UniHub can ask about it when you unpin or when you next open the dashboard. **Keep Brain** retains the analysis. **Ask later** defers the decision. **Clear generated data** asks for a second confirmation and permanently removes browser-generated analysis and checkpoints. To reconsider later, open the unpinned course through **All courses → Review Brain storage**. See [what each removal action does](#what-each-removal-action-does).

## Calendar

Refresh **Your calendar** to import timetable sessions from Rooster and deadlines from Brightspace for pinned courses. Use the month arrows or **Today**, then select a date to see its events, times, locations and available links. A Brightspace **Closes** time can differ from a **Due** time. Check the linked assignment when both matter.

### Hide, show or complete an event

| Goal | Action |
| --- | --- |
| Skip one practical | Select its date and choose **Hide this week**. |
| Hide another group's recurring slot | Choose **Hide all weeks**. UniHub matches the course, session or group, weekday and time. Check the group name when slots overlap. |
| Hide a single deadline or other event | Choose **Hide** on the event. |
| Restore a hidden event | Open **Calendar settings**, enable **Show hidden** and **Save settings**. Select the date and choose **Unhide**, **Unhide this week** or **Unhide all weeks**. Turn **Show hidden** off again when done. |
| Mark work complete | Check the box beside the event. This records completion in UniHub. You still need to submit assignments through the required university system. |
| Reopen work | Select the date and clear the checked box. Enable **Show completed** in calendar settings to bring completed dots back to the month view. |
| Temporarily hide a category's dots | Click its label in the color legend. Click again to restore the dots. The day list still contains the events. |

If a whole series is hidden, unhide all weeks before changing one occurrence. **Show hidden** lets you inspect hidden entries without undoing your choices.

Lectures, tutorials and practicals with an end time can be marked complete automatically after they finish. An end-time-only personal deadline stays open until you check it off. UniHub removes calendar entries about a month after their date, so keep important records elsewhere.

### Add a deadline or study session

1. Select the date and choose **+ Add event**. Pick a pinned course and an event type. Enter a title and confirm the date.
2. For a deadline, leave **Start time** empty and set **End time** to `23:59`. It appears as **Due 23:59**. For a study block, enter both times, such as `14:00` and `15:30`.
3. Add a location or a full web link if useful, then choose **Save event**. Select the date again to **Edit** or **Delete** an event.

Renaming a recurring session can rename matching weeks. Calendar changes stay in UniHub. An imported event you delete may return on refresh, so use **Hide** for sessions you want to keep out of view.

In **Calendar settings**, rename event types, pick colors or choose **+ Add event type**. Give each type a distinct name, keep at least one type and choose **Save settings**. Types can share a color.

## Announcements

This panel shows recent messages from your configured school Gmail inbox, including course announcements and other university mail.

1. Choose **Refresh announcements**. Click a subject to expand the message and load its text.
2. Use **Open original email** for attachments, images, replies or the full thread.
3. Choose **Mark as read** to clear an item from the default list. To find it later, open **Announcement settings → Show Read → Save settings**. Choose **Mark as unread** to bring it back to the default view.

The read buttons control UniHub's local list. Opening the original email can also affect Gmail's own read status. With Gmail access enabled, an open school inbox can update the list automatically. Use Refresh when you need the latest messages.

UniHub stores inbox entries locally. Opened message bodies have a separate cache that expires seven days after the last opening. To stop the integration, revoke UniHub's Gmail site access in the browser's extension settings. This does not erase previously saved messages.

## Collect study materials

Open **Collect study materials** in the sidebar, or use **Tutor’s brain → Add to Brain** inside a course to open its collection page.

| Control | What happens |
| --- | --- |
| **Load course materials** | Fetches the selected course's current content list. Compare new items with **Already in Brain**. |
| **Preview** or **Open source** | Inspect an item or visit the original. Previewing alone does not save it to the course. |
| **Add to Brain** on an item | Saves that source. Use it for a specific lecture, assignment or reading. |
| **Add all to Brain** | Processes available items in the loaded list, keeping existing saved work. Check the result for unavailable items and pending saves. |
| **Stop after current item** | Stops the batch as active downloads settle. Completed saves remain. |
| **Finish local save** or **Finish local saves** | Transfers staged browser copies to Desktop without downloading them again. |
| **Updated — analyze again** | Saves a fresh revision of a changed item for the next build. |
| **Build Brain** | Opens the source selection and analysis dialog. Saving a file alone does not build a map. |

**For weekly updates**, load the list again, add the new lecture and use **Updated — analyze again** if the lecturer replaced an existing file. Then choose **Update Brain** in the builder. An unchanged filename alone cannot tell you whether the lecturer revised a slide.

**For your own files**, select a course, expand **Add a book or file you already have** and click **Choose Files**. Choose files up to 100 MB each. Find the new row and select **Add to Brain**. For a replacement with the same name, choose the new local file first, then use **Updated — analyze again** on the matching row.

**For videos**, a bulk import may ask whether to **Keep in Brain**, **Remove from Brain** or **Cancel import**. Keeping the original does not mean UniHub has transcribed the recording. A reference-only link likewise points to a resource whose contents were not saved.

## Originals, scans and notes

On the course page, expand **Course materials & personal notes** below the tutor.

- **View saved material** shows the recorded version, source links and saved content. Use **Download saved original** for a separate copy or **Earlier saved versions** to compare revisions when available.
- **Extract and save text** reads supported documents locally when extraction is pending. Examples include PDF, PPTX, DOCX, EPUB and plain text. **Read extracted text** lets you check what was captured.
- **Run local OCR** recognizes English text in supported scans or images. Review the preview before choosing **Save OCR text for tutor**. Cancel or discard an inaccurate result. Check equations, subscripts and diagram labels against the original. For a diagram-heavy slide deck, add a PDF export to preserve the visuals.
- **Search saved excerpts** looks through saved course excerpts. For a broader search across indexed materials, use **Tutor’s brain → Search saved materials**.
- **Personal notes → Add a personal note** saves a title and your own text with **Save note**. These notes stay separate from the lecturer's source material. Use [How to teach me](#personalize-the-tutor) for standing teaching preferences.

## Build a Brain

A course has two layers. The **saved materials** are the sources you collected. The **generated Brain** organizes selected sources into a searchable index, cited topics, exam references and a suggested study order. Detailed lessons are prepared when you ask for them.

1. Save your materials and finish any pending Desktop saves. Include the current syllabus with exam scope or a past exam if available. Practice exercises alone cannot establish exam coverage.
2. Open **Collect study materials → Build Brain** or expand **Tutor’s brain** on the course page. The main action changes depending on previous work.
3. Review the selected originals. Use **Select all** or **Clear selection** and tick the files you want. Leaving a file out of this build keeps the saved original.
4. Review **Practice images in ZIP files** if shown. Read the example below before checking a box.
5. Start the build and keep the tab open. Expand **Details** for the last checkpoint and timings. **Open cited results** lets you inspect early evidence when available.
6. Read the final status. Back on the course page, expand **Tutor’s brain** to compare the number of current sources in the last build with the number saved.

### What gets read

UniHub extracts and indexes readable text locally, with page, slide or section references where available. To create the map, it sends selected **excerpts** and relevant page images to ChatGPT. An excerpt is a short passage taken from a source. For example, the map might use the paragraph defining convolution and the page showing its worked example. Other readable paragraphs can still be found through search even when they were left out of that request.

A schedule link marked **Navigation only** opens the website. Its contents were not reviewed. Administrative text may be searchable without becoming a study topic.

**What counts as a practice image?** Suppose a ZIP contains 150 photos and the assignment asks you to apply your filter to each photo. Those photos are inputs to your program. Tick the box if filenames are enough. UniHub indexes their names without interpreting each image. If an image contains the exam question, a labelled diagram or an expected answer you need to understand, add that figure separately. For a mixed ZIP, save the important figures separately before treating the rest as practice inputs.

### Is the Brain ready?

**Check the status and the source count together.** A progress bar, a saved group count or a first citation alone cannot establish completion.

| Status or control | Meaning and next step |
| --- | --- |
| **No sources** or **Ready to build** | Add materials if needed, select sources and start the first build. |
| **Core ready** or **Ready** | The builder finished its checks for the selected sources. Open the map and spot-check a lecture citation and an exam reference. |
| **Ready for selected sources** | A completed map exists, but some saved sources were outside that build. Review the selection before calling the whole course covered. |
| **Needs update** | A source in the previous map changed or disappeared. Review the current originals and choose **Update Brain**. |
| **Incomplete** | Expand **Missing coverage**. Each issue names the source and, where possible, the page. **Preview partial map** shows usable work while you resolve the gaps. |
| **Paused**, **Stopped** or interrupted | Check the last message, fix any connection or file problem and use **Resume build** if offered. |
| **20-minute target missed** | The core did not finish in the time budget. Saved progress can be useful, but the attempt missed the target. |

A previous completed map can remain available while a new attempt is incomplete. Check **Last saved**, the latest attempt and the current source count before assuming you are seeing the update.

**Timing.** The 20-minute target applies to the core build session. Downloading materials happens separately. The panel distinguishes local indexing, the first validated citation and core completion. A resumed build or an update can reuse saved groups. Its session time does not prove a full course can be built from scratch in 20 minutes.

### Pause, resume or start over

| Action | When to use it |
| --- | --- |
| **Pause build** | You need to leave. Wait for the pause confirmation before closing the page. |
| **Resume build** | Continue a compatible unfinished attempt. Completed groups can be reused. |
| **Update Brain** | Incorporate new or changed sources while keeping compatible analysis. |
| **Rebuild from scratch** | Start a new analysis after a builder change or when you want a clean pass. Saved text and page references may be reused. Previous model analysis is ignored. This uses allowance. |
| **Refresh Brain** | Sync the course with the Desktop folder, for example after restoring a missing original. Use **Load course materials** for new Brightspace uploads. |

When the builder reports an earlier algorithm, follow the rebuild prompt. Only compatible checkpoints can resume. You do not need to delete the previous Brain first.

## Course tutor

Open a course and choose **New chat** or reopen a conversation. Pick the answer sources before asking. Type your question and press **Enter** to send. **Shift+Enter** adds a line.

### Choose the evidence

| Mode | What the tutor can use | Example |
| --- | --- | --- |
| **Automatic** | Saved course evidence when relevant, general knowledge and course learning memory. Public web access is off. | “Explain recursion using an example at my level.” |
| **Course only** | Saved course evidence with required citations. Web and learning memory are off. | “What does our syllabus say about the exam format?” |
| **Selected materials** | Only the saved versions you select, with citations. Web and learning memory are off. | “Compare Lecture 4 with the assignment sheet.” |
| **Web enabled** | Course context, learning memory and public web tools. Public pages cannot open your signed-in Brightspace content. | “Compare our lecture's definition with a public reference. Label each source.” |

With **Selected materials**, click **Choose files**, tick saved sources and choose **Use selection**. Re-select files after a revision. If a strict mode cannot find supporting evidence, check the selection, search the saved text or add the missing source.

**Attach files** adds files to a chat message. Use **Automatic** and click the attachment button or drag files into the conversation. Remove an unwanted file with **×** before sending. The two strict source modes require you to remove chat attachments.

You can attach up to five files totaling 20 MB. Attached PDF and PPTX files can be sent in full and are limited to 200 pages or slides each. For long-term course use, save the material through **Collect study materials** instead.

### Verify an answer

1. Click the citation beside the explanation. Check the source title, quoted text and page or slide label.
2. Compare the claim with the saved page image or text. For a formula, check the signs, indices and units. For an exam rule, check the year and whether it applies to your course.
3. If only a passage remains, the cited version or its page may be unavailable. Look under **Earlier saved versions** or restore the original. Ask again using the current source if it has changed.

You can also expand **Tutor’s brain**, type a keyword into **Search saved materials**, choose **Search** and open a matching passage directly.

### Work with conversations

- **Search chats** finds matching titles and message text within the course. Use **⋯ → Rename** to label a chat by lecture or topic. **⋯ → Delete** permanently removes that local conversation after confirmation.
- Use **Full screen** for longer sessions. On wide screens, drag the conversation divider to resize the sidebar. Double-click the divider to reset it. Use the conversation navigator to preview a turn, jump to it or bookmark it.
- Copy a message or answer using its copy control. **Edit message** lets you revise the latest eligible question and send it again. Use **Branch** on an answer to continue in a separate chat while retaining the original.
- **Regenerate** requests another answer in a new branch. Restore the original source mode and selection if prompted. This sends a new request.
- While an answer is being written, send a short correction such as “Use the lecture's notation.” Check whether the instruction was accepted. To stop, clear the message box and click the square **Stop answer** button.
- When the tutor presents choices, select your answer and submit it. You can dismiss a question to continue in your own words.

### Open and export study materials

| What you see | Controls to try |
| --- | --- |
| Table or chart | Choose **Copy table** or **Download as CSV** for a table. Open a chart's **…** menu for **Copy Image** or **Download as Image**. |
| Image or PDF | Open the preview to enlarge it. In a PDF, use the arrows or enter a page number. Use the download control to keep a copy. |
| Markdown or code | Switch between **Preview** and **Code** for Markdown. Use the copy control for source text. **Open in** is available for supported local apps. |
| LaTeX file | Choose **Compile** to generate a PDF on the Mac and switch between the source and PDF. This requires a local compiler at `/Library/TeX/texbin/pdflatex`. |
| Generated document | Ask for a study sheet, a slide outline or a spreadsheet of practice results. Open or download the returned file and check it against the sources. |

### Model and reasoning settings

| Setting | Default | Applies to |
| --- | --- | --- |
| **Settings → Default Tutor reasoning** | GPT-6.2 Sol · Medium | Tutor chats after refresh |
| **Settings → Brain Building reasoning** | GPT-6.3 Astra · High | New Brain requests |

Choose a model and a reasoning level from **Light**, **Medium**, **High**, **Very high** or **Maximum**. The model control beside the message box changes the chat selection without changing the saved default. Changing the chat model does not change the Brain setting. These are configuration choices. Account availability and successful requests determine what actually runs.

### Personalize the tutor

Open **Tutor’s brain → How to teach me**. Enter a preference, choose **Save preference**, then use **Edit** or **Remove** to maintain it. You can also type this in chat to open the preference editor.

> Update tutor: Define each symbol before using a formula. Give one worked example, then let me try the next one without hints.

Preferences belong to that course and apply in **Automatic** and **Web enabled**. In those modes, you can also ask what the tutor remembers, correct a misunderstanding or ask it to forget a learning note.

To study a full lecture, expand **Study a lecture**, choose an original and click **Prepare chat prompt**. Review the draft, then send it. This can take several requests because the tutor reads the material in sections and reuses saved work.

## Topic map and exam practice

1. Open **Tutor’s brain → Topic and exam map**. Expand **Suggested study order** when available, or use **Find a topic**.
2. Turn on **Exam and practice only** to narrow the list. Expand a topic to see prerequisites, explanations and source links.
3. Check how the topic is labelled. **Stated scope** and **Explicit exclusion** refer to statements in the material. **Past exam** identifies historical evidence. **Practice** identifies an exercise. Neither historical questions nor practice tasks guarantee what will be assessed this year.
4. Rate how well you can explain it. **Review** makes it due now, **Unsure** sets a one-day interval and **Confident** sets four days. Check **Review next** for the suggested order. Recent struggles in tracked practice can bring a topic forward.
5. Choose **Quiz me · sources only** for a question based on the topic's selected materials. Choose **Practice with tracking** in **Automatic** mode to use learning memory. Both prepare a chat prompt. Read it and press Send.
6. Open **My progress** to review saved practice, independently correct and assisted answers, and any saved checkpoint, next step or study plan. Confidence ratings are separate from graded practice.

**Try a revision session** after a lecture.

> Pick one past-paper question on convolution. Show me the cited question without the solution. Wait for my attempt, then mark each step and give me another question on the part I missed.

## Storage and cleanup

UniHub keeps course state, extracted text, indexes, chats and notes in your browser profile. New file downloads are staged there until the helper verifies the Desktop original. The browser then keeps a reference to that file. The helper also keeps local records. The public GitHub repository does not back up your personal library.

Click **Library saved locally** on the dashboard to open **Desktop/Uni Hub Brains** in Finder. On the course page, the local folder link opens that course's folder when available. Back up irreplaceable files before moving folders, changing profiles or uninstalling the extension.

Saved text and notes can remain usable offline. Opening a Desktop original requires the local helper and that file. Fresh imports, email retrieval, ChatGPT answers and model-assisted builds need their respective services. Chat and Brain requests can send questions, selected text, images and attachments to ChatGPT. Web-enabled requests can also send search terms to public services.

### Check duplicate storage

1. Open **Settings → Brain storage → Check storage**. This compares browser copies with registered Desktop originals without removing anything.
2. Review the verified file count and byte total. The estimate covers file contents. Actual disk space reclaimed may differ. Pending, shared, older or mismatched copies are excluded.
3. For each file you want to remove, choose **Review browser copy**. Check the Desktop path and size before confirming **Remove browser copy**. UniHub verifies the copy again. The Desktop file, extracted text, citations and notes remain.

### What each removal action does

| Action | What changes |
| --- | --- |
| Unpin a course | Removes the shortcut. Answer the separate Brain retention prompt if it appears. |
| **Clear generated data** when unpinning | Removes generated browser analysis, maps and checkpoints. Keeps materials, chats, personal notes, study history, Desktop files and helper records. |
| **Delete Brain** | Permanently clears generated browser records, including unfinished work and lesson caches. Downloads, extracted text, chats, teaching preferences, study progress and helper records remain. The optional checkbox moves generated Desktop builds and maps to UniHub trash. |
| **Delete from Brain** on the collection page, or **Delete → Delete material** in the course source list | Removes that source from the active collection and archives its managed Desktop original. An update using the remaining selected materials can use ChatGPT allowance. Earlier answers may lose access to that source. |
| **Remove browser copy** | Removes one verified duplicate. The managed Desktop original becomes necessary for opening that file. |
| **Delete** in a chat's options | Permanently removes that conversation from this browser. The course materials remain. |

Pause active work before clearing a Brain. To bring back an excluded source, explicitly add it again. Archived course originals can be found under `~/Desktop/Uni Hub Brains/.unihub-trash/<course id>/`. If a file disappeared accidentally, restore it to its original location and choose **Refresh Brain** before considering **Confirm removal**.

## Troubleshooting

| Symptom | What to check first |
| --- | --- |
| Course list is empty | Open Brightspace in this profile, sign in, then choose **Fetch courses** and grant access. Search **All courses** before fetching again. |
| Calendar is missing a class | Check pins and the import result. Enable **Show hidden** and **Show completed**, check the legend and compare the selected day with Rooster. |
| Announcements show a permission or login error | Use **Allow Gmail access** for site permission or **Reconnect school Gmail** for account sign-in. Verify the configured address in all three files. For other errors, open the school Inbox in Gmail and choose **Try again**. |
| Brightspace reports **404** | Use **Open source** to check the item. It may have moved or been withdrawn. Reload the course list or add an available local copy. |
| Materials say **pending on Desktop** | Restore the helper connection and choose **Finish local saves**. A pending local save is different from a missing Brightspace item. |
| Helper unavailable or outdated | Reload the extension itself and reopen the dashboard. Check the extension ID, native host registration, executable paths and dependencies below. |
| A scan has no searchable text | Run local OCR, review and save the text. For diagrams, add a clear PDF or image. Update the Brain and check the citation. |
| A supporting phrase or visual could not be verified | Open the named page, check the text and figure, and replace a poor source if possible. Rebuild or resume and check **Missing coverage** again. Treat unresolved evidence as incomplete. |
| Exam map is incomplete | Add a current syllabus that states exam scope or an actual past exam. If neither exists, use the partial map and check official course guidance. |
| A source was removed but its update stopped | Restore the connection, then choose **Resume Brain update**. The removal may already have taken effect. |
| ChatGPT refuses a request or runs out of allowance | Check **Settings → ChatGPT account**, the selected model and the reported error. Resolve the issue before manually sending again or resuming. |

## Configure the Mac helper

This section is for people setting up the public source. If Desktop saves and ChatGPT already work, keep your current registration.

The helper connects the extension to local files and your ChatGPT session. The public project assumes a particular Python and Node environment. It does not ship those runtimes or a one-click installer.

1. Copy your unpacked extension ID. Replace `YOUR_EXTENSION_ID` in [host.py](tutor-host/host.py) and [chatgpt-host.mjs](tutor-host/chatgpt-host.mjs). Preserve the surrounding strings, including the trailing slash where present.
2. Check the first line of `host.py` and its Node executable path. The launcher expects `/opt/homebrew/bin/python3` and a Node runtime under `~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/`. Point them at your installed runtimes if necessary. Keep the launcher executable.
3. Check [steering-response.mjs](tutor-host/steering-response.mjs). It loads `faye-websocket` from `../node_modules/` relative to the Node executable directory. A missing dependency can prevent the helper from starting. Also check the Python paths in [generated-files.mjs](tutor-host/generated-files.mjs), [public-pdf.mjs](tutor-host/public-pdf.mjs) and [tutor-compute.mjs](tutor-host/tutor-compute.mjs). Public PDF reading uses `pypdf`. Document generation uses `reportlab`, `python-pptx`, `python-docx` and `openpyxl`.
4. Register the native host using a file named `com.demir.unihub.tutor.json` in the matching browser folder below. Use the actual absolute launcher path and extension ID in the example. Allow only your own extension origin.

| Browser | Per-user folder on macOS |
| --- | --- |
| Brave | `~/Library/Application Support/BraveSoftware/Brave-Browser/NativeMessagingHosts/` |
| Chrome | `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/` |

```json
{
  "name": "com.demir.unihub.tutor",
  "description": "UniHub local tutor and course files",
  "path": "/absolute/path/to/unihub/tutor-host/host.py",
  "type": "stdio",
  "allowed_origins": ["chrome-extension://YOUR_EXTENSION_ID/"]
}
```

Reload the extension and reopen UniHub. Try **Settings → Brain storage → Check storage** and save one small course file to verify Desktop access. Then [sign in to ChatGPT](#chatgpt) and ask a single cited question before attempting a full build.

Keep your mailbox address, local registration, sign-in files and university materials out of public commits. See the [helper notes](tutor-host/README.md) for implementation details.
