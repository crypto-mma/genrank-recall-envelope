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
  'crawler block': word('no', 'index'),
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
  const isRecallData = file.startsWith('data/');
  // Government notices are quoted as published, so house style does not apply to their wording.
  scan(file, text, { ...EVERYWHERE, ...(isRecallData ? {} : IN_COPY), ...(/^(?:src|public|scripts)\//.test(file) ? IN_PAGES : {}) });
}
for (const entry of git('log', '--format=%H%x00%an <%ae>%x00%cn <%ce>%x00%B%x01').split('\x01')) {
  const [sha, author, committer, message] = entry.trim().split('\0');
  if (!sha) continue;
  scan(`commit ${sha.slice(0, 7)}`, message, { ...EVERYWHERE, ...IN_COPY });
  for (const person of [author, committer]) {
    if (person !== 'crypto-mma <crypto-mma@users.noreply.github.com>') problems.push(`commit ${sha.slice(0, 7)} identity: ${person}`);
  }
}
if (git('remote').trim()) problems.push('a git remote is configured');

const { render } = await import('./render.mjs');
const { index } = await render('/');
const brand = [...index.brands.values()].find((entry) => entry.notices.length > 1);
const pages = ['/', '/?q=A1642', '/category/appliances', '/category/products-electronics', `/brand/${encodeURIComponent(brand.slug)}`,
  '/brand/winix', '/question/sample-electronics-best', `/recall/${index.snapshot.records[0].id}`, '/none'];
for (const target of pages) {
  for (const mode of ['fixture', 'off']) {
    const { text } = await render(target, mode);
    // The recall wording inside a page comes from official notices; only our own copy is held to IN_COPY.
    scan(`${mode} ${target}`, text, { ...EVERYWHERE, ...IN_COPY, ...IN_PAGES });
  }
}

if (problems.length) {
  console.error(problems.slice(0, 60).join('\n'));
  console.error(`hygiene: ${problems.length} violations`);
  process.exit(1);
}
console.log(`hygiene: 0 violations in ${files.length} files, ${git('rev-list', '--count', 'HEAD').trim()} commits and ${pages.length * 2} rendered pages`);
