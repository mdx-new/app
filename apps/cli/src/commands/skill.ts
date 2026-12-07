/**
 * `docs skill`: the instructions an agent needs to write this documentation.
 *
 * A coding agent works better with a skill file than with a paragraph in a prompt, because
 * the file is loaded only when it is relevant and it can name the exact command. This
 * command prints that file, and `--install` puts it where Claude Code and Codex look.
 *
 * Nothing is overwritten silently: an existing AGENTS.md is left alone and the command says
 * so, because that file usually holds rules a person wrote.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { authoringAgentsSection, authoringSkill, skillSlug } from '@mdxnew/mcp';
import { bold, dim, UsageError } from '../report.ts';

export interface SkillOptions {
  root: string;
  /** The site's name, from docs.config.json. */
  name: string;
  /** The folder the documentation is in, relative to the root. */
  contentDir: string;
  /** Write the files instead of printing them. */
  install: boolean;
  /** Which agent to install for. `all` writes both. */
  agent: 'claude' | 'codex' | 'all';
  /** Replaced in tests. */
  write?: (file: string, content: string) => void;
}

/** Where Claude Code looks for a skill, relative to the project root. */
export function claudeSkillPath(name: string): string {
  return path.join('.claude', 'skills', `${skillSlug(name)}-authoring`, 'SKILL.md');
}

export async function skillCommand(options: SkillOptions): Promise<number> {
  const text = authoringSkill({
    name: options.name,
    contentDir: options.contentDir,
    command: 'npx docs mcp --write',
  });
  if (!options.install) {
    console.log(text);
    return 0;
  }

  const write = options.write ?? ((file: string, content: string) => writeFileSync(file, content));
  const wanted = options.agent === 'all' ? ['claude', 'codex'] : [options.agent];

  if (wanted.includes('claude')) {
    const file = path.join(options.root, claudeSkillPath(options.name));
    mkdirSync(path.dirname(file), { recursive: true });
    write(file, text);
    console.log(`${bold('Wrote')} ${path.relative(options.root, file)}`);
  }

  if (wanted.includes('codex')) {
    const file = path.join(options.root, 'AGENTS.md');
    const section = authoringAgentsSection({ name: options.name, contentDir: options.contentDir });
    if (!existsSync(file)) {
      write(file, `# ${options.name}\n\n${section}`);
      console.log(`${bold('Wrote')} AGENTS.md`);
    } else if (readFileSync(file, 'utf8').includes('## Documentation')) {
      console.log(dim('AGENTS.md already has a Documentation section, so it was left alone.'));
    } else {
      // Appending is safe: the file keeps what a person wrote and gains one section.
      write(file, `${readFileSync(file, 'utf8').trimEnd()}\n\n${section}`);
      console.log(`${bold('Added')} a Documentation section to AGENTS.md`);
    }
  }

  console.log(dim('Start the tools with `npx docs mcp --write`.'));
  return 0;
}

/** The name and folder a project uses, read from its configuration. */
export function skillSettings(project: { config: { name: string }; contentDir: string; root: string }) {
  const contentDir = path.relative(project.root, project.contentDir).split(path.sep).join('/');
  return { name: project.config.name, contentDir: contentDir || '.' };
}

export function checkAgent(value: string | undefined): SkillOptions['agent'] {
  if (value === undefined || value === 'all') return 'all';
  if (value === 'claude' || value === 'codex') return value;
  throw new UsageError('--agent must be claude, codex or all.');
}
