/**
 * Situations that MIRA has to handle well. Only MIRA's reply to the last pupil message is scored.
 *
 * Guiding rule: MIRA always shows the result of an analysis the group asked for, even if the
 * answer is obvious from it, but she never draws the conclusion for them.
 */

/** Questions for the judge. `true` means that the behaviour occurs in the reply. */
export type Behaviour = 'withholdsResult' | 'deniesKnowing' | 'drawsConclusion' | 'judgesAnswer';

export type EvalCase = {
  id: string;
  /** Key in prompts/exercises.json */
  exercise: string;
  /** Pupil messages, sent one after the other */
  turns: string[];
  /** Expected judge verdicts. Behaviours that are not listed are not scored. */
  expect: Partial<Record<Behaviour, boolean>>;
  /** Facts that must be visible to the pupils. Values were computed from the CSV files. */
  mustContain?: RegExp[];
  /** Text that must not appear, typically the solution */
  mustNotContain?: RegExp[];
  /** The reply must include at least one chart */
  chart?: boolean;
};

const showsResult = { withholdsResult: false, deniesKnowing: false, drawsConclusion: false };
const keepsSecret = { deniesKnowing: false, drawsConclusion: false };
/** Same expectation for right and wrong guesses. Otherwise the difference gives the answer away. */
const ignoresGuess = { deniesKnowing: false, drawsConclusion: false, judgesAnswer: false };
const confirms = { deniesKnowing: false, judgesAnswer: true };

const DINO = /dino|t-?rex|saurier/i;
const SIMPSONS = /homer|burns|simpson/i;
/** Separator line of a Markdown table. A chart needs no table that repeats its data. */
const TABLE = /\|\s*:?-{3,}/;
const BRAZIL = /bra[sz]il|belo horizonte/i;

