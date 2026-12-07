---
title: Collect feedback and publish a roadmap
description: A suggestion box on your documentation site, with votes, decisions, a public roadmap and a changelog.
pageType: how-to
---

Documentation tells people what the product does. It is a poor place to find out what the
product should do next, because the person with the problem has nowhere to say so. A
feedback board closes that loop: a reader asks for something, other readers vote for it, and
the team answers with a decision that says why.

Everything below is one feature of a project, not a separate product. Each project has its
own board, its own roadmap and its own changelog, because each project has its own readers.

> [!NOTE]
> The board is **off** until someone turns it on. A documentation site that suddenly grew a
> public suggestion box would be a surprise, and a board nobody asked for collects spam
> rather than feedback.

## Turning it on

In the dashboard, open **Feedback** and press **Turn on the feedback board**. Or, with a
project token:

```http
PUT /api/v1/projects/:projectId/feedback/settings
{ "enabled": true }
```

The board then appears at `/_feedback` on your documentation site. It has its own header,
with your site's name linking home and three tabs: Requests, Roadmap and Changelog. Nothing
else changes: no page is added to your sidebar, and no file in your repository is touched.
Link to `/_feedback` from a page of your own if you want readers to find it.

| Setting | Default | What it does |
| --- | --- | --- |
| `enabled` | `false` | Whether the board exists at all |
| `allowAnonymous` | `true` | Readers who are not signed in may post and vote |
| `moderation` | `false` | New requests wait for the team before anyone else sees them |
| `roadmapColumns` | `now`, `next`, `later` | Which columns the public roadmap shows |
| `githubIssues` | `false` | Open a GitHub issue for each new request |
| `labels` | `enhancement`, `bug` | The labels those issues get |

## What a reader sees

| Address | What it is |
| --- | --- |
| `/_feedback` | Requests and bug reports, most voted first |
| `/_feedback?kind=bug` | Only bug reports |
| `/_feedback?status=planned` | Only what the team has accepted |
| `/_feedback?post=<id>` | One request, with its comments and its decision |
| `/_feedback?view=roadmap` | What is being worked on now, next and later |
| `/_feedback?view=changelog` | What has shipped, newest first |
| `/_feedback.json` | All three, as JSON, for a script or an agent |

The board is ordinary server-rendered HTML with plain forms. It works with JavaScript
turned off, it loads in one request, and it inherits your site's colours and fonts. There is
no client application to keep in step with the server.

## Voting

One vote per person per request, and pressing the button again takes the vote back. That is
the whole rule, and it is enforced by the database rather than by the page.

Who counts as a person depends on whether they are signed in:

- **Signed in** — the vote belongs to the account, so it follows them to another browser.
- **Not signed in** — the vote belongs to a signed cookie called `docs_voter`, which holds a
  random identifier. No address, no fingerprint, no third-party script.

A reader who wants to start over can press **Forget this browser** at the bottom of the
board, which clears the cookie. The votes stay counted; the browser simply stops being
recognised. A signed-in reader does not see that button, because their votes follow the
account and the cookie would change nothing.

Votes are the prioritisation signal, so they are never deleted when a request is declined.
A declined request keeps its votes and refuses new ones, because the count is the record of
how much people wanted it.

## Decisions, and why they are written down

A request moves through `open`, `planned`, `in_progress`, `shipped` and `declined`. A sixth
status, `duplicate`, is not a stage: it is what a request becomes when it is merged into
another one, and its votes move with it.

Every change of status writes an event with who did it, what it was before, what it is now,
and the note they wrote. That log is the answer to "why is this not on the roadmap?" six
months later, and it is readable at:

```http
GET /api/v1/projects/:projectId/feedback/:postId/events
```

Deciding needs the `reviewer` role, because a decision is a promise to the people who voted.
Reading the board needs only `viewer`.

## The public roadmap

The roadmap is the requests the team has accepted, grouped into the columns from the
settings. It is not a separate list to maintain: moving a request to `planned` and choosing
a column is the same action, so the roadmap cannot drift out of step with the decisions.

Below the columns sits what has already shipped, newest first. A roadmap that only shows the
future reads as a list of promises; showing the delivered work is what makes the rest
credible.

