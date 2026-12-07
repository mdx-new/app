/** What an import did, and what it could not do. */

export interface ImportNote {
  /** File in the new project, relative to it. */
  file: string;
  /** Line in the source file, when one line is to blame. */
  line?: number;
  message: string;
  /** How many times this happened in that file (the note is written once). */
  count?: number;
}

export interface ImportReport {
  /** The tool the pages came from. */
  tool: string;
  /** Where the source project was. */
  source: string;
  /** Where the new project was written. */
  target: string;
  pages: number;
  assets: number;
  /** Counts of what was translated, by name ("admonitions", "tabs"). */
  converted: Record<string, number>;
  /** Things left out, each with a reason. */
  skipped: ImportNote[];
  /** Things kept that a person should look at. */
  warnings: ImportNote[];
}

/** Adds one note, folding a repeat of the same message in the same file into a count. */
export function note(list: ImportNote[], file: string, message: string, line?: number): void {
  const found = list.find((entry) => entry.file === file && entry.message === message);
  if (found) {
    found.count = (found.count ?? 1) + 1;
    return;
  }
  list.push(line === undefined ? { file, message, count: 1 } : { file, line, message, count: 1 });
}

/** The report a person reads, as Markdown. Also written beside the imported pages. */
export function reportMarkdown(report: ImportReport): string {
  const lines: string[] = [
    `# Import report: ${report.tool}`,
    '',
    `From \`${report.source}\` into \`${report.target}\`.`,
    '',
    `- **${report.pages}** pages and **${report.assets}** other files were imported.`,
  ];
  const converted = Object.entries(report.converted).sort(([a], [b]) => a.localeCompare(b));
  if (converted.length)
    lines.push(`- Translated: ${converted.map(([name, count]) => `${count} ${name}`).join(', ')}.`);
  lines.push(
    `- **${report.skipped.reduce((sum, entry) => sum + (entry.count ?? 1), 0)}** things were left out.`,
    `- **${report.warnings.reduce((sum, entry) => sum + (entry.count ?? 1), 0)}** things need a look.`,
  );

  const section = (title: string, entries: ImportNote[], empty: string) => {
    lines.push('', `## ${title}`, '');
    if (!entries.length) {
      lines.push(empty);
      return;
    }
    for (const entry of entries) {
      const where = entry.line === undefined ? entry.file : `${entry.file}:${entry.line}`;
      const many = entry.count && entry.count > 1 ? ` (${entry.count} times)` : '';
      lines.push(`- \`${where}\` ${entry.message}${many}`);
    }
  };
  section('Left out', report.skipped, 'Nothing.');
  section('Needs a look', report.warnings, 'Nothing.');
  lines.push('');
  return lines.join('\n');
}
