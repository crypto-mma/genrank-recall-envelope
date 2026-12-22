import { escape } from './views/html.ts';
import { shorten } from './views/parts.ts';

const wrap = (text: string, perLine: number, lines: number): string[] => {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    if (line && (line + word).length + 1 > perLine) {
      out.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  out.push(line);
  return out.slice(0, lines).map((value, at) => shorten(at === lines - 1 && out.length > lines ? `${value} …` : value, perLine + 6));
};

export interface OgCard {
  title: string;
  detail: string;
  count: number | null;
}

export function ogSvg({ title, detail, count }: OgCard): string {
  const color = count ? '#B93824' : '#1E6B47';
  const rows = wrap(title, 17, 3);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" font-family="Pretendard, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif">
<rect width="1200" height="630" fill="#FAF9F6"/>
<path d="M48 48h1104v534H48z" fill="none" stroke="#18181B" stroke-width="2"/>
<path d="m48 48 552 118L1152 48" fill="none" stroke="#E2DED5" stroke-width="2"/>
<text x="96" y="222" font-size="30" font-weight="700" fill="#18181B">리콜 봉투</text>
${rows.map((row, at) => `<text x="96" y="${306 + at * 76}" font-size="60" font-weight="700" fill="#18181B">${escape(row)}</text>`).join('\n')}
<text x="96" y="540" font-size="28" fill="#57534E">${escape(shorten(detail, 52))}</text>
${count === null ? '' : `<g transform="translate(1010 440) rotate(-8)" fill="none" stroke="${color}"><rect x="-96" y="-58" width="192" height="116" stroke-width="5"/><text y="-8" font-size="28" font-weight="700" text-anchor="middle" fill="${color}" stroke="none">${count ? '공표 확인' : '공표 없음'}</text><text y="38" font-size="38" font-weight="700" text-anchor="middle" fill="${color}" stroke="none">${count}건</text></g>`}
</svg>`;
}
