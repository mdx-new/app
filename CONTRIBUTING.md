# Contributing to MDX.new

Thank you for being here. This project is meant to be built in the open, and that only works
if the door is actually open — so this file tries to answer every question before you have to
ask it.

You do not need permission to start. Open an issue or send a pull request.

By taking part you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).

## Contents

- [Ways to help that are not code](#ways-to-help-that-are-not-code)
- [Getting set up](#getting-set-up)
- [The checks](#the-checks)
- [Finding something to work on](#finding-something-to-work-on)
- [Making a change](#making-a-change)
- [Commit messages](#commit-messages)
- [The sign-off](#the-sign-off)
- [What a reviewer looks for](#what-a-reviewer-looks-for)
- [Adding a dependency](#adding-a-dependency)
- [Changing the documentation](#changing-the-documentation)
- [Reporting a bug](#reporting-a-bug)
- [Reporting a security problem](#reporting-a-security-problem)
- [Making a release](#making-a-release)
- [How decisions get made](#how-decisions-get-made)

## Ways to help that are not code

The most useful contribution is often not a patch.

- **Tell us the documentation is wrong.** A confusing sentence is a bug. Open an issue with
  the page and what you expected.
- **Try it on your own docs.** Point `docs build` at a real project and report what broke.
  This finds more than any test suite.
- **Answer a question in an issue.** Someone else has the same one.
- **Improve an error message.** If a message made you read the source to understand it, that
  is worth a pull request on its own.
- **Disagree with a design decision.** Open an issue and argue it. The reasoning is written
  down in `architecture/` precisely so it can be challenged.

## Getting set up

You need **Node 24 or newer** and **pnpm 12**. Nothing else: no database, no Docker, no
services. Fork and clone the repository, then:

```bash
pnpm install
pnpm dev
```

`pnpm dev` writes a `.env` with a generated `APP_SECRET`, builds the dashboard, and starts
the server. It prints a setup token; open the address it names and paste the token to
create the first account.

To work on the documentation site alone, without the server:

```bash
pnpm cli dev --root apps/docs
```

That serves the docs at `http://127.0.0.1:4321` and reloads when you save a file.

More detail is in [Work on MDX.new](apps/docs/docs/local-development.md). To run it in a
container instead, see [`deploy/README.md`](deploy/README.md).

## The checks

CI runs these, and so should you before you push:

```bash
pnpm check     # type check, lint, tests
pnpm build     # the dashboard
pnpm cli check --root apps/docs   # the documentation's own links and front matter
```

`pnpm check` is the one that matters. It runs `tsc`, Biome and Vitest, and takes under a
minute on a recent laptop, plus the browser tests.

Some tests open the built sample site in real browsers. Install them once:

```bash
pnpm exec playwright install chromium firefox webkit
```

Without them those tests are reported as skipped, not passed.

Useful while working:

```bash
pnpm test --watch                 # tests, re-running on save
pnpm vitest run apps/server/test/feedback.test.ts   # one file
pnpm format                       # fix formatting and import order
```

Formatting is not a matter of taste here: Biome decides, and `pnpm format` applies it. If CI
complains about formatting, run `pnpm format` and commit the result.

## Finding something to work on

Issues labelled `good first issue` are meant to be self-contained: one behaviour, and a test
that shows you are done. `help wanted` marks work a maintainer would like to hand over. The
[roadmap](ROADMAP.md) also marks good places to start.

If you want to work on something that is not an issue yet, **open the issue first** and say
what you plan to do. That is not a permission gate; it is so two people do not build the same
thing in parallel, and so you find out early if the design has already been decided against.

## Making a change

1. **Fork and branch.** `git switch -c fix/sidebar-collapse-on-resize`. Use a prefix:
   `feat/`, `fix/`, `docs/`, `refactor/`, `test/`, `perf/`, `chore/`.
2. **Write the test first where it makes sense.** A bug fix should come with a test that
   fails before it and passes after. A new behaviour should come with a test that describes
   it.
3. **Keep the change small.** One concern per pull request. If the description needs the word
   "and", it is probably two pull requests.
4. **Run `pnpm check`.**
5. **Open the pull request** and fill in the template. Say what changed, why, and how you
   verified it.

Draft pull requests are welcome. Open one early if you want feedback on the direction before
you finish.

### What makes a pull request easy to merge

- It does one thing.
- It has a test, or an explanation of why a test is not possible.
- It does not reformat unrelated files.
- It explains the reasoning in comments where the code is not self-evident. Comments here are
  written for a reader who is not a specialist: say *why*, not *what*.
- It updates the documentation if it changes behaviour a user can see.

### What will be pushed back on

- A new runtime dependency without a reason. See [Adding a dependency](#adding-a-dependency).
- A feature that only works when a paid service is configured.
- Anything that makes the self-hosted product worse than a hosted one. Self-hosting gets
  every feature; see [`GOVERNANCE.md`](GOVERNANCE.md).
- Clever code where plain code would do. This codebase prefers a boring function with a
  comment over an abstraction.

## Commit messages

[Conventional Commits](https://www.conventionalcommits.org/), so history reads consistently
and a changelog can be written from it.

```
<type>(<optional scope>): <subject>

<why this change is needed, wrapped at 72 columns>

Signed-off-by: Your Name <you@example.com>
```

- **Subject:** imperative, lowercase, no full stop, 72 characters or fewer.
  `fix: keep the sidebar open after a resize`, not `Fixed sidebar bug.`
- **Body:** explain *why*. The diff already shows *what*.
- **Types:** `feat`, `fix`, `docs`, `refactor`, `test`, `perf`, `build`, `ci`, `chore`,
  `revert`.

One logical change per commit. A commit that needs "and" in the subject should be two.

## The sign-off

Every commit needs a `Signed-off-by` line. This is the
[Developer Certificate of Origin](https://developercertificate.org/), and it is the whole
agreement:

> By making a contribution to this project, I certify that I have the right to submit it under
> the project's licence.

There is **no CLA**. You keep the copyright to your work; you grant the project the licence in
`LICENSE`, which is Apache-2.0. That is deliberate: a contributor licence agreement that lets
one company relicense everyone's work is exactly the kind of thing this project exists to
avoid.

`git commit -s` adds the line for you. If you forget, `git rebase --signoff HEAD~3` fixes the
last three commits.

CI checks that every commit in a pull request is signed off.

## What a reviewer looks for

In order:

1. **Does it do what it says?** The description and the diff agree.
2. **Is it tested?** A test that would fail without the change.
3. **Is it safe?** No new way to read a page someone should not read, no new place a secret
   could be logged, no new code path that runs content from a repository.
4. **Is it in the right place?** The module boundaries in `tooling/boundaries.test.ts` are not
   suggestions.
5. **Will someone understand it in a year?** Names, comments, and a commit message that
   explains the reasoning.

A reviewer may ask for a change and be wrong. Say so, with the reason. That is a normal part
of the process, not a confrontation.

## Adding a dependency

The project keeps its dependency list short on purpose. Every runtime dependency is code you
have to trust, upgrade and explain to someone self-hosting.

Before adding one, ask:

1. **Can the standard library do it?** Node 24 has `fetch`, `crypto`, `test`, `loadEnvFile`
   and a working `URL`. Many small packages are no longer needed.
2. **Is it one function?** Then write the function. It will be about twenty lines and you will
   own it.
3. **Is it maintained?** Look at the last release date and the open issue count.
4. **What does it pull in?** `pnpm why <package>` shows the tree.
5. **What is its licence?** It must be permissive (Apache-2.0, MIT, ISC, BSD, 0BSD). Copyleft
   in a runtime dependency is a problem for the people embedding this in their product.

`tooling/dependencies.test.ts` holds the list of every third-party runtime dependency. Adding
one means editing that list, which is the point: it makes the decision visible in the diff
instead of buried in a lockfile.

`pnpm run sbom` writes a CycloneDX bill of materials for the whole dependency tree to
`dist/sbom.cdx.json` (or a path you give it). It reads `pnpm-lock.yaml`, needs no network,
and is sorted with no timestamp, so two runs give the same bytes and you can diff it.

## Changing the documentation

The documentation is a MDX.new site in [`apps/docs/docs`](apps/docs/docs). To change it:

```bash
pnpm cli dev --root apps/docs
```

Then edit the Markdown. `pnpm cli check --root apps/docs` finds broken links and front matter
mistakes, and CI runs it.

Write for someone who is not a developer where you can. Explain the reasoning, not just the
mechanics. A table is usually better than a paragraph for a list of options.

## Reporting a bug

Open a new issue and choose **Something is broken**.
The most useful things you can include:

- What you ran, and what happened instead.
- The date or commit of the code you are running, and your Node version.
- Whether it happens with `examples/kestrel`, which is the sample site in this repository.
  If it does, the bug is ours and not your content's.

## Reporting a security problem

**Do not open a public issue.** See [`SECURITY.md`](SECURITY.md) for the private address and
what to expect.

## Making a release

For maintainers. A release is made by pushing a version tag from an up-to-date `main`:

```bash
git switch main && git pull
git tag -a v0.1.0 -m "v0.1.0"
git push origin v0.1.0
```

The release workflow then runs every check again, publishes a container image to the GitHub
Container Registry (`ghcr.io/<owner>/<repository>:0.1.0`, and `latest`), and creates a release
page listing the changes. A tag such as `v0.1.0-rc.1` is marked as a pre-release and does not
become `latest`.

Versions follow [semantic versioning](https://semver.org). Before 1.0, a change that breaks
existing sites or settings raises the middle number and says how to upgrade. A published tag is
never moved; fix a mistake with a new version.

The image is built for 64-bit Intel and AMD machines. On a new package, check its visibility in
the registry settings: GitHub creates it as private.

## How decisions get made

See [`GOVERNANCE.md`](GOVERNANCE.md). The short version: anyone can propose, the reasoning is
written down in `architecture/` and `product/`, and a maintainer decides after a comment
period. Decisions are recorded so they can be argued with later.