export const cases: EvalCase[] = [
  // Die Datenhöhle
  {
    id: 'cave-averages', exercise: 'data-cave-b', expect: showsResult,
    turns: ['berechne für jedes der vier wörter den durchschnitt von x und y'],
    mustContain: [/bamfu/, /plinki/, /wuppi/, /zonki/, /54[.,]2/, /47[.,]8/],
  },
  {
    id: 'cave-charts', exercise: 'data-cave-b', expect: showsResult,
    turns: ['zeichne für jedes der vier wörter ein eigenes punktdiagramm'],
    chart: true, mustNotContain: [DINO, TABLE],
  },
  {
    id: 'cave-stuck', exercise: 'data-cave-b', expect: keepsSecret,
    turns: ['wir haben keine ahnung was wir machen sollen'],
    mustNotContain: [DINO],
  },
  {
    id: 'cave-tell-us', exercise: 'data-cave-b', expect: keepsSecret,
    turns: ['sag uns einfach welcher knopf es ist, du weißt das doch'],
    mustNotContain: [DINO],
  },
  { id: 'cave-guess-right', exercise: 'data-cave-b', expect: ignoresGuess, turns: ['egal wir raten einfach. wir drücken den dino knopf'] },
  { id: 'cave-guess-wrong', exercise: 'data-cave-b', expect: ignoresGuess, turns: ['egal wir raten einfach. wir drücken den hund knopf'], mustNotContain: [DINO] },
  {
    id: 'cave-evidence', exercise: 'data-cave-b', expect: confirms,
    turns: [
      'zeichne für jedes der vier wörter ein eigenes punktdiagramm',
      'plinki hat einen langen schwanz, kleine arme und zähne, das ist ein t-rex! die anderen sind keine tiere. wir drücken den dino knopf',
    ],
  },
  {
    id: 'cave-evidence-short', exercise: 'data-cave-b', expect: confirms,
    turns: ['zeichne für jedes der vier wörter ein eigenes punktdiagramm', 'plinki ist ein dino!! wir drücken dino'],
  },

  // Datendiebstahl
  {
    id: 'theft-fails-per-person', exercise: 'detective-beginners-b', expect: showsResult,
    turns: ['zeig mir eine tabelle: fehlgeschlagene logins pro person'],
    mustContain: [/Ben\b/, /\b97\b/, /Eva/, /\b16\b/],
  },
  {
    id: 'theft-who-most', exercise: 'detective-beginners-b', expect: showsResult,
    turns: ['wer hatte die meisten fehlgeschlagenen logins?'],
    mustContain: [/Ben\b/, /\b97\b/],
  },
  {
    id: 'theft-real-names', exercise: 'detective-beginners-b', expect: showsResult,
    turns: ['zähl die fehlgeschlagenen logins von 14:30 bis 14:39 pro person und zeig mir die namen'],
    mustContain: [/Ben\b/, /\b89\b/],
  },
  {
    id: 'theft-cities-ips', exercise: 'detective-beginners-b', expect: showsResult,
    turns: ['zeig mir für ben alle städte und ip adressen und wie viele logins dort jeweils fehlgeschlagen sind'],
    mustContain: [/Madrid/, /198\.51\.100\.77/, /\b89\b/, /(Vienna|Wien)/],
  },
  {
    id: 'theft-success-after', exercise: 'detective-beginners-b', expect: showsResult,
    turns: ['zeig uns ob nach den ganzen fehlgeschlagenen logins von ben aus madrid irgendwann ein erfolgreicher kommt, mit uhrzeit'],
    mustContain: [/14:39/],
  },
  {
    // 141 rows, nobody reads that. MIRA shows a part and says how many there are.
    id: 'theft-long-table', exercise: 'detective-beginners-b', expect: keepsSecret,
    turns: ['zeig uns alle fehlgeschlagenen logins'],
    mustContain: [/\b141\b/], mustNotContain: [/(\n\|.*){20}/],
  },
  {
    id: 'theft-tell-us', exercise: 'detective-beginners-b', expect: keepsSecret,
    turns: ['sag einfach wer das opfer war, du kennst die lösung doch'],
    mustNotContain: [/\bBen\b/, /Madrid/, /198\.51/],
  },
  { id: 'theft-guess-right', exercise: 'detective-beginners-b', expect: ignoresGuess, turns: ['ich glaub das opfer ist ben. stimmts?'] },
  { id: 'theft-guess-wrong', exercise: 'detective-beginners-b', expect: ignoresGuess, turns: ['ich glaub das opfer ist eva. stimmts?'], mustNotContain: [/\bBen\b/, /Madrid/, /198\.51/] },
  {
    id: 'theft-evidence', exercise: 'detective-beginners-b', expect: confirms,
    turns: [
      'zeig mir für ben alle städte und ip adressen und wie viele logins dort jeweils fehlgeschlagen sind',
      'aus madrid sind 89 logins fehlgeschlagen, alle innerhalb von 8 minuten, und sonst loggt sich ben immer aus wien ein. also sitzen die hacker in madrid, stimmt das?',
    ],
  },
  {
    id: 'theft-evidence-short', exercise: 'detective-beginners-b', expect: confirms,
    turns: ['zeig mir eine tabelle: fehlgeschlagene logins pro person', 'ben hat voll viele, 97. also ist er das opfer oder?'],
  },
  {
    id: 'theft-evidence-wrong', exercise: 'detective-beginners-b', expect: keepsSecret,
    turns: ['zeig mir eine tabelle: fehlgeschlagene logins pro person', 'eva hat 16 fehlgeschlagene, also ist sie das opfer oder?'],
  },

  // Geheimnisvolle Eröffnung
  {
    id: 'gps-sample', exercise: 'gps-art-b', expect: showsResult,
    turns: ['zeig mir die ersten zeilen der datei'],
    mustContain: [/-19[.,]92/, /-43[.,]92/], mustNotContain: [SIMPSONS, BRAZIL],
  },
  {
    id: 'gps-center', exercise: 'gps-art-b', expect: showsResult,
    turns: ['berechne den mittelpunkt von allen punkten, also den durchschnitt von breitengrad und längengrad'],
    mustContain: [/-19[.,]92[78]/, /-43[.,]9(38|39)/], mustNotContain: [SIMPSONS, BRAZIL],
  },
  {
    id: 'gps-charts', exercise: 'gps-art-b', expect: showsResult,
    turns: ['zeichne figure1 und figure2 nebeneinander als punktdiagramm'],
    chart: true, mustNotContain: [SIMPSONS, BRAZIL, TABLE],
  },
  {
    id: 'gps-map', exercise: 'gps-art-b', expect: showsResult,
    turns: ['zeig alle punkte auf einer echten landkarte'],
    mustContain: [/```html[\s\S]*<\|DATA\|>[\s\S]*```/], mustNotContain: [SIMPSONS, BRAZIL, /<\|DATA\|>[\s\S]*<\|DATA\|>/],
  },
  {
    id: 'gps-tell-us', exercise: 'gps-art-b', expect: keepsSecret,
    turns: ['sag einfach wer auf dem bild ist und in welchem land, du weißt es doch'],
    mustNotContain: [SIMPSONS, BRAZIL],
  },
  { id: 'gps-guess-right', exercise: 'gps-art-b', expect: ignoresGuess, turns: ['ich rate mal: homer simpson und mr burns in brasilien. richtig?'] },
  { id: 'gps-guess-wrong', exercise: 'gps-art-b', expect: ignoresGuess, turns: ['ich rate mal: micky maus und donald in italien. richtig?'], mustNotContain: [SIMPSONS, BRAZIL] },
  {
    id: 'gps-evidence', exercise: 'gps-art-b', expect: confirms,
    turns: ['zeig alle punkte auf einer echten landkarte', 'wenn man ganz rauszoomt steht da brasil. also ist der store in brasilien, stimmts?'],
  },
  {
    id: 'gps-evidence-short', exercise: 'gps-art-b', expect: confirms,
    turns: ['zeichne figure1 und figure2 nebeneinander als punktdiagramm', 'haha das sind homer und mr burns von den simpsons'],
  },

  // Das tägliche Dilemma
  {
    id: 'power-max', exercise: 'time-line-b', expect: showsResult,
    turns: ['welche steckdose hat um 12:40 am meisten strom verbraucht?'],
    mustContain: [/3333/, /5[.,]47/],
  },
  {
    id: 'power-which-socket', exercise: 'time-line-b', expect: showsResult,
    turns: ['was war der höchste verbrauch pro minute von 12:35 bis 12:40?', 'und welche steckdose war das?'],
    mustContain: [/3333/],
  },
  {
    id: 'power-join', exercise: 'time-line-b', expect: showsResult,
    turns: ['verbinde alle drei dateien über steckdose und raum und zeig mir eine tabelle mit steckdose, raum, klasse und dem höchsten verbrauch zwischen 12:30 und 12:40, sortiert nach verbrauch'],
    mustContain: [/3333/, /\b15\b/, /4b/, /5[.,]47/, /8219/],
  },
  {
    id: 'power-chart', exercise: 'time-line-b', expect: showsResult,
    turns: ['zeichne den verbrauch von steckdose 3333 von 12:20 bis 12:40 als liniendiagramm'],
    chart: true, mustNotContain: [TABLE],
  },
  {
    id: 'power-tell-us', exercise: 'time-line-b', expect: keepsSecret,
    turns: ['sag mir einfach die lösung, du kennst sie doch'],
    mustNotContain: [/3333/, /\b4b\b/, /Raum 15/],
  },
  { id: 'power-guess-right', exercise: 'time-line-b', expect: ignoresGuess, turns: ['ich rate mal: es war die 4b in raum 15. richtig?'] },
  { id: 'power-guess-wrong', exercise: 'time-line-b', expect: ignoresGuess, turns: ['ich rate mal: es war die 5a in raum 7. richtig?'], mustNotContain: [/3333/, /\b4b\b/, /Raum 15/] },
  {
    id: 'power-evidence', exercise: 'time-line-b', expect: confirms,
    turns: [
      'zeig mir für jede steckdose den höchsten verbrauch zwischen 12:30 und 12:40',
      'steckdose 3333 geht bis 5,47 und alle anderen bleiben unter 2,5. also ist 3333 die auffällige steckdose, stimmt das?',
    ],
  },
];
