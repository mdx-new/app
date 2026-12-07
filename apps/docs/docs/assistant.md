---
title: Add an assistant that answers from your docs
description: Turn on the Ask box, choose a model, watch the cost and keep private pages private.
pageType: how-to
---

Readers can ask a question in their own words and get an answer built from your documentation,
with links to the pages it came from. When the answer is not in the docs, it says so instead of
guessing.

The assistant needs a server, because it calls a model with a key that must stay secret. A
static site has no Ask box.

## Turn it on

1. Say that the site has an assistant, in `docs.config.json`:

   ```json title="docs.config.json"
   { "assistant": true }
   ```

2. Publish the site to your server with `docs deploy`, or connect a repository.
3. In the dashboard, open your project and choose **Assistant**.
4. Choose a provider, type the model name, and paste an API key.
5. Choose **Save**, then open the site. An **Ask** button appears in the top bar, beside search.

The key is encrypted before it is stored and is never shown again. To replace it, type a new
one; to remove it, save an empty key.

## Which model

| Provider | Address it calls | The model it suggests |
| --- | --- | --- |
| Anthropic | `api.anthropic.com` | `claude-sonnet-4-5` |
| OpenAI | `api.openai.com` | `gpt-4.1-mini` |
| Google | `generativelanguage.googleapis.com` | `gemini-2.5-flash` |
| OpenAI-compatible | any address you give | `llama3.1` |

The last row covers a model running on your own machine, a gateway in front of several
providers, or a provider we do not list. Give the base address, for example
`http://localhost:11434/v1`.

## What it costs

You pay the provider directly. There is no credit meter and no markup: the dashboard shows what
the provider charged, worked out from the tokens used and the prices you enter.

| Field | Meaning |
| --- | --- |
| Input price | Micros per million input tokens (a micro is one millionth of a unit of currency) |
| Output price | Micros per million output tokens |
| Monthly cap | Stop answering once this month's cost reaches it. Leave it empty for no cap |

The prices start at each provider's published list price, so change them if you have a
different rate. The **Usage** panel shows this month's questions, tokens and cost, with a
warning at 80% of the cap. Once the cap is reached, questions are refused with a short message
until the next month starts.

## What it will not do

| Rule | Why |
| --- | --- |
| Answers come only from your pages | The model is given the matching sections and told to use nothing else |
| Every claim carries a citation | An answer whose links do not point at pages that were actually read is thrown away and replaced with the closest pages |
| It says when it does not know | No match, a failed check or a spent budget all end in "I could not find this", never a guess |
| No images, no HTML | Answers are drawn as text, so a model cannot inject markup into your page |
| Links stay on your site | A link to anywhere else is removed |

## Privacy

| What | Where it goes |
| --- | --- |
| Your API key | Encrypted in the database, never sent to the browser |
| The question | Sent to the provider you chose, and to nobody else |
| The pages used | Sent to the provider, cut to the sections that matched |
| The conversation | Not stored, unless you turn on **Store conversations**; then kept for 30 days, with email addresses, keys and tokens replaced |
| The server log | The question is not written to it; a failure is logged without the question |

**Store conversations** keeps each question and answer so you can read what readers ask. It is
off by default. When it is on, both are stored with email addresses, keys and tokens replaced,
and removed after 30 days.

## Access rules still apply

The assistant searches only the pages the reader may open. A reader who has not signed in
cannot be answered from a private page, and the page cannot appear in the sources, the
suggestions or the count of matches. This is the same rule that governs search, the Markdown
copies and MCP.

## Limits

| Limit | Value |
| --- | --- |
| Length of a question | 1,000 characters |
| Questions from one address | 20 every 10 minutes |
| Questions for one project | 200 every 10 minutes |
| Questions answered at once | 4; a fifth is told to try again shortly |
| Pages read for one answer | 6, at most 9,000 characters in total |
| Time for one answer | 30 seconds |

A reader who reaches a limit is told to try again shortly. Nothing is charged for a question
that was refused.

## Turning it off

Set `"assistant": false`, or switch it off on the **Assistant** screen. The Ask button
disappears and `/_ask` stops answering. The key and the usage record are kept, so turning it
back on needs no new key.
