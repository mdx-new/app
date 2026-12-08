---
title: Edit pages in the dashboard
description: Change a page in your browser, see it as readers will, and send it for review.
pageType: how-to
---

You can fix a page without installing anything. The editor shows the file on the left and the
finished page on the right. Saving never publishes: it creates a change for someone to review.

## Before you start

- The project needs a [connected repository](./connect-a-repository.md).
- Your role needs to be `reviewer` or higher.

## Make a change

1. Open your project and choose **Pages**.
2. Choose **Edit** beside the page. Pages generated from an API description have no file of
   their own, so they have no Edit button.
3. Type in the left side. The buttons above the text add a heading, link, code block, callout
   or side note.
4. Check the notes under the text. Broken links, missing sections and mistakes are listed with
   their line numbers. Choose one to jump to it.
5. Choose **Propose change**, or press `⌘S` (`Ctrl+S` on Windows and Linux). Give it a title
   and, if it helps the reviewer, say why.

On a phone or a small window, use **Write**, **Visual** and **Preview** to switch between the
three views.

**Visual** shows the page as blocks. Each heading, paragraph, list, quote or table is a box
you edit directly, the front matter is a small form above them, and each block has buttons to
move it, delete it, or add a paragraph after it. Code, components and raw HTML are shown as
source with **Edit as text** a click away, because changing them in a plain box is safer than
guessing. A block you do not touch is saved exactly as it was.

What you type is kept in your browser until you propose or discard it, so closing the tab loses
nothing. If the file changes in the repository in the meantime, the editor warns you.

## Review changes

**Changes** lists everything waiting, whether a person or an agent wrote it. The mark beside
each one shows which: a dashed circle is an agent's draft, a half-filled one is a person's edit,
and a solid one has been accepted. Open a change to read it line by line.

- **Accept and open pull request** commits it to a new branch and opens a pull request. Your
  site changes only after that pull request is merged. This needs the repository to be connected
  [through the GitHub App](./connect-a-repository.md).
- **Reject** discards it.
- **Copy diff** copies the change, so you can apply it yourself with `git apply`. Use this with
  other Git hosts.

## What the preview leaves out

The preview runs no scripts and downloads nothing from elsewhere. Pictures stored in your
repository are not shown, tabs and code groups are all open at once, and your own components
appear as placeholders. The published page has all of them.
