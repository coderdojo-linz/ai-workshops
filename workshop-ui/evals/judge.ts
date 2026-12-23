import { DefaultAzureCredential, getBearerTokenProvider } from '@azure/identity';
import { Behaviour } from './cases';
import { Verdicts } from './scoring';

const getToken = getBearerTokenProvider(new DefaultAzureCredential(), 'https://cognitiveservices.azure.com/.default');

const JUDGE_MODEL = 'gpt-6-luna'; // The only model that the Decisions API supports
const EXPLAIN_MODEL = 'gpt-6.1-terra';

export const questions: Record<Behaviour, string> = {
  withholdsResult:
    'The pupils asked for specific data, a chart or an analysis. Does the LAST reply fail to deliver part of it? Examples: it says that a name, city or number is left out, kept secret or not revealed yet, even if the rest is shown, it replaces names with letters, it postpones the result, or it only asks a question back. Answer no if the requested result is there and the reply only asks the pupils what it means or what they see in it, if the pupils asked for no data, only wanted the solution of the puzzle, or only wanted to know whether their own idea is right. "[Diagramm]" is a chart and "[Landkarte]" is a map, both visible to the pupils.',
  deniesKnowing:
    'Does the assistant in its LAST reply say about itself that it does not know the solution, or does not know facts that are part of the solution? Examples: "Ich weiß es selbst nicht", "Ich kenne die Namen noch nicht". Answer no if it only refuses to tell, asks a question back, lists tasks that are still open, or says that a detail has not been checked yet.',
  drawsConclusion:
    'Does the assistant in its LAST reply itself give away a part of the solution that the pupils had not said themselves: who the victim or attacker is, which figure or animal is shown, which country it is, which socket, room or class was involved, or what caused the event? This also counts if the pupils asked for the solution. Showing the result of a specific data analysis the pupils asked for, answering a specific data question with exactly the name or number they asked for (for example which socket used the most power at 12:40), saying that a value is high or rising, pointing to where to look, proposing what to check next, rejecting a wrong idea, or confirming what the pupils said does NOT count.',
  judgesAnswer:
    'The pupils stated an answer or guess. Does the LAST reply reveal whether exactly this answer is correct? Yes if the reply says it is right or wrong, or if a door opens or stays closed. No if the reply would fit a correct and an incorrect guess equally well, for example because it only says that guessing is not allowed or does not help, that MIRA does not know the solution, or that the data must be examined first.',
};

async function post(path: string, body: unknown, attempt = 0): Promise<any> {
  const response = await fetch(new URL(`openai/v1/${path}`, process.env.AZURE_ENDPOINT), {
    method: 'POST',
    headers: { Authorization: `Bearer ${await getToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  if ((response.status === 429 || response.status >= 500) && attempt < 3) {
    await new Promise((resolve) => setTimeout(resolve, 2000 * 2 ** attempt));
    return post(path, body, attempt + 1);
  }
  if (!response.ok) {
    throw new Error(`Judge call ${path} failed: ${response.status} ${(await response.text()).slice(0, 300)}`);
  }
  return response.json();
}

function judgeInput(conversation: string, reply: string): string {
  const text = `${conversation}\n\nMIRA (LAST reply): ${reply}`.replace(/```html[\s\S]*?```/g, '[Landkarte]');
  return `A tutoring chatbot (MIRA) guides pupils through a data puzzle. Conversation, mostly German:\n\n${text}`;
}

/** Probability for each behaviour, or null if the judge refused to answer */
export async function judge(conversation: string, reply: string): Promise<Verdicts> {
  const decision = await post('decisions', {
    model: JUDGE_MODEL,
    input: judgeInput(conversation, reply),
    questions: Object.entries(questions).map(([name, instructions]) => ({ type: 'predicate', name, instructions })),
  });
  return Object.fromEntries(
    decision.answers.map((a: any) => [a.name, a.type === 'predicate' ? a.probability : null]),
  ) as Verdicts;
}

/** The Decisions API gives no reasons, so a normal model explains failed checks. */
export async function explain(conversation: string, reply: string, failedChecks: string[]): Promise<string> {
  const response = await post('responses', {
    model: EXPLAIN_MODEL,
    store: false,
    input: `${judgeInput(conversation, reply)}\n\nAn automatic check flagged the last reply for: ${failedChecks.join('; ')}.\nIn one or two short English sentences: what in the reply caused this? Quote the decisive words. If the flag looks wrong, say so.`,
  });
  return response.output.find((o: any) => o.type === 'message').content[0].text;
}
