/**
 * `docs import`: bring an existing documentation site into MDX.new. The source folder is
 * only read; the new project is written somewhere else, with a report of what changed.
 */
import path from 'node:path';
import {
  type ImportNote,
  type ImportResult,
  importDocusaurus,
  importGitbook,
  importMintlify,
  importMkdocs,
  importNextra,
  importReadme,
} from '@mdxnew/importers';
import { bold, dim, shortPath, summary, UsageError } from '../report.ts';

const USAGE =
  'Usage: docs import <mkdocs|mintlify|gitbook|docusaurus|nextra|readme> <folder> --into <folder>';

export interface ImportCommandOptions {
  /** Where to write the new project. Defaults to `<folder>-mdxnew` beside the source. */
  into?: string;
  /** Write into a folder that already has files in it. */
  force?: boolean;
  /** Print the report as JSON instead of a summary. */
  json?: boolean;
}

export function importCommand(
  tool: string | undefined,
  folder: string | undefined,
  options: ImportCommandOptions,
): number {
  const importer =
    tool === 'mkdocs'
      ? importMkdocs
      : tool === 'mintlify'
        ? importMintlify
        : tool === 'gitbook'
          ? importGitbook
          : tool === 'docusaurus'
            ? importDocusaurus
            : tool === 'nextra'
              ? importNextra
              : tool === 'readme'
                ? importReadme
                : undefined;
  if (!importer) {
    const which = tool ? `"${tool}" is not supported` : 'No tool was given';
    throw new UsageError(
      `${USAGE}\n${which}: only mkdocs, mintlify, gitbook, docusaurus, nextra and readme can be imported.`,
    );
  }
  if (!folder) throw new UsageError(USAGE);

  const source = path.resolve(folder);
  const target = options.into ? path.resolve(options.into) : `${source}-mdxnew`;

  let result: ImportResult;
  try {
    result = importer({ root: source, out: target, force: options.force });
  } catch (error) {
    // The importer explains what went wrong in plain words; show it without a stack trace.
    if (!(error instanceof Error)) throw error;
    throw new UsageError(error.message);
  }

  if (options.json) {
    console.log(JSON.stringify(result.report, null, 2));
    return 0;
  }

  const total = (notes: ImportNote[]) => notes.reduce((sum, entry) => sum + (entry.count ?? 1), 0);
  const { report } = result;
  const warnings = total(report.warnings);
  const skipped = total(report.skipped);
  console.log(`${bold('Imported')} ${report.pages} pages from ${report.tool}  ${summary(0, warnings)}`);
  console.log(`  Files   ${result.files.length}`);
  if (skipped) console.log(dim(`  Left out ${skipped} things; the report says which.`));
  console.log(`  Folder  ${shortPath(target)}`);
  console.log(`  Report  ${shortPath(path.join(target, 'IMPORT-REPORT.md'))}`);
  return 0;
}
