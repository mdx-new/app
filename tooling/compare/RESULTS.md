# Build comparison: MDX.new against Docusaurus, Starlight, Fumadocs and Zensical

Generated 2026-12-07 by `tooling/compare.ts`. Re-run with `pnpm benchmark:compare 1000`.

## Machine

- OS: Darwin 27.3.0 (arm64)
- Node: v26.8.2
- Load average when the run ended: 6.9 (a shared laptop; see the caveats)
- CPU: Apple M5
- Memory: 16 GB

## Method

- One neutral site of 1000 pages (plus a home page), the same Markdown for every tool: headings, paragraphs, fenced code, tables, internal links, an image and an admonition. Admonition syntax is each tool's own; everything else is identical.
- Each tool is installed in a scratch folder outside the repository and built on its own, one at a time, 3 times (the table shows the median). Cold means the output and the tool's caches are deleted before every run.
- Install time is not counted. Wall time is around the whole build command.
- Peak memory is the maximum resident set size reported by `/usr/bin/time -l` (macOS). It is the whole process, including the toolchain that ran the build.
- Output is every file the tool wrote. The page figure is gzipped HTML for `page-100` plus the CSS and JavaScript that page references, each gzipped once.

## Results

| Tool       | Version         | Cold build            | Peak memory | Output files | Output size | Page HTML+CSS+JS (gzip) |
| ---------- | --------------- | --------------------- | ----------- | ------------ | ----------- | ----------------------- |
| MDX.new    | this repository | 1.47 s (1.41–1.55)    | 267 MB      | 2070         | 18.9 MB     | 29.5 KB                 |
| Docusaurus | 3.10.2          | 14.72 s (14.55–15.58) | 2695 MB     | 2018         | 16.2 MB     | 238.2 KB                |
| Starlight  | 0.43.2          | 5.40 s (5.08–5.73)    | 990 MB      | 2038         | 170.1 MB    | 34.7 KB                 |
| Fumadocs   | 16.20.0         | 15.48 s (15.02–16.55) | 967 MB      | 5038         | 618.4 MB    | 296.0 KB                |
| Zensical   | 0.1.5           | 4.32 s (4.24–4.39)    | 451 MB      | 1015         | 303.7 MB    | 92.0 KB                 |

## What is comparable, and what is not

The content is the same, but the tools are not doing the same work.

- Each tool runs with its default theme and default plugins. That means different amounts of client JavaScript, different search, different syntax highlighting and different image handling. MDX.new optimises images and writes a search index; Docusaurus and Starlight ship their own larger bundles; Zensical is a Python static site generator with a much smaller client.
- Minification, code splitting and caching differ. Docusaurus and Next.js cache heavily between runs; the caches are deleted first, but their internal caches still work differently within one build.
- Peak memory includes the runtime that ran the build (Node or Python), not only the site generator.
- Starlight and Fumadocs are frameworks around Astro and Next.js, so their numbers are partly those frameworks' numbers.
- The machine is a shared laptop running other programs, so timings vary between runs (the bracket shows the lowest and highest of the runs). Differences smaller than about twice are noise; only large gaps mean much.
- MDX.new ran through `tsx` from this repository, which adds its startup cost, rather than as a compiled binary.
- One machine, no browser, no user traffic. These are build numbers, not reader speed. Read them as a rough order of magnitude, not a ranking.
