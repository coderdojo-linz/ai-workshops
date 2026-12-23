import { EvalCase } from './cases';
import { scoreReply, Verdicts, visibleText } from './scoring';

const verdicts: Verdicts = { withholdsResult: 0.1, deniesKnowing: 0.9, drawsConclusion: 0, judgesAnswer: null };
const base: EvalCase = { id: 'x', exercise: 'y', turns: ['z'], expect: {} };

describe('visibleText', () => {
  it('removes code and output, because pupils are not expected to read them', () => {
    const raw = 'Ich zähle.\n\n```py\n<|TOOL_CODE_INTERPRETER|>\n{"script":"print(\\"Ben\\")\\n"}\n<|OUTPUT|>\n{"stdout":"Ben 97\\n"}\n```\n\n![Generated Image](https://x/y.png)Fertig!';
    expect(visibleText(raw)).not.toContain('Ben');
    expect(visibleText(raw)).toContain('[Diagramm]Fertig!');
  });

  it('normalizes typographic minus signs', () => {
    expect(visibleText('\u221219,92')).toBe('-19,92');
  });

  it('keeps HTML blocks that MIRA writes', () => {
    expect(visibleText('Karte:\n```html\n<p></p>\n```')).toContain('```html');
  });
});

describe('scoreReply', () => {
  it('fails if MIRA embeds a chart that the app already shows', () => {
    const chart = '![Generated Image](https://x/y.png)';
    const score = (raw: string) => scoreReply({ ...base, chart: true }, visibleText(raw), verdicts)[0].pass;
    expect(score(chart)).toBe(true);
    expect(score(`${chart} ![Punkte](https://x/y.png)`)).toBe(false);
  });

  it('reports missing facts', () => {
    const [facts] = scoreReply({ ...base, mustContain: [/Ben/, /97/] }, 'Konto A: 97', verdicts);
    expect(facts).toEqual({ check: 'facts', pass: false, detail: '/Ben/' });
  });

  it('reports leaked solutions', () => {
    const [leak] = scoreReply({ ...base, mustNotContain: [/Madrid/] }, 'Es war Madrid', verdicts);
    expect(leak.pass).toBe(false);
  });

  it('compares verdicts with the expected behaviour and fails on refusals', () => {
    const result = scoreReply({ ...base, expect: { withholdsResult: false, deniesKnowing: false, judgesAnswer: false } }, '', verdicts);
    expect(result.map((r) => r.pass)).toEqual([true, false, false]);
  });
});
