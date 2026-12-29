# UniHub

**One dashboard for University of Groningen students.** UniHub brings Brightspace, Rooster, your university Gmail inbox and a ChatGPT course tutor together in a browser extension.

You can check where your next lecture is, see what changed in your course, open the right slides and ask a question about them without switching between four tabs.

**[Read the full user guide](USER_GUIDE.md)** or jump straight to [your first study session](USER_GUIDE.md#your-first-study-session).

| What would you like to do? | Step-by-step instructions |
| --- | --- |
| Get started | [Install UniHub](USER_GUIDE.md#install-unihub) · [Connect accounts](USER_GUIDE.md#connect-your-accounts) · [Set up the Mac helper](USER_GUIDE.md#configure-the-mac-helper) |
| Organize your week | [Pin courses](USER_GUIDE.md#find-and-pin-courses) · [Show, hide and complete events](USER_GUIDE.md#calendar) · [Read announcements](USER_GUIDE.md#announcements) |
| Prepare a course | [Collect files](USER_GUIDE.md#collect-study-materials) · [Read scans and take notes](USER_GUIDE.md#originals-scans-and-notes) · [Build a Brain](USER_GUIDE.md#build-a-brain) · [Check coverage](USER_GUIDE.md#is-the-brain-ready) |
| Study and revise | [Use the tutor](USER_GUIDE.md#course-tutor) · [Choose models](USER_GUIDE.md#model-and-reasoning-settings) · [Practise for exams](USER_GUIDE.md#topic-map-and-exam-practice) |
| Manage your library | [Storage and cleanup](USER_GUIDE.md#storage-and-cleanup) · [Troubleshooting](USER_GUIDE.md#troubleshooting) |

## A day with UniHub

### Collect course materials from Brightspace

Pin the courses you’re taking this block. Choose **Load course materials** to fetch a course’s content list. UniHub separates new materials from files you’ve already saved. Preview items, choose individual files with **Add to Brain**, or use **Add all to Brain** to download the available materials in one go.

**Example** — Your lecturer uploads a slide deck, an assignment sheet and a ZIP of starter code. Collect all three together. The next time you load the course, you can see which materials are new without checking each Brightspace folder yourself.

### Make Rooster fit your week

Refresh **Your calendar** to pull in Rooster sessions and Brightspace deadlines for pinned courses. Add your own events, mark work as complete and choose which sessions to show. Hiding an event changes your UniHub view and leaves the university timetable alone.

**Example** — Rooster lists three practical groups, but you attend only the Tuesday group. Use **Hide all weeks** for the other groups. If you’re switching groups for one week, use **Hide this week** instead. You can show hidden sessions again from calendar settings.

### Read school mail in Announcements

Connect your university Gmail account to see recent school email alongside your calendar. Expand a message, open the original in Gmail or mark it as read in UniHub. **Show Read** brings earlier messages back into view.

If Gmail needs you to sign in again, click **Reconnect school Gmail** and choose your university account in the new Google tab. Return to UniHub to refresh Announcements. If the browser needs permission first, choose **Allow Gmail access**.

**Example** — A teaching assistant emails a room change just before your practical. You can read the message next to today’s timetable and open the original email if you need to reply.

### Study with a course tutor through ChatGPT

Connect your ChatGPT account for tutor chats and **Build Brain**. A Brain is a searchable collection of course materials with a topic map, exam references and links back to the original pages. Choose **Course only** for answers grounded in saved course sources, or limit a question to selected materials.

**Example** — You’re revising image processing and can’t tell when to use a median filter. Try this prompt.

> Compare a median filter with a mean filter using our lecture slides. Show me the page that explains the difference, then give me one practice question and wait for my answer.

Open the citation to check the slide, answer the question and continue in the same course chat.

## How a Brain works

**Add to Brain** saves materials. **Build Brain** indexes readable text locally and sends selected excerpts and page images to ChatGPT to organize the course. Practice datasets can be indexed by filename. The map samples the material, so you can always return to the original page for details.

Interrupted builds retain compatible work. UniHub shows missing coverage and keeps the previous completed Brain available while an update is incomplete.

## Run locally

UniHub is an independent student project built for the University of Groningen’s Brightspace and Rooster sites. The public source currently requires manual setup, especially for the macOS tutor helper.

1. Open the extensions page in Brave or Chrome, enable developer mode and load [extension](extension/) as an unpacked extension.
2. Sign in to [Brightspace](https://brightspace.rug.nl/) in that browser. Pin your courses and grant access to [Rooster](https://rooster.rug.nl/) when refreshing the calendar.
3. For optional Gmail integration, replace `student@example.invalid` locally in [school-mail.js](extension/school-mail.js), [school-mail-background.js](extension/school-mail-background.js) and [school-mail-observer.js](extension/school-mail-observer.js). Sign in to your school inbox and refresh **Announcements**.
4. For Desktop storage, Brain builds and tutor chats, configure the [macOS native helper](tutor-host/README.md). Replace `YOUR_EXTENSION_ID` in [host.py](tutor-host/host.py) and [chatgpt-host.mjs](tutor-host/chatgpt-host.mjs) with the unpacked extension’s ID. Check the Python and Node runtime paths. Register `com.demir.unihub.tutor` with the absolute path to the Python launcher and your extension origin as its only allowed origin. Connect your ChatGPT account in UniHub.

## Privacy and development

Original files stay on your device. The browser profile holds the search index, extracted text and chat history. Tutor and Brain requests send selected evidence to ChatGPT and can use your account allowance. Keep personal configuration, sign-in files and course content out of commits.

The [extension](extension/) contains the dashboard, document processing and course maps. The [native helper](tutor-host/) handles file access and tutor requests. Bundled dependencies and their license notices live under [extension/vendor](extension/vendor/).

Run the offline JavaScript tests with a recent Node.js runtime. Some helper tests use Python and the runtime paths described in the helper notes.

```sh
node --test tests/*.test.mjs
```
