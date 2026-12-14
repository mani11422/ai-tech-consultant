import type { ReactNode } from 'react';

import styles from './scopes.module.css';

const headingTags = ['h2', 'h3', 'h4'] as const;

// The service writes the proposal in code with headings, bullet lists and paragraphs only, so
// that subset is all this renders. Everything becomes React text: no HTML is ever interpreted.
function blocks(markdown: string): ReactNode[] {
  const out: ReactNode[] = [];
  let bullets: string[] = [];
  const flush = () => {
    if (bullets.length === 0) return;
    out.push(
      <ul key={out.length}>
        {bullets.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>,
    );
    bullets = [];
  };

  for (const line of markdown.split('\n')) {
    if (line.startsWith('- ')) {
      bullets.push(line.slice(2));
      continue;
    }
    if (!line.trim()) continue;
    flush();
    const [, marks, text] = /^(#{1,3}) (.*)$/.exec(line) ?? [];
    const Tag = marks ? (headingTags[marks.length - 1] ?? 'h4') : 'p';
    out.push(<Tag key={out.length}>{text ?? line}</Tag>);
  }
  flush();
  return out;
}

export function ProposalTab({ markdown }: { markdown: string }) {
  return <article className={styles.proposal}>{blocks(markdown)}</article>;
}
