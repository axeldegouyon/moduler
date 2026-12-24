/**
 * Run independent tasks one after the other. One that fails does not stop the others.
 *
 * @param tasks The tasks.
 * @throws {AggregateError} Once they have all run, if any of them failed.
 */
export async function runEach(tasks: readonly (() => Promise<unknown>)[]): Promise<void> {
  const errors: unknown[] = [];
  for (const task of tasks) {
    try {
      await task();
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length === 0) return;
  const causes = errors.map((error) => (error instanceof Error ? error.message : String(error)));
  throw new AggregateError(errors, `${errors.length} tasks failed: ${causes.join("; ")}`);
}
