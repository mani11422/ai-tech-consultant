import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { PromptNotFound } from '../errors.js';

export interface Prompt {
  name: string;
  version: number;
  text: string;
}

export function promptRef(prompt: Prompt): string {
  return `${prompt.name}.v${String(prompt.version)}`;
}

export async function loadPrompt(
  promptsDir: string,
  name: string,
  version: number,
): Promise<Prompt> {
  const file = path.join(promptsDir, `${name}.v${String(version)}.md`);
  try {
    const text = await readFile(file, 'utf8');
    return { name, version, text: text.trim() };
  } catch {
    throw new PromptNotFound(`prompt ${name}.v${String(version)} not found in ${promptsDir}`);
  }
}
