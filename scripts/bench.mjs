#!/usr/bin/env node
// Repeats every published count from the saved readings and the notice snapshot. Needs no key and no network.
// Fails when bench/recall-match-report.json is not exactly what the code gives.

import { readFile } from 'node:fs/promises';
import { buildIndex } from '../src/recalls/match.ts';
import { print, summarize } from './match_recalls.mjs';

const read = async (file) => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const [evidence, snapshot, published] = await Promise.all(['bench/answers.json', 'data/recalls-snapshot.json', 'bench/recall-match-report.json'].map(read));
const report = summarize(JSON.parse(evidence), buildIndex(JSON.parse(snapshot)));
print(report);
if (`${JSON.stringify(report, null, 2)}\n` !== published) {
  console.error('bench/recall-match-report.json differs from this run');
  process.exit(1);
}
console.log('bench/recall-match-report.json repeats byte for byte');
