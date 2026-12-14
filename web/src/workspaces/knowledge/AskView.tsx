import { useId, useState, type SubmitEvent, type KeyboardEvent } from 'react';

import { Button } from '../../ui/Button';
import { StatusDot, type Tone } from '../../ui/Badge';
import { classNames } from '../../ui/classNames';
import { EmptyState, ErrorState } from '../../ui/states';
import { Answer, AnswerSkeleton } from './Answer';
import styles from './AskView.module.css';
import { useAskContext, type AskEntry } from './KnowledgeLayout';

const examples = [
  "How do I cancel a member's subscription?",
  'Why is a member not showing in search results?',
  'Can I host WordPress on my Brilliant Directories account?',
];

function entryTone(entry: AskEntry): Tone | 'pending' {
  if (entry.state === 'pending') return 'pending';
  if (entry.state === 'failed') return 'failed';
  return entry.result?.status === 'answered' ? 'approved' : 'review';
}

function QuestionForm({ onAsk }: { onAsk: (question: string) => void }) {
  const [question, setQuestion] = useState('');
  const hintId = useId();

  const submit = (event?: SubmitEvent) => {
    event?.preventDefault();
    const trimmed = question.trim();
    if (!trimmed) return;
    onAsk(trimmed);
    setQuestion('');
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      submit();
      event.preventDefault();
    }
  };

  return (
    <form className={styles.form} onSubmit={submit}>
      <div className={styles.inputRow}>
        <textarea
          className={styles.input}
          rows={2}
          placeholder="Ask about Brilliant Directories, e.g. how to import members from a CSV file"
          aria-label="Question"
          aria-describedby={hintId}
          value={question}
          onChange={(event) => {
            setQuestion(event.target.value);
          }}
          onKeyDown={onKeyDown}
        />
        <Button variant="primary" type="submit" disabled={!question.trim()}>
          Ask
        </Button>
      </div>
      <p id={hintId} className={styles.hint}>
        Enter to ask, Shift+Enter for a new line. Answers cite help center articles; anything the
        articles do not cover is escalated to a person.
      </p>
    </form>
  );
}

function History({
  entries,
  selected,
  onSelect,
}: {
  entries: AskEntry[];
  selected: AskEntry | undefined;
  onSelect: (key: string) => void;
}) {
  return (
    <nav className={styles.history} aria-label="Questions this session">
      <h2 className={styles.historyTitle}>This session</h2>
      <ul>
        {entries.map((entry) => (
          <li key={entry.key}>
            <button
              type="button"
              className={classNames(styles.historyItem, entry === selected && styles.historyActive)}
              aria-current={entry === selected ? 'true' : undefined}
              onClick={() => {
                onSelect(entry.key);
              }}
            >
              <StatusDot tone={entryTone(entry)} />
              <span className={styles.historyText}>{entry.question}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Detail({ entry, onRetry }: { entry: AskEntry; onRetry: () => void }) {
  if (entry.state === 'pending') {
    return <AnswerSkeleton question={entry.question} />;
  }
  if (entry.state === 'failed' || !entry.result) {
    return (
      <div className={styles.failed}>
        <h2 className={styles.failedQuestion}>{entry.question}</h2>
        <ErrorState error={entry.error} onRetry={onRetry} />
      </div>
    );
  }
  return <Answer question={entry.question} result={entry.result} />;
}

export function AskView() {
  const { entries, selected, select, ask, retry } = useAskContext();

  return (
    <div className={styles.view}>
      <QuestionForm onAsk={ask} />
      {entries.length === 0 ? (
        <div className={styles.empty}>
          <EmptyState>No questions yet. Ask one above, or start from an example:</EmptyState>
          <ul className={styles.examples}>
            {examples.map((example) => (
              <li key={example}>
                <Button
                  variant="ghost"
                  onClick={() => {
                    ask(example);
                  }}
                >
                  {example}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className={styles.split}>
          <History entries={entries} selected={selected} onSelect={select} />
          <div className={styles.detail}>
            {selected ? (
              <Detail
                entry={selected}
                onRetry={() => {
                  retry(selected);
                }}
              />
            ) : (
              <EmptyState>Select a question to see its answer.</EmptyState>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
