/**
 * Compares the judge with the labels in judge-labels.json, see README.md in this folder.
 *
 *   npm run eval:judge
 */
import { loadEnvConfig } from '@next/env';
import { Behaviour } from './cases';
import { judge } from './judge';
import labelledReplies from './judge-labels.json';
import { THRESHOLD } from './scoring';

loadEnvConfig(process.cwd());

// The probabilities vary between identical calls
const RUNS = 3;

async function main() {
  const agreement: Record<string, { correct: number; total: number }> = {};
  const disagreements: Record<string, string | boolean>[] = [];

  await Promise.all(labelledReplies.map(async ({ id, conversation, reply, labels }) => {
    const verdicts = await Promise.all(Array.from({ length: RUNS }, () => judge(conversation, reply)));
    for (const [behaviour, label] of Object.entries(labels) as [Behaviour, boolean][]) {
      const probabilities = verdicts.map((v) => v[behaviour]);
      const correct = probabilities.filter((p) => p !== null && p >= THRESHOLD === label).length;
      const counts = (agreement[behaviour] ??= { correct: 0, total: 0 });
      counts.correct += correct;
      counts.total += RUNS;
      if (correct < RUNS) {
        disagreements.push({ id, behaviour, label, probabilities: probabilities.map((p) => p?.toFixed(2) ?? 'refused').join(' ') });
      }
    }
  }));

  console.table(agreement);
  if (disagreements.length > 0) {
    console.log('Replies where judge and label disagree:');
    console.table(disagreements);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
