import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';

import type { QueryResult, Screenshot, Source } from '../../api/knowledge';
import { Badge } from '../../ui/Badge';
import { classNames } from '../../ui/classNames';
import { ExternalIcon } from '../../ui/icons';
import { SkeletonLine } from '../../ui/states';
import styles from './Answer.module.css';
import { parseAnswer, type Segment } from './citations';

const sourceAnchor = (requestId: string, index: number) => `${requestId}-source-${String(index)}`;

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

interface CitationProps {
  requestId: string;
  sources: Source[];
  active: number | null;
  onActivate: (index: number | null) => void;
}

function CitationLink({ index, ...cite }: CitationProps & { index: number }) {
  const source = cite.sources[index - 1];
  return (
    <a
      href={`#${sourceAnchor(cite.requestId, index)}`}
      className={classNames(styles.cite, cite.active === index && styles.citeActive)}
      aria-label={`Source ${String(index)}${source ? `: ${source.title}` : ''}`}
      onMouseEnter={() => {
        cite.onActivate(index);
      }}
      onMouseLeave={() => {
        cite.onActivate(null);
      }}
      onFocus={() => {
        cite.onActivate(index);
      }}
      onBlur={() => {
        cite.onActivate(null);
      }}
    >
      {index}
    </a>
  );
}

const trailingPunctuation = /^[.,;:!?)]+/;

// A run of markers and the punctuation right after it stay on one line, so "[1][2]." never
// leaves the full stop alone at the start of the next line.
function Segments({ segments, ...cite }: CitationProps & { segments: Segment[] }) {
  const nodes: ReactNode[] = [];
  let i = 0;
  while (i < segments.length) {
    const start = i;
    const run: number[] = [];
    for (let s = segments[i]; s?.kind === 'cite'; s = segments[++i]) {
      run.push(s.index);
    }
    if (run.length === 0) {
      const text = segments[i];
      nodes.push(text?.kind === 'text' ? text.text : null);
      i++;
      continue;
    }
    const next = segments[i];
    const punctuation =
      next?.kind === 'text' ? (trailingPunctuation.exec(next.text)?.[0] ?? '') : '';
    nodes.push(
      <span key={start} className={styles.citeRun}>
        {run.map((index, j) => (
          <CitationLink key={j} index={index} {...cite} />
        ))}
        {punctuation}
      </span>,
    );
    if (next?.kind === 'text' && punctuation) {
      nodes.push(next.text.slice(punctuation.length));
      i++;
    }
  }
  return nodes;
}

export function AnswerText({ text, ...cite }: CitationProps & { text: string }) {
  const blocks = parseAnswer(text, cite.sources.length);
  return (
    <div className={styles.answerText}>
      {blocks.map((block, i) => {
        if (block.kind === 'paragraph') {
          return (
            <p key={i}>
              <Segments segments={block.segments} {...cite} />
            </p>
          );
        }
        const List = block.ordered ? 'ol' : 'ul';
        return (
          <List key={i}>
            {block.items.map((item, j) => (
              <li key={j}>
                <Segments segments={item} {...cite} />
              </li>
            ))}
          </List>
        );
      })}
    </div>
  );
}

function SourceList({ requestId, sources, active }: Omit<CitationProps, 'onActivate'>) {
  if (sources.length === 0) {
    return <p className={styles.asideEmpty}>No source was strong enough to cite.</p>;
  }
  return (
    <ol className={styles.sources}>
      {sources.map((source, i) => {
        const index = i + 1;
        return (
          <li
            key={source.id}
            id={sourceAnchor(requestId, index)}
            className={classNames(styles.source, active === index && styles.sourceActive)}
          >
            <span className={styles.sourceIndex}>{index}</span>
            <div className={styles.sourceBody}>
              <a href={source.url} target="_blank" rel="noreferrer" className={styles.sourceTitle}>
                {source.title}
                <ExternalIcon className={styles.externalIcon} />
              </a>
              {source.section ? (
                <span className={styles.sourceSection}>{source.section}</span>
              ) : null}
              <span className={styles.sourceDomain}>{domainOf(source.url)}</span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Screenshots({ images }: { images: Screenshot[] }) {
  return (
    <ul className={styles.shots}>
      {images.map((image) => (
        <li key={image.url} className={styles.shot}>
          <a href={image.url} target="_blank" rel="noreferrer" className={styles.thumbLink}>
            <img src={image.url} alt="" loading="lazy" className={styles.thumb} />
          </a>
          <p className={styles.shotSummary}>{image.summary}</p>
        </li>
      ))}
    </ul>
  );
}

function StatusLine({ result }: { result: QueryResult }) {
  return (
    <div className={styles.status}>
      {result.status === 'answered' ? (
        <Badge tone="approved">Answered</Badge>
      ) : (
        <Badge tone="review">Insufficient evidence</Badge>
      )}
      {result.escalation_id ? (
        <Link to={`/knowledge/escalations/${result.escalation_id}`} className={styles.escalated}>
          <Badge tone="failed">Escalated #{result.escalation_id}</Badge>
        </Link>
      ) : null}
    </div>
  );
}

function Metadata({ result }: { result: QueryResult }) {
  return (
    <dl className={styles.meta}>
      <div>
        <dt>model</dt>
        <dd>{result.model}</dd>
      </div>
      <div>
        <dt>prompt</dt>
        <dd>{result.prompt_version}</dd>
      </div>
      <div>
        <dt>latency</dt>
        <dd>{result.latency_ms.toLocaleString('en-US')} ms</dd>
      </div>
      <div>
        <dt>request</dt>
        <dd className={styles.selectable}>{result.request_id}</dd>
      </div>
    </dl>
  );
}

export function Answer({ question, result }: { question: string; result: QueryResult }) {
  const [active, setActive] = useState<number | null>(null);
  const cite = { requestId: result.request_id, sources: result.sources, active };

  return (
    <article className={styles.layout} aria-label="Answer">
      <div className={styles.main}>
        <h2 className={styles.question}>{question}</h2>
        <StatusLine result={result} />
        <AnswerText text={result.answer} onActivate={setActive} {...cite} />
        <Metadata result={result} />
      </div>
      <aside className={styles.aside}>
        <section aria-label="Sources">
          <h3 className={styles.asideTitle}>Sources</h3>
          <SourceList {...cite} />
        </section>
        {result.images.length > 0 ? (
          <section aria-label="Screenshots">
            <h3 className={styles.asideTitle}>Screenshots</h3>
            <Screenshots images={result.images} />
          </section>
        ) : null}
      </aside>
    </article>
  );
}

export function AnswerSkeleton({ question }: { question: string }) {
  return (
    <article className={styles.layout} aria-label="Answer" aria-busy="true">
      <div className={styles.main}>
        <h2 className={styles.question}>{question}</h2>
        <div className={styles.skeletonStack}>
          <SkeletonLine width="20%" style={{ height: 'var(--space-5)' }} />
          <SkeletonLine width="96%" />
          <SkeletonLine width="92%" />
          <SkeletonLine width="88%" />
          <SkeletonLine width="60%" />
          <SkeletonLine width="94%" style={{ marginTop: 'var(--space-3)' }} />
          <SkeletonLine width="72%" />
        </div>
      </div>
      <aside className={styles.aside}>
        <h3 className={styles.asideTitle}>Sources</h3>
        <div className={styles.skeletonStack}>
          <SkeletonLine width="85%" />
          <SkeletonLine width="50%" />
          <SkeletonLine width="80%" style={{ marginTop: 'var(--space-3)' }} />
          <SkeletonLine width="45%" />
        </div>
      </aside>
    </article>
  );
}
