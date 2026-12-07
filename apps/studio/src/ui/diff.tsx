/** A unified diff, drawn with line numbers. Added and removed lines are marked with + and −. */

interface Line {
  sign: '+' | '-' | ' ';
  /** Position in the new file, or in the old one for a removed line. */
  number: number;
  text: string;
}

/** Splits a unified diff into blocks of numbered lines. */
export function parseDiff(diff: string): Line[][] {
  const blocks: Line[][] = [];
  let before = 0;
  let after = 0;
  for (const raw of diff.split('\n')) {
    const header = /^@@ -(\d+),\d+ \+(\d+),\d+ @@/.exec(raw);
    if (header) {
      before = Number(header[1]);
      after = Number(header[2]);
      blocks.push([]);
      continue;
    }
    const block = blocks.at(-1);
    const sign = raw[0];
    if (!block || (sign !== '+' && sign !== '-' && sign !== ' ')) continue;
    const text = raw.slice(1);
    if (sign === '-') block.push({ sign, text, number: before++ });
    else {
      block.push({ sign, text, number: after++ });
      if (sign === ' ') before++;
    }
  }
  return blocks;
}

const KINDS = {
  '+': { name: 'Added', line: 'ds-diff-line ds-diff-line--add' },
  '-': { name: 'Removed', line: 'ds-diff-line ds-diff-line--del' },
  ' ': { name: '', line: 'ds-diff-line' },
} as const;

export function Diff({ file, diff }: { file: string; diff: string }) {
  const blocks = parseDiff(diff);
  return (
    <figure className="ds-diff st-diff">
      <figcaption className="ds-diff-file ds-mono">{file}</figcaption>
      {blocks.length === 0 && (
        <p className="st-diff-none">There is no line-by-line comparison for this file.</p>
      )}
      {blocks.map((lines) => (
        <div className="st-diff-block" key={`${lines[0]?.number}-${lines.length}`}>
          {lines.map((line) => (
            <div className={KINDS[line.sign].line} key={`${line.sign}${line.number}`}>
              <span>{line.number}</span>
              <span aria-hidden="true">{line.sign === '-' ? '−' : line.sign}</span>
              <span>
                {KINDS[line.sign].name && <span className="ds-sr-only">{KINDS[line.sign].name}: </span>}
                {line.text || ' '}
              </span>
            </div>
          ))}
        </div>
      ))}
    </figure>
  );
}