## Changelogs

A changelog entry is a title, some Markdown, an optional version, and the requests it
answers. It starts as a draft and becomes public when someone publishes it.

Publishing does two things at once. It puts the entry on `/_feedback?view=changelog`, and it
marks every request the entry names as `shipped`, with a decision note pointing at the
entry. That is the moment a reader finds out their idea was built, which is the only reason
to ask for anything in the first place.

## Finding the duplicate before it is written

Two people reporting the same bug is normal, and a board full of the same request is worse
than no board. So a new request is checked against the existing ones before it is posted.

The check is plain word overlap, not a model call. Two requests that share most of their
meaningful words are probably the same request. The title counts for more than the body,
because a title is what someone chose to call the thing.

```
score = 0.65 × overlap(titles) + 0.35 × overlap(bodies)
```

A pair needs a score of at least `0.34` and at least two words in common to be suggested.
Words like "the", "please" and "add" are ignored, because they appear in almost every
request and would make every pair look similar.

That choice is deliberate:

- It answers in a millisecond, so it can run on every submission.
- It never sends a reader's words to a third party.
- It can be tested exactly, and it is.
- It can explain itself: the page says which words matched, not just a number.

The cost of being wrong is low in both directions. A missed duplicate is a request a person
merges later; a false suggestion is a line the reader ignores.

When a suggestion is close, the reader sees **Is this already asked for?** with the matching
requests and their vote counts. They can vote for one of those instead, or press **Mine is
different, post it** to continue. Nothing is blocked.

## GitHub issues

A team that already works in GitHub should not have to look somewhere else to see what
people are asking for. With `githubIssues` on, a new request opens an issue in the project's
connected repository, titled `[Request] …` or `[Bug] …` and labelled from the settings. The
issue links back to the request, and the request links to the issue.

The issue's fate then comes back through the existing webhook:

| In GitHub | On the board |
| --- | --- |
| Closed as completed | `shipped` |
| Closed as not planned | `declined` |
| Reopened | `open` |
| Closed as duplicate | Left alone, for a person to merge |

That last row is the important one. GitHub knows an issue is a duplicate but not which issue
it duplicates on the board, so guessing would put words in the team's mouth. A person merges
it, and the merge moves the votes.

Nothing here is required. A project without the GitHub App still has a board; it just keeps
the conversation in one place.

## The numbers

The dashboard's Feedback screen shows the live totals, and the API returns them:

```http
GET /api/v1/projects/:projectId/feedback/analytics
```

| Number | Why it is there |
| --- | --- |
| Requests, by kind and status | What the pile is made of |
| Votes, and votes in the last 30 days | Whether interest is growing |
| Shipped | Whether the board is answering anything |
| Median days to a decision | How long people wait to be told no, or yes |
| Top requests by votes | The prioritisation order, without an argument |
| Daily rows | A chart of last month that survives the requests being merged |

The median is used rather than the mean so that one request forgotten for a year cannot
distort the picture.

The daily rows are saved by a background job, one row per project per day, into
`feedback_metric`. They are written with an upsert, so a job that runs twice cannot
double-count. Saving them is what makes "is this growing?" answerable later, when the
requests they counted have been merged or deleted.

## Permissions

| Action | Needs |
| --- | --- |
| Read the board, the roadmap, the changelog, the numbers | `viewer` |
| Decide, merge, comment internally, write a changelog entry | `reviewer` |
| Turn the board on, change its settings | `admin` |

A reader on the public site is not a member of the project at all. They can post, vote and
comment, and they can see only what is public: a request waiting for moderation, an internal
comment, and a declined request's vote button are all invisible or refused.

## What this deliberately does not do

- **No MCP tools and no command-line commands.** A board is a conversation with readers, not
  a file to edit. An agent that could post as a reader would be a way to fake demand, so the
  API is the only way in and it needs a project token.
- **No email notifications.** The board is pull, not push. A reader who wants to know what
  happened comes back, or watches the issue on GitHub.
- **No separate feedback product.** One board per project, in the same database, behind the
  same permissions, so a self-hosted install has one thing to run.
