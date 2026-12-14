export type Segment = { kind: 'text'; text: string } | { kind: 'cite'; index: number };

export type Block =
  | { kind: 'paragraph'; segments: Segment[] }
  | { kind: 'list'; ordered: boolean; items: Segment[][] };

const marker = /\[(\d{1,3})\]/g;
const bullet = /^\s*[-*]\s+/;
const numbered = /^\s*\d+[.)]\s+/;

// Splits answer text into text and citation markers. A marker is kept as a citation only when
// it points at a source we actually received; anything else stays literal text so a model
// slip like "[7]" with three sources is visible rather than silently linked to nothing.
export function parseCitations(text: string, sourceCount: number): Segment[] {
  const segments: Segment[] = [];
  let last = 0;
  for (const match of text.matchAll(marker)) {
    const index = Number(match[1]);
    if (index < 1 || index > sourceCount) {
      continue;
    }
    if (match.index > last) {
      segments.push({ kind: 'text', text: text.slice(last, match.index) });
    }
    segments.push({ kind: 'cite', index });
    last = match.index + match[0].length;
  }
  if (last < text.length) {
    segments.push({ kind: 'text', text: text.slice(last) });
  }
  return mergeText(segments);
}

// Paragraphs are separated by blank lines; a paragraph whose lines all start with "-" or "1."
// becomes a list. That is all the structure the answer prompt asks the model for.
export function parseAnswer(text: string, sourceCount: number): Block[] {
  return text
    .split(/\n\s*\n/)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk): Block => {
      const lines = chunk.split('\n');
      const ordered = lines.every((line) => numbered.test(line));
      if (ordered || lines.every((line) => bullet.test(line))) {
        return {
          kind: 'list',
          ordered,
          items: lines.map((line) =>
            parseCitations(line.replace(ordered ? numbered : bullet, ''), sourceCount),
          ),
        };
      }
      return { kind: 'paragraph', segments: parseCitations(lines.join(' '), sourceCount) };
    });
}

function mergeText(segments: Segment[]): Segment[] {
  const merged: Segment[] = [];
  for (const segment of segments) {
    const previous = merged.at(-1);
    if (segment.kind === 'text' && previous?.kind === 'text') {
      previous.text += segment.text;
    } else {
      merged.push(segment);
    }
  }
  return merged;
}
