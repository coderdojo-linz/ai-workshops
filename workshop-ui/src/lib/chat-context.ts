import fs from 'fs';
import path from 'path';
import { Exercise } from './exercise-schema';

function exercisePath(exercise: Exercise, fileName: string): string {
  return path.join(process.cwd(), 'prompts', exercise.folder, fileName);
}

/** Absolute paths of the CSV files that belong to the exercise. */
export function getDataFilePaths(exercise: Exercise): string[] {
  return exercise.data_files.map((f) => exercisePath(exercise, f));
}

/** System prompt of the exercise, extended with the first lines of each data file. */
export async function buildSystemPrompt(exercise: Exercise): Promise<string> {
  let systemPrompt = await fs.promises.readFile(exercisePath(exercise, exercise.system_prompt_file), { encoding: 'utf-8' });
  systemPrompt += `\n\n# Verfügbare CSV-Dateien\n\nHier ist eine Liste der verfügbaren CSV-Dateien mit den jeweils ersten 5 Zeilen jeder Datei.
Achtung! Die Dateien haben mehr Zeilen als hier gezeigt. Alle Dateien sind im Ordner /mnt/data abgelegt.\n\n<data-files>`;
  for (const dataFile of exercise.data_files) {
    systemPrompt += `<data-file fileName="/mnt/data/${dataFile}">\n`;
    const dataFileContent = await fs.promises.readFile(exercisePath(exercise, dataFile), { encoding: 'utf-8' });
    systemPrompt += `${dataFileContent.split('\n').slice(0, 5).join('\n')}\n`;
    systemPrompt += `</data-file>\n\n`;
  }
  systemPrompt += `</data-files>\n\n`;

  return systemPrompt;
}

/** Welcome message of the exercise, or undefined if it has none. */
export async function readWelcomeMessage(exercise: Exercise): Promise<string | undefined> {
  if (!exercise.welcome_message_file) {
    return undefined;
  }

  const welcomeMessagePath = exercisePath(exercise, exercise.welcome_message_file);
  return fs.existsSync(welcomeMessagePath) ? await fs.promises.readFile(welcomeMessagePath, { encoding: 'utf-8' }) : undefined;
}
