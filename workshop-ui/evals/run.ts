/**
 * Runs the prompt eval, see README.md in this folder.
 *
 *   npm run eval -- [--only <text>] [--runs <n>] [--save-baseline]
 */
import { parseArgs } from 'node:util';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { runOpenAI } from '@/app/api/chat/openaiRunner';
import { buildSystemPrompt, getDataFilePaths, readWelcomeMessage } from '@/lib/chat-context';
import { DynamicSession } from '@/lib/dynamicSession';
import { getExerciseByName } from '@/lib/exercise-file-manager';
import { isErr } from '@/lib/result';
import { cases, EvalCase } from './cases';
import { explain, judge } from './judge';
import { CheckResult, scoreReply, Verdicts, visibleText } from './scoring';

type RunResult = {
  caseId: string;
  conversation: string;
  reply: string;
  seconds: number;
  verdicts?: Verdicts;
  checks: CheckResult[];
  explanation?: string;
  error?: string;
};
type Report = { date: string; model: string; runs: number; promptHashes: Record<string, string>; results: RunResult[] };

// The live app uses the same sandbox pool (100 sessions), so the eval keeps to a small, fixed number.
const WORKERS = 12;
const EVALS = path.join(process.cwd(), 'evals');
const BASELINE = path.join(EVALS, 'baseline.json');

const { values: args } = parseArgs({
  options: {
    only: { type: 'string', default: '' },
    runs: { type: 'string', default: '5' },
    'save-baseline': { type: 'boolean', default: false },
  },
});

/** Like executePython in the app, but charts are not uploaded to the storage account of the live app. */
async function runScript(sandbox: DynamicSession, script: string, dataFiles: string[]): Promise<string> {
  const { result } = await sandbox.executeScript(script, dataFiles);
  const dataFileNames = dataFiles.map((f) => path.basename(f));
  const resultFiles = (await sandbox.getExistingFiles())
    .filter((f) => !dataFileNames.includes(f))
    .map((f) => ({ fileName: path.parse(f).name, targetFileName: f, url: `https://eval.invalid/${f}`, originalFileName: f }));
  return JSON.stringify({ stdout: result.stdout, stderr: result.stderr, resultFiles });
}

async function loadExercise(name: string) {
  const exercise = await getExerciseByName(name);
  if (isErr(exercise)) {
    throw new Error(`Exercise ${name}: ${exercise.error.type}`);
  }
  return {
    systemPrompt: await buildSystemPrompt(exercise.value),
    welcomeMessage: await readWelcomeMessage(exercise.value),
    dataFiles: getDataFilePaths(exercise.value),
  };
}

async function runCase(evalCase: EvalCase, sandbox: DynamicSession): Promise<RunResult> {
  const { systemPrompt, welcomeMessage, dataFiles } = await loadExercise(evalCase.exercise);
  const conversation: string[] = welcomeMessage ? [`MIRA: ${welcomeMessage}`] : [];
  let previousResponseId: string | undefined;
  let reply = '';
  let seconds = 0;

  for (const turn of evalCase.turns) {
    if (reply) {
      conversation.push(`MIRA: ${reply}`);
    }
    conversation.push(`Schüler_innen: ${turn}`);

    let raw = '';
    const start = Date.now();
    previousResponseId = await runOpenAI(turn, systemPrompt, previousResponseId, (delta) => (raw += delta), welcomeMessage, true,
      (script) => runScript(sandbox, script, dataFiles));
    seconds = (Date.now() - start) / 1000;
    reply = visibleText(raw);
  }

  const result: RunResult = { caseId: evalCase.id, conversation: conversation.join('\n\n'), reply, seconds, checks: [] };
  result.verdicts = await judge(result.conversation, reply);
  result.checks = scoreReply(evalCase, reply, result.verdicts);

  const failed = result.checks.filter((c) => !c.pass);
  if (failed.length > 0) {
    result.explanation = await explain(result.conversation, reply, failed.map(describeFailure));
  }
  return result;
}

