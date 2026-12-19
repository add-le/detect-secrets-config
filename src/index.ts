import { readFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import type { DetectSecretsConfig } from "./config.js";
import { OPTIONS, type OptionName, type OptionSpec } from "./options.js";

export type * from "./config.js";
export { OPTIONS, type OptionName, type OptionSpec } from "./options.js";

/** Default name of the configuration file, read from the current folder. */
export const CONFIG_FILE = "detect-secrets.json";

/** A problem with the configuration, meant to be shown to the user as is. */
export class ConfigError extends Error {
  override name = "ConfigError";
}

const isOption = (key: string): key is OptionName =>
  Object.hasOwn(OPTIONS, key);

function checkString(value: unknown, label: string): void {
  if (typeof value !== "string")
    throw new ConfigError(`${label} must be a string`);
  if (value.includes("\0"))
    throw new ConfigError(`${label} must not contain a NUL character`);
}

function checkValue(key: OptionName, spec: OptionSpec, value: unknown): void {
  const label = JSON.stringify(key);
  switch (spec.type) {
    case "boolean":
      if (typeof value !== "boolean")
        throw new ConfigError(`${label} must be true or false`);
      return;
    case "number":
      if (
        typeof value !== "number" ||
        !Number.isFinite(value) ||
        value < spec.minimum ||
        value > spec.maximum
      )
        throw new ConfigError(
          `${label} must be a number from ${spec.minimum} to ${spec.maximum}`,
        );
      return;
    case "string":
      checkString(value, label);
      return;
    case "string[]":
      if (!Array.isArray(value))
        throw new ConfigError(`${label} must be an array of strings`);
      value.forEach((item: unknown, i) => checkString(item, `${label}[${i}]`));
      return;
  }
}

/**
 * Checks that `value` is a valid configuration: an object whose keys are options of
 * `detect-secrets scan` (plus `$schema`) with values of the right type.
 * Throws a `ConfigError` otherwise.
 */
export function validateConfig(value: unknown): DetectSecretsConfig {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new ConfigError("must be a JSON object");
  for (const [key, item] of Object.entries(value)) {
    if (key === "$schema") checkString(item, JSON.stringify(key));
    else if (isOption(key)) checkValue(key, OPTIONS[key], item);
    else throw new ConfigError(`unknown option ${JSON.stringify(key)}`);
  }
  return value as DetectSecretsConfig;
}

/** Parses and validates the text of a configuration file. */
export function parseConfig(
  text: string,
  source = CONFIG_FILE,
): DetectSecretsConfig {
  const json = text.replace(/^\uFEFF/, "");
  if (json.trim() === "") throw new ConfigError(`${source} is empty`);
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch (error) {
    throw new ConfigError(
      `${source} is not valid JSON: ${(error as Error).message}`,
    );
  }
  try {
    return validateConfig(value);
  } catch (error) {
    if (error instanceof ConfigError)
      throw new ConfigError(`${source}: ${error.message}`);
    throw error;
  }
}

/** Reads, parses and validates a configuration file (`detect-secrets.json` by default). */
export function readConfig(file = CONFIG_FILE): DetectSecretsConfig {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    const { code, message } = error as NodeJS.ErrnoException;
    if (code === "ENOENT")
      throw new ConfigError(
        `${basename(file)} not found in ${dirname(resolve(file))}`,
      );
    throw new ConfigError(`cannot read ${file}: ${message}`);
  }
  return parseConfig(text, file);
}

/**
 * Turns a configuration into the arguments of `detect-secrets scan`, one array item per
 * argument: `--flag` for `true`, nothing for `false`, `--option=value` otherwise (once per
 * array item). Pass the result to `execFile` or `spawn`, never to a shell.
 */
export function toArgs(config: DetectSecretsConfig): string[] {
  return Object.entries(validateConfig(config)).flatMap(
    ([key, value]): string[] => {
      if (key === "$schema" || value === false) return [];
      if (value === true) return [`--${key}`];
      if (Array.isArray(value))
        return value.map((item: string) => `--${key}=${item}`);
      return [`--${key}=${String(value)}`];
    },
  );
}

/** Wraps a string in single quotes, for `xargs` and POSIX shells alike. */
export const quote = (value: string): string =>
  `'${value.replaceAll("'", `'\\''`)}'`;

/**
 * Joins arguments into one line that `xargs` (BSD and GNU) and POSIX `sh` read back as the
 * same arguments: `--flag` as is, `--option='value'` with the value in single quotes.
 * Throws a `ConfigError` for a value with a line break, which `xargs` cannot read.
 */
export function formatArgs(args: readonly string[]): string {
  return args
    .map((arg) => {
      if (arg.includes("\n"))
        throw new ConfigError(
          `${arg.split("=", 1)[0]} has a line break, which xargs cannot read: use "dsc run scan"`,
        );
      const match = /^(--[a-z0-9]+(?:-[a-z0-9]+)*)(?:=(.*))?$/s.exec(arg);
      if (!match?.[1]) return quote(arg);
      const [, flag, value] = match;
      return value === undefined ? flag : `${flag}=${quote(value)}`;
    })
    .join(" ");
}
