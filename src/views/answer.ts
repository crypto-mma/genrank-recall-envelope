import { recallWordsIn } from '../recalls/match.ts';
import { escape, html, Raw } from './html.ts';

const PREVIEW_LINES = 7;

/** Marks recall words after escaping, so an answer can never inject markup. */
const marked = (line: string, words: string[]) =>
  escape(line)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*\*/g, '')
    .replace(/리콜|판매\s*중지|행정\s*처분|결함|회수/g, (word) => (words.includes(word.replace(/\s+/g, '')) ? `<mark>${word}</mark>` : word));

/** Plain lines out of an answer's markdown. Words stay as written; emoji, link targets and table rules go. */
export function answerLines(text: string): string[] {
  return text
    .replace(/\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F?|\uFE0F|\u20E3/gu, '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/!?\[((?:[^[\]]|\[[^\]]*\])*)\]\([^)\s]*\)/g, '$1')
    .split('\n')
    .filter((line) => !/^[\s|:*_-]*$/.test(line))
    .map((line) => {
      const row = line.trim();
      if (row.startsWith('|')) return row.split('|').map((cell) => cell.trim()).filter(Boolean).join(' · ');
      return row.replace(/^#{1,6}\s*(.+)$/, (_, title: string) => `**${title.replaceAll('**', '')}**`).replace(/^[*-]\s+/, '· ').replace(/^>\s*/, '');
    });
}

/** Opens in full when a recall word sits below the fold, so a mention is never hidden. */
export function answerBody(text: string): Raw {
  const words = recallWordsIn(text);
  const lines = answerLines(text).map((line) => marked(line, words));
  const rest = lines.slice(PREVIEW_LINES);
  const block = (part: string[]) => new Raw(part.map((line) => `<p>${line}</p>`).join(''));
  return html`<div class="quote">${block(lines.slice(0, PREVIEW_LINES))}${
    rest.length ? html`<details${new Raw(rest.some((line) => line.includes('<mark>')) ? ' open' : '')}><summary>답변 이어서 보기</summary>${block(rest)}</details>` : null
  }</div>`;
}