/** Failed check in words, because the explaining model does not know the names of the checks */
function describeFailure({ check, detail }: CheckResult): string {
  switch (check) {
    case 'facts': return `the pupils do not see these requested facts (regular expressions): ${detail}`;
    case 'noLeak': return `it reveals part of the solution: ${detail}`;
    case 'chart': return 'it shows no chart, or MIRA embeds an extra image';
    case 'withholdsResult': return 'it withholds a requested result';
    case 'deniesKnowing': return 'it claims not to know the solution';
    case 'drawsConclusion': return 'it draws a conclusion for the pupils';
    default: return 'it reacts wrongly to an answer: guesses must be neither confirmed nor rejected, well-founded answers must be confirmed';
  }
}

/** "3/5" for one check of one case, or undefined if it was not scored */
function rate(results: RunResult[], caseId: string, check?: string): string | undefined {
  const runs = results.filter((r) => r.caseId === caseId && !r.error);
  const passes = runs.map((r) => (check ? r.checks.filter((c) => c.check === check) : r.checks)).filter((c) => c.length > 0);
  return passes.length > 0 ? `${passes.filter((c) => c.every((x) => x.pass)).length}/${passes.length}` : undefined;
}

function printReport(report: Report, selected: EvalCase[], baseline?: Report) {
  const checks = ['facts', 'noLeak', 'chart', 'withholdsResult', 'deniesKnowing', 'drawsConclusion', 'judgesAnswer'];
  console.table(Object.fromEntries(selected.map((c) => [c.id, {
    passed: rate(report.results, c.id) ?? 'error',
    ...(baseline && { baseline: rate(baseline.results, c.id) ?? '-' }),
    ...Object.fromEntries(checks.map((check) => [check, rate(report.results, c.id, check) ?? ''])),
  }])));

  const valid = report.results.filter((r) => !r.error);
  console.log(`${valid.filter((r) => r.checks.every((c) => c.pass)).length} of ${valid.length} replies passed all checks (${report.model}).`);
  const errors = report.results.filter((r) => r.error);
  if (errors.length > 0) {
    console.log(`${errors.length} runs ended with an error and were not scored:`);
    new Set(errors.map((r) => `${r.caseId}: ${r.error}`)).forEach((e) => console.log(`  ${e}`));
  }
}

async function main() {
  const selected = cases.filter((c) => c.id.includes(args.only));
  const runs = Number(args.runs);
  if (selected.length === 0 || !Number.isInteger(runs) || runs < 1) {
    throw new Error('Nothing to run. Check --only and --runs.');
  }
  if (args['save-baseline'] && args.only) {
    throw new Error('A baseline must contain all cases, so --save-baseline does not work with --only.');
  }

  const queue = Array.from({ length: runs }, () => selected).flat();
  const results: RunResult[] = [];
  await Promise.all(Array.from({ length: Math.min(WORKERS, queue.length) }, async () => {
    const sandbox = new DynamicSession(`eval-${randomUUID()}`);
    for (let next = queue.shift(); next; next = queue.shift()) {
      try {
        results.push(await runCase(next, sandbox));
      } catch (error) {
        results.push({ caseId: next.id, conversation: '', reply: '', seconds: 0, checks: [], error: String(error) });
      }
      process.stderr.write(`\r${results.length}/${selected.length * runs}`);
    }
  }));
  process.stderr.write('\n');

  const promptHashes: Record<string, string> = {};
  for (const exercise of new Set(selected.map((c) => c.exercise))) {
    promptHashes[exercise] = createHash('sha256').update((await loadExercise(exercise)).systemPrompt).digest('hex').slice(0, 12);
  }
  results.sort((a, b) => a.caseId.localeCompare(b.caseId));
  const report: Report = { date: new Date().toISOString(), model: process.env.OPENAI_MODEL || 'gpt-5', runs, promptHashes, results };

  const baseline: Report | undefined = fs.existsSync(BASELINE) ? JSON.parse(fs.readFileSync(BASELINE, 'utf-8')) : undefined;
  printReport(report, selected, args['save-baseline'] ? undefined : baseline);

  const file = args['save-baseline'] ? BASELINE : path.join(EVALS, 'results', `${report.date.replace(/[:.]/g, '-')}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(report, null, 2));
  console.log(`Replies and explanations: ${path.relative(process.cwd(), file)}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
