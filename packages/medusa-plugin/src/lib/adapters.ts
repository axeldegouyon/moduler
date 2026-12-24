/**
 * Choose the adapter a store names in its config.
 *
 * @param setting The key of the config, for the message of the error.
 * @param key The adapter's name.
 * @param installed The adapters, built-in or installed by the store.
 * @returns The adapter.
 * @throws {Error} If no adapter has this name; the message lists those that exist.
 */
export function chooseAdapter<T>(
  setting: string,
  key: string,
  installed: Readonly<Record<string, T>>,
): T {
  if (Object.hasOwn(installed, key)) return installed[key];
  const names = Object.keys(installed).join(", ") || "none";
  throw new Error(`${setting}: no adapter "${key}" is installed; found ${names}`);
}
