import { renameSync, writeFileSync } from "node:fs";

const LINE = /^(#\s*)?([A-Z][A-Z0-9_]*)=(.*)$/;

/** Raised when a command cannot go on; its message is for the operator. */
export class CommandError extends Error {}

/** The text of a `.env` file. Its comments and its order are kept. */
export class EnvFile {
  readonly #lines: string[];

  /** @param text The content of the file. */
  constructor(text: string) {
    this.#lines = text.replace(/\r\n/g, "\n").trimEnd().split("\n");
  }

  /** @returns Every variable the file sets or mentions in a comment. */
  names(): Set<string> {
    return new Set(this.#entries().map(({ name }) => name));
  }

  /** @returns The variables the file sets, even to nothing. */
  defined(): Set<string> {
    return new Set(this.#entries().flatMap(({ name, isComment }) => (isComment ? [] : [name])));
  }

  /** @param name A variable. @returns Its value, or undefined when it is missing or empty. */
  get(name: string): string | undefined {
    const entry = this.#entries().findLast((line) => line.name === name && !line.isComment);
    return (entry && unquote(entry.raw)) || undefined;
  }

  /**
   * Give a value to a variable, on the line that sets it or that shows it in a comment.
   *
   * @param name The variable.
   * @param value Its value.
   * @throws {CommandError} If Docker and Node.js would not read the value the same way.
   */
  set(name: string, value: string): void {
    const line = `${name}=${quote(name, value)}`;
    const entries = this.#entries().filter((entry) => entry.name === name);
    const entry = entries.findLast(({ isComment }) => !isComment) ?? entries[0];
    if (entry) this.#lines[entry.index] = line;
    else this.#lines.push(line);
  }

  /** @param name A variable that a store has no more. Remove it, with the comment above it. */
  remove(name: string): void {
    for (const { index } of this.#entries()
      .filter((entry) => entry.name === name)
      .reverse()) {
      let start = index;
      while (start > 0 && /^#(?!.*=)/.test(this.#lines[start - 1]!)) start -= 1;
      this.#lines.splice(start, index - start + 1);
    }
  }

  /** @returns The content of the file. */
  toString(): string {
    return `${this.#lines.join("\n")}\n`;
  }

  /** @param path Where to write the file. Only its owner can read it. */
  save(path: string): void {
    // A crash in the middle must not leave a store with half of its secrets.
    writeFileSync(`${path}.new`, this.toString(), { mode: 0o600 });
    renameSync(`${path}.new`, path);
  }

  /** @returns The lines that hold a variable. */
  #entries() {
    return this.#lines.flatMap((line, index) => {
      const match = LINE.exec(line);
      return match
        ? [{ index, isComment: Boolean(match[1]), name: match[2]!, raw: match[3]! }]
        : [];
    });
  }
}

/** @param raw What follows the equal sign. @returns The value. */
function unquote(raw: string): string {
  const text = raw.trim();
  const quoted = /^(["'])(.*?)\1/.exec(text);
  return quoted ? quoted[2]! : text.replace(/\s+#.*$/, "").replace(/^#.*$/, "");
}

/**
 * Write a value so that Docker Compose and Node.js read the same thing: both take what is
 * between single quotes as it is, and Compose replaces `$` everywhere else.
 */
function quote(name: string, value: string): string {
  if (/^[\w@%+=:,./-]*$/.test(value)) return value;
  if (!/['\n\r]/.test(value)) return `'${value}'`;
  if (!/["$\\\n\r`]/.test(value)) return `"${value}"`;
  throw new CommandError(`${name} cannot hold a quote together with another special character`);
}
