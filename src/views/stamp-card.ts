import type { BoxLine } from '../box.ts';
import { html, type Raw } from './html.ts';
import { dotted, shorten, stampWords, type Tone } from './parts.ts';

/** The site's colours as plain values: a picture that travels alone cannot read the stylesheet. */
const PAPER = { ground: '#FAF8F4', envelope: '#FFFDF9', flap: '#F3EDE2', line: '#CFC6B7', ink: '#1A1917', soft: '#57534A' };
const INK: Record<Tone, string> = { same: '#E11D48', brand: '#57534A', clear: '#0F766E' };
const SANS = "'Pretendard Variable', Pretendard, 'Apple SD Gothic Neo', 'Noto Sans KR', 'Malgun Gothic', sans-serif";
const MOST = 5;
const ROW = 134;

/** What goes on the stamp of a kept product: a number that matches says more than a name that does. */
function wordsFor({ match, hit, kept }: BoxLine): { tone: Tone; big: string; under: string } {
  if (hit) return { tone: 'same', big: '번호 일치', under: dotted(hit.published_date) };
  if (kept && !match.sameProduct.length) return { tone: 'brand', big: '번호 확인', under: dotted(kept.published_date) };
  return stampWords(match);
}

/** The envelope as one 1080x1350 picture for a chat room or a listing. app.js turns it into a PNG file. */
export function stampCard(options: { lines: BoxLine[]; ranks: (string | null)[]; noticesAt: string; week: string; host: string }): string {
  const { lines, ranks, noticesAt, week, host } = options;
  const shown = lines.slice(0, MOST);
  const words = shown.map(wordsFor);
  const same = words.filter(({ tone }) => tone === 'same').length;
  const top = 430 + ((MOST - shown.length) * ROW) / 2;
  const row = (line: BoxLine, at: number): Raw => {
    const { tone, big, under } = words[at] as ReturnType<typeof wordsFor>;
    const y = top + at * ROW;
    const rank = ranks[at];
    return html`<g>
<path d="M130 ${y}H950" stroke="${PAPER.line}" stroke-width="3" stroke-dasharray="10 9"/>
<text x="130" y="${y + (rank ? 62 : 80)}" font-size="42" font-weight="700" fill="${PAPER.ink}">${shorten(line.name, 15)}</text>
${rank ? html`<text x="130" y="${y + 106}" font-size="27" fill="${PAPER.soft}">GenRank ${rank}</text>` : null}
<g transform="translate(822 ${y + ROW / 2}) rotate(-3)" fill="none" stroke="${INK[tone]}">
<rect x="-122" y="-46" width="244" height="92" rx="16" stroke-width="5"/><rect x="-113" y="-37" width="226" height="74" rx="10" stroke-width="2"/>
<g fill="${INK[tone]}" stroke="none" text-anchor="middle"><text y="-1" font-size="33" font-weight="800">${big}</text><text y="27" font-size="22">${under}</text></g>
</g></g>`;
  };
  return String(html`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350" font-family="${SANS}" role="img" aria-label="리콜 도장 봉투">
<title>리콜 도장 봉투: ${shown.map(({ name }, at) => `${name} ${words[at]?.big}`).join(', ')}</title>
<rect width="1080" height="1350" fill="${PAPER.ground}"/>
<rect x="60" y="150" width="960" height="1040" rx="44" fill="${PAPER.envelope}" stroke="${PAPER.line}" stroke-width="3"/>
<path d="M72 168 540 292 1008 168Q996 151.5 976 151.5H104Q84 151.5 72 168Z" fill="${PAPER.flap}" stroke="${PAPER.line}" stroke-width="3" stroke-linejoin="round"/>
<text x="64" y="102" font-size="44" font-weight="800" fill="${PAPER.ink}">리콜 봉투</text>
<text x="1016" y="102" font-size="28" text-anchor="end" fill="${PAPER.soft}">${dotted(noticesAt)} 공표까지 대조</text>
<text x="130" y="382" font-size="50" font-weight="800" fill="${PAPER.ink}">${same ? `제품 ${lines.length}개 중 ${same}개, 공표와 일치` : `제품 ${lines.length}개, 정부 공표와 대조`}</text>
${shown.map(row)}
<path d="M130 ${top + shown.length * ROW}H950" stroke="${PAPER.line}" stroke-width="3" stroke-dasharray="10 9"/>
<text x="130" y="1150" font-size="26" fill="${PAPER.soft}">${lines.length > MOST ? `외 ${lines.length - MOST}개 · ` : ''}공표된 제조번호만 대상이에요. 안전 보증은 아니에요.</text>
<text x="64" y="1256" font-size="30" font-weight="700" fill="${PAPER.ink}">${host}</text>
<text x="64" y="1300" font-size="26" fill="${PAPER.soft}">${ranks.some(Boolean) ? `출처: GenRank.com ${week}주 · 정부 리콜 공표` : '출처: 정부 리콜 공표'}</text>
</svg>`);
}
