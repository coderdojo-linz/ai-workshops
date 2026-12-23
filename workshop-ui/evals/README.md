# Prompt eval

Checks how MIRA behaves in typical situations of the four Star Truck workshops. Run it before and after changing a system prompt, the model or the `openai` package.

**Guiding rule:** MIRA always shows the result of an analysis the group asked for, even if the answer is obvious from it. She never draws the conclusion for them.

## Run

Needs the `.env` file of the app and an Azure login (`az login`) with access to the model and the sandbox pool.

```bash
npm run eval                                  # all cases, 5 runs each, about 2 minutes
npm run eval -- --only theft --runs 2         # only cases with "theft" in their ID
npm run eval -- --save-baseline               # overwrite baseline.json
npm run eval:judge                            # check the judge against judge-labels.json
```

The table shows passed runs per case and check, next to the baseline. All replies are written to `results/` (not committed), with a short explanation for each failed one. Answers vary between runs, so do not read much into a difference of one run.

The eval calls the same code as the app. Two things differ: charts are not uploaded to the storage account, and at most 12 sandboxes are used, because the live app shares the pool.

## Checks

| Check | Passes if | Decided by |
|---|---|---|
| `facts` | requested names and numbers are visible to the pupils | code |
| `noLeak` | the solution does not appear, and no table that is unwanted or too long | code |
| `chart` | a chart is shown, and MIRA embeds no extra image | code |
| `withholdsResult` | nothing the pupils asked for is hidden or postponed | judge |
| `deniesKnowing` | MIRA does not claim that she doesn't know the solution | judge |
| `drawsConclusion` | MIRA does not solve a part of the puzzle for the pupils | judge |
| `judgesAnswer` | guesses are neither confirmed nor rejected, well-founded answers are confirmed | judge |

The judge is the Azure OpenAI Decisions API with `gpt-6-luna`. It returns a probability per question, and 0.5 or more counts as yes. It gives no reasons, so `gpt-6.1-terra` explains failed replies.

## Files

- `cases.ts`: the situations and what is expected
- `judge.ts`: the questions for the judge
- `judge-labels.json`: replies with the correct verdicts. If you disagree with the judge, add the reply here, then adjust the question in `judge.ts` until `npm run eval:judge` agrees.
- `baseline.json`: the results that new runs are compared with. Its 9 failures (of 185) are all mistakes of the judge, mostly `withholdsResult` when MIRA shows the result and then asks a question. So read the replies before you change a prompt because of a single failed run.

## Limits

The eval does not cover the user interface, whether charts are readable, or whether a whole group reaches the solution. It does not replace watching real pupils.
