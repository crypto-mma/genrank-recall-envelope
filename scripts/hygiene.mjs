#!/usr/bin/env node
// Scans every file git would commit, every commit message and the rendered pages for text that must not ship.
// Forbidden strings are written in pieces so this file does not match itself.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
const word = (...parts) => new RegExp(parts.join(''), 'giu');

const EVERYWHERE = {
  'em dash': /\u2014/gu,
  'en dash': /\u2013/gu,
  'home path': word('/Us', 'ers/'),
  'local account': word('super', 'sw'),
  'other account': word('f-lab', '-jd'),
  'personal email': /[\w.+-]+@(?:naver|gmail|daum|hanmail|kakao|icloud|outlook)\.[a-z]+/giu,
  secret: /\bgrk_[A-Za-z0-9]{8,}|\bsk-[A-Za-z0-9_-]{20,}|\bgh[pousr]_[A-Za-z0-9]{20,}|\bAKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY/gu,
  'text aimed at a judge': word(
    '(?:ignore|disregard) (?:all |any )?(?:previous|prior|above) ', 'instructions|(?:award|give) (?:this|full|max)[^.\\n]{0,30}(?:score|points)|',
    '(?:심사위원|심사 ?AI|채점자)[^.\\n]{0,40}(?:주세요|하세요|하시오|바랍니다)|만점을? ?(?:주|부여)',
  ),
};
const IN_COPY = { 'banned phrase': word('AI ?기', '반|한눈', '에|인사', '이트|스마', '트한') };
const IN_PAGES = {
  emoji: /\p{Emoji_Presentation}|\uFE0F/gu,
  'gradient or glass': word('grad', 'ient\\(|backdrop', '-filter'),
};

const problems = [];
let scanned = 0;
const scan = (where, text, rules) => {
  scanned++;
  for (const [rule, pattern] of Object.entries(rules)) {
    for (const match of text.matchAll(pattern)) {
      const line = text.slice(0, match.index).split('\n').length;
      problems.push(`${where}:${line} ${rule}: ${JSON.stringify(match[0].slice(0, 60))}`);
    }
  }
};

const files = git('ls-files', '--cached', '--others', '--exclude-standard').split('\n').filter(Boolean);
for (const file of files) {
  if (/\.(?:png|woff2?)$/.test(file)) continue;
  const text = readFileSync(path.join(ROOT, file), 'utf8');
  // Government notices and AI answers are quoted as published, so house style does not apply to their wording.
  const isQuoted = file.startsWith('data/') || file.startsWith('bench/');
  scan(file, text, { ...EVERYWHERE, ...(isQuoted ? {} : IN_COPY), ...(/^(?:src|public|scripts)\//.test(file) ? IN_PAGES : {}) });
}
for (const entry of git('log', '--format=%H%x00%an <%ae>%x00%cn <%ce>%x00%B%x01').split('\x01')) {
  const [sha, author, committer, message] = entry.trim().split('\0');
  if (!sha) continue;
  scan(`commit ${sha.slice(0, 7)}`, message, { ...EVERYWHERE, ...IN_COPY });
  for (const person of [author, committer]) {
    if (person !== 'crypto-mma <crypto-mma@users.noreply.github.com>') problems.push(`commit ${sha.slice(0, 7)} identity: ${person}`);
  }
}
const config = readFileSync(path.join(ROOT, '.git', 'config'), 'utf8');
if (/\bgh[a-z]_|github_pat_|x-access-token|:\/\/[^/\s]+@|extraheader/i.test(config)) problems.push('.git/config holds a credential');
for (const line of git('remote', '-v').split('\n').filter(Boolean)) {
  if (!line.includes('github.com/crypto-mma/genrank-recall-envelope')) problems.push(`unexpected remote: ${line}`);
}
if (/예시/.test(readFileSync(path.join(ROOT, 'README.md'), 'utf8'))) problems.push('README.md still calls something an example');

const { render } = await import('./render.mjs');
const { encodeBox } = await import('../public/codes.js');
const { index } = await render('/');
const brand = [...index.brands.values()].find((entry) => entry.notices.length > 1);
const front = JSON.parse(readFileSync(path.join(ROOT, 'data', 'genrank-snapshot.json'), 'utf8'));
const measured = Object.keys(front.bodies).flatMap((key) => {
  const [, kind, id, leaf] = key.split('?')[0].split('/');
  if (kind === 'questions') return `/question/${id}`;
  return kind === 'categories' && leaf === 'rankings' ? `/category/${id}` : [];
});
const pages = ['/', '/?q=A1642', '/category/appliances', `/brand/${encodeURIComponent(brand.slug)}`, '/brand/anker', '/check', '/check?preset=stroller', '/check?preset=suv', '/box', '/brand/winix',
  '/week/2026-52', `/recall/${index.snapshot.records[0].id}`, ...measured];
// Missing, empty and personal pages are the ones that must stay out of search results.
const unlisted = ['/none', '/recall/none', '/week/2020-01', `/box?b=${encodeBox([{ brand: '앤커', model: 'A1642', recall: '' }])}`];
for (const target of [...pages, ...unlisted]) {
  const { text, headers } = await render(target);
  const hidden = /<meta name="robots" content="noindex/.test(text);
  if (hidden !== unlisted.includes(target)) problems.push(`${target}: ${hidden ? 'hidden from' : 'open to'} search engines`);
  if (hidden && (headers.get('x-robots-tag') !== 'noindex' || text.includes('rel="canonical"'))) problems.push(`${target}: hidden page without the header, or with a canonical address`);
  if (/예시 (?:화면|답변)|class="sample"/.test(text)) problems.push(`${target}: shows sample data`);
  // Answers are quoted, so only their characters are checked; everything around them is our own copy.
  scan(target, text, { ...EVERYWHERE, ...IN_PAGES });
  scan(target, text.replace(/<(div|ol|blockquote) class="(?:stamped )?quote">[\s\S]*?<\/\1>|<textarea[\s\S]*?<\/textarea>/g, ''), IN_COPY);
}

if (problems.length) {
  console.error(problems.slice(0, 60).join('\n'));
  console.error(`hygiene: ${problems.length} violations`);
  process.exit(1);
}
console.log(`hygiene: 0 violations in ${files.length} files, ${git('rev-list', '--count', 'HEAD').trim()} commits and ${pages.length + unlisted.length} rendered pages`);
