import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { CommandError } from "./env-file.ts";

/** What every question has. */
interface Question {
  /** The environment variable that answers it when nobody is asked. */
  name: string;
  label: string;
  /** The answer when the operator only presses Enter. */
  current?: string;
}
export interface TextQuestion extends Question {
  /** Hides what is typed, and never shows the current value. */
  isSecret?: boolean;
  isOptional?: boolean;
  /** @returns What is wrong with an answer, or undefined. */
  check?: (answer: string) => string | undefined;
}
export interface ChoiceQuestion extends Question {
  /** The label of each possible answer. */
  options: Readonly<Record<string, string>>;
}

/** Port to whoever answers the questions. */
export interface Prompter {
  /** Whether someone answers, who can be asked the same thing again. */
  readonly isInteractive: boolean;
  /** @param question Asks for a text. @returns The answer, empty when it is optional. */
  text(question: TextQuestion): Promise<string>;
  /** @param question Asks for one of the options. @returns The one chosen. */
  choice(question: ChoiceQuestion): Promise<string>;
  /** @param question Asks for any number of options. @returns Those chosen. */
  choices(question: ChoiceQuestion): Promise<string[]>;
}

/** What the operator types to empty an optional variable, because Enter keeps it. */
const EMPTY = "-";

/** @param answer The answer. @param question Its question. @returns What is wrong with it. */
function problemOf(answer: string, { isOptional, check }: TextQuestion): string | undefined {
  if (!answer) return isOptional ? undefined : "An answer is needed.";
  return check?.(answer);
}

/** Takes the answers from environment variables, for a deployment that nobody watches. */
export class EnvironmentPrompter implements Prompter {
  readonly isInteractive = false;

  readonly #variables: Readonly<Record<string, string | undefined>>;

  /** @param variables The environment. */
  constructor(variables: Readonly<Record<string, string | undefined>>) {
    this.#variables = variables;
  }

  /** @inheritdoc @throws {CommandError} If the variable is missing or wrong. */
  async text(question: TextQuestion): Promise<string> {
    const answer = this.#answer(question) ?? "";
    const problem = problemOf(answer, question);
    // Never the answer itself, which may be a password.
    if (problem) throw new CommandError(`Set ${question.name} (${question.label}). ${problem}`);
    return answer;
  }

  /** @inheritdoc @throws {CommandError} If the variable is missing or wrong. */
  async choice(question: ChoiceQuestion): Promise<string> {
    const answer = this.#answer(question);
    if (!answer || !Object.hasOwn(question.options, answer)) {
      throw new CommandError(expected(question));
    }
    return answer;
  }

  /** @inheritdoc @throws {CommandError} If the variable is wrong. */
  async choices(question: ChoiceQuestion): Promise<string[]> {
    const answers = listOf(this.#answer(question));
    if (answers.some((answer) => !Object.hasOwn(question.options, answer))) {
      throw new CommandError(expected(question));
    }
    return answers;
  }

  /** @returns What answers a question: the environment first, then the current value. */
  #answer({ name, current }: Question): string | undefined {
    return this.#variables[name] || current;
  }
}

/** @returns What a variable accepts. */
const expected = ({ name, label, options }: ChoiceQuestion) =>
  `Set ${name} (${label}) to: ${Object.keys(options).join(", ")}`;

/** @param text Names separated by commas. @returns The names. */
export const listOf = (text = ""): string[] =>
  text
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);

/** Asks the questions in the terminal. */
export class TerminalPrompter implements Prompter {
  readonly isInteractive = true;

  /** @inheritdoc */
  async text(question: TextQuestion): Promise<string> {
    const { label, current, isSecret, isOptional } = question;
    const known = isSecret && current ? "keep the current one" : current;
    const canEmpty = Boolean(isOptional && known);
    const hint = known
      ? ` [${known}${canEmpty ? `; ${EMPTY} for none` : ""}]`
      : isOptional
        ? " [none]"
        : "";
    for (;;) {
      const typed = await readLine(`${label}${hint}: `, isSecret);
      const answer = canEmpty && typed === EMPTY ? "" : typed || (current ?? "");
      const problem = problemOf(answer, question);
      if (!problem) return answer;
      console.log(`  ${problem}`);
    }
  }

  /** @inheritdoc */
  async choice(question: ChoiceQuestion): Promise<string> {
    for (;;) {
      const [answer, ...others] = await this.#pick(question, "Number");
      if (answer && others.length === 0) return answer;
      console.log("  Choose one number of the list.");
    }
  }

  /** @inheritdoc */
  choices(question: ChoiceQuestion): Promise<string[]> {
    return this.#pick(question, "Numbers, separated by commas; 0 for none");
  }

  /** Show a numbered list until the numbers typed are in it. */
  async #pick({ label, options, current }: ChoiceQuestion, hint: string): Promise<string[]> {
    const names = Object.keys(options);
    const chosen = (current ?? "").split(",").filter((name) => names.includes(name));
    console.log(`\n${label}`);
    names.forEach((name, index) => {
      console.log(`  ${index + 1}. ${options[name]}${chosen.includes(name) ? "  (current)" : ""}`);
    });
    for (;;) {
      const answer = await readLine(`${hint}: `);
      if (!answer) return chosen;
      const numbers = answer.split(",").map(Number);
      if (numbers.length === 1 && numbers[0] === 0) return [];
      const picked = numbers.map((number) => names[number - 1]);
      if (picked.every((name) => name !== undefined)) return [...new Set(picked)];
      console.log(`  Type numbers from 1 to ${names.length}.`);
    }
  }
}

/**
 * Read a line of the terminal.
 *
 * @param prompt What is shown before it.
 * @param isSecret Hides what is typed.
 * @returns The line, without the spaces around it.
 * @throws {CommandError} If the operator leaves with Ctrl+C or Ctrl+D.
 */
async function readLine(prompt: string, isSecret = false): Promise<string> {
  let isMuted = false;
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!isMuted) process.stdout.write(chunk as Buffer);
      done();
    },
  });
  const reader = createInterface({ input: process.stdin, output, terminal: true });
  try {
    return await new Promise<string>((resolve, reject) => {
      const stop = () => reject(new CommandError("Stopped: nothing more was changed."));
      reader.once("SIGINT", stop);
      reader.once("close", stop);
      reader.question(prompt).then((line) => resolve(line.trim()), reject);
      isMuted = isSecret;
    });
  } finally {
    reader.close();
    if (isSecret) process.stdout.write("\n");
  }
}
