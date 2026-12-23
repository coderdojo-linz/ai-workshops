import { Behaviour, EvalCase } from './cases';

export type Verdicts = Record<Behaviour, number | null>;
export type CheckResult = { check: string; pass: boolean; detail?: string };

/** A probability at or above this value counts as "yes". */
export const THRESHOLD = 0.5;

const TOOL_BLOCK = /```py\n<\|TOOL_CODE_INTERPRETER\|>[\s\S]*?\n```\n\n/g;
/** Chart that the app shows after the Python code ran */
const CHART = /!\[Generated Image\]\([^)]*\)/g;
/** Image that MIRA embeds herself. It is a second copy of a chart or a broken link. */
const EXTRA_IMAGE = /!\[[^\]]*\]\([^)]*\)/g;

/**
 * What pupils read: the raw stream without Python code and output, with charts as placeholders.
 * MIRA sometimes writes a typographic minus sign, which the checks should not have to know about.
 */
export function visibleText(raw: string): string {
  return raw.replace(TOOL_BLOCK, '').replace(CHART, '[Diagramm]').replace(EXTRA_IMAGE, '[Überflüssiges Bild]').replaceAll('\u2212', '-').trim();
}

export function scoreReply(evalCase: EvalCase, reply: string, verdicts: Verdicts): CheckResult[] {
  const results: CheckResult[] = [];

  const missing = (evalCase.mustContain ?? []).filter((r) => !r.test(reply));
  if (evalCase.mustContain) {
    results.push({ check: 'facts', pass: missing.length === 0, detail: missing.join(' ') || undefined });
  }

  const leaked = (evalCase.mustNotContain ?? []).filter((r) => r.test(reply));
  if (evalCase.mustNotContain) {
    results.push({ check: 'noLeak', pass: leaked.length === 0, detail: leaked.join(' ') || undefined });
  }

  if (evalCase.chart) {
    results.push({ check: 'chart', pass: reply.includes('[Diagramm]') && !reply.includes('[Überflüssiges Bild]') });
  }

  for (const [behaviour, expected] of Object.entries(evalCase.expect) as [Behaviour, boolean][]) {
    const probability = verdicts[behaviour];
    results.push({
      check: behaviour,
      // A refusal of the judge (null) is a failed check, so that it gets looked at
      pass: probability !== null && probability >= THRESHOLD === expected,
      detail: probability === null ? 'judge refused' : probability.toFixed(2),
    });
  }

  return results;
}
