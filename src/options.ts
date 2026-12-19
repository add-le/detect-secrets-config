import type { DetectSecretsConfig } from "./config.js";

/** A key of `detect-secrets.json` that becomes a `detect-secrets scan` flag. */
export type OptionName = Exclude<keyof DetectSecretsConfig, "$schema">;

/** How the value of an option is checked and printed. */
export type OptionSpec =
  | { readonly type: "boolean" }
  | {
      readonly type: "number";
      readonly minimum: number;
      readonly maximum: number;
    }
  | { readonly type: "string" }
  | { readonly type: "string[]" };

type SpecFor<T> = T extends boolean
  ? { readonly type: "boolean" }
  : T extends number
    ? {
        readonly type: "number";
        readonly minimum: number;
        readonly maximum: number;
      }
    : T extends string
      ? { readonly type: "string" }
      : T extends readonly string[]
        ? { readonly type: "string[]" }
        : never;

/**
 * The options accepted in `detect-secrets.json`. The compiler checks that this table
 * matches `DetectSecretsConfig`; a test checks that it matches the JSON schema.
 */
export const OPTIONS = {
  "all-files": { type: "boolean" },
  "base64-limit": { type: "number", minimum: 0, maximum: 8 },
  "baseline": { type: "string" },
  "disable-filter": { type: "string[]" },
  "disable-plugin": { type: "string[]" },
  "exclude-files": { type: "string[]" },
  "exclude-lines": { type: "string[]" },
  "exclude-secrets": { type: "string[]" },
  "filter": { type: "string[]" },
  "force-use-all-plugins": { type: "boolean" },
  "hex-limit": { type: "number", minimum: 0, maximum: 8 },
  "list-all-plugins": { type: "boolean" },
  "no-verify": { type: "boolean" },
  "only-allowlisted": { type: "boolean" },
  "only-verified": { type: "boolean" },
  "plugin": { type: "string[]" },
  "slim": { type: "boolean" },
  "string": { type: "string" },
  "word-list": { type: "string" },
} as const satisfies {
  readonly [K in OptionName]-?: SpecFor<
    Exclude<DetectSecretsConfig[K], undefined>
  >;
};
