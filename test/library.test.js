import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import {
  ConfigError,
  OPTIONS,
  formatArgs,
  parseConfig,
  quote,
  readConfig,
  toArgs,
  validateConfig,
} from "../dist/index.js";

const root = new URL("..", import.meta.url);
const schema = JSON.parse(
  readFileSync(new URL("schema/detect-secrets.schema.json", root), "utf8"),
);
const work = mkdtempSync(join(tmpdir(), "dsc-lib-"));
after(() => rmSync(work, { recursive: true, force: true }));

/** Values that a shell or xargs would change or run if they were not quoted. */
const TRICKY = [
  "package-lock\\.json",
  ".*",
  "*",
  "it's",
  "'",
  "''",
  '"',
  "\\",
  "a\\'b",
  "a b",
  "  spaced  ",
  "tab\there",
  "cr\rhere",
  "",
  "x; touch CANARY #",
  "$(touch CANARY)",
  "`touch CANARY`",
  "&& touch CANARY",
  "| touch CANARY",
  "> CANARY",
  "$HOME",
  "~",
  "!x",
  "#x",
  "a=b",
  "-----BEGIN",
  "--all-files",
  "café ✓ 日本",
];

/** Arguments that `sh` reads from `line`, as `eval "detect-secrets scan $(dsc)"` would. */
const throughSh = (line) =>
  splitNul(
    execFileSync(
      "sh",
      ["-c", 'eval "set -- $1"; printf "%s\\0" "$@"', "_", line],
      {
        cwd: work,
      },
    ),
  );

/** Arguments that `xargs` reads from `line`, as `dsc | xargs detect-secrets scan` does. */
const throughXargs = (line) =>
  splitNul(
    execFileSync("xargs", ["sh", "-c", 'printf "%s\\0" "$@"', "_"], {
      cwd: work,
      input: line,
    }),
  );

const splitNul = (buffer) => buffer.toString("utf8").split("\0").slice(0, -1);

describe("OPTIONS", () => {
  const { $schema, ...properties } = schema.properties;

  it("lists the same options as the JSON schema", () => {
    assert.deepEqual(
      Object.keys(OPTIONS).sort(),
      Object.keys(properties).sort(),
    );
  });

  it("gives each option the type of the JSON schema", () => {
    for (const [key, property] of Object.entries(properties)) {
      const expected =
        property.type === "array"
          ? { type: `${property.items.type}[]` }
          : property.type === "number"
            ? {
                type: "number",
                minimum: property.minimum,
                maximum: property.maximum,
              }
            : { type: property.type };
      assert.deepEqual(OPTIONS[key], expected, key);
    }
  });

  it("matches a schema that refuses other keys but allows $schema", () => {
    assert.equal(schema.additionalProperties, false);
    assert.equal($schema.type, "string");
  });
});

describe("validateConfig", () => {
  it("accepts every option with a value of the right type", () => {
    const config = {
      "$schema": "./dist/detect-secrets.schema.min.json",
      "all-files": true,
      "base64-limit": 4.5,
      "hex-limit": 0,
      "baseline": ".secrets.baseline",
      "exclude-files": [],
      "disable-plugin": ["KeywordDetector"],
    };
    assert.equal(validateConfig(config), config);
  });

  for (const key of [
    "x; echo INJECTED #",
    "constructor",
    "toString",
    "--all-files",
    "$id",
  ]) {
    it(`refuses the unknown key ${JSON.stringify(key)}`, () => {
      assert.throws(() => validateConfig({ [key]: true }), {
        name: "ConfigError",
        message: `unknown option ${JSON.stringify(key)}`,
      });
    });
  }

  it("refuses __proto__ as a key", () => {
    assert.throws(
      () => validateConfig(JSON.parse('{"__proto__": {"all-files": true}}')),
      {
        message: 'unknown option "__proto__"',
      },
    );
  });

  const wrongTypes = [
    [{ "all-files": "true" }, '"all-files" must be true or false'],
    [{ slim: 1 }, '"slim" must be true or false'],
    [{ "base64-limit": "4.5" }, '"base64-limit" must be a number from 0 to 8'],
    [{ "base64-limit": 8.5 }, '"base64-limit" must be a number from 0 to 8'],
    [{ "hex-limit": -1 }, '"hex-limit" must be a number from 0 to 8'],
    [{ baseline: ["a"] }, '"baseline" must be a string'],
    [{ string: null }, '"string" must be a string'],
    [
      { "exclude-files": "dist/" },
      '"exclude-files" must be an array of strings',
    ],
    [{ "exclude-lines": ["ok", 2] }, '"exclude-lines"[1] must be a string'],
    [
      { "exclude-secrets": ["a\0b"] },
      '"exclude-secrets"[0] must not contain a NUL character',
    ],
    [{ $schema: 1 }, '"$schema" must be a string'],
  ];
  for (const [config, message] of wrongTypes) {
    it(`refuses ${JSON.stringify(config)}`, () => {
      assert.throws(() => validateConfig(config), {
        name: "ConfigError",
        message,
      });
    });
  }

  for (const value of [null, [], "text", 1, true]) {
    it(`refuses ${JSON.stringify(value)} as the whole configuration`, () => {
      assert.throws(() => validateConfig(value), {
        message: "must be a JSON object",
      });
    });
  }
});

describe("parseConfig and readConfig", () => {
  it("names the file in its errors", () => {
    assert.throws(() => parseConfig(""), {
      message: "detect-secrets.json is empty",
    });
    assert.throws(() => parseConfig(" \n\t"), {
      message: "detect-secrets.json is empty",
    });
    assert.throws(() => parseConfig("{", "my.json"), {
      message: /^my\.json is not valid JSON: /,
    });
    assert.throws(() => parseConfig('{"slm": true}'), {
      message: 'detect-secrets.json: unknown option "slm"',
    });
  });

  it("reads a file that starts with a byte order mark", () => {
    assert.deepEqual(parseConfig('\uFEFF{"slim": true}'), { slim: true });
  });

  it("reports a missing file without a stack trace", () => {
    assert.throws(
      () => readConfig(join(work, "missing.json")),
      (error) => {
        assert.ok(error instanceof ConfigError);
        assert.match(error.message, /missing\.json not found in /);
        return true;
      },
    );
  });
});

describe("toArgs", () => {
  it("turns booleans, numbers, strings and arrays into arguments, in order", () => {
    assert.deepEqual(
      toArgs({
        "$schema": "./schema.json",
        "all-files": true,
        "slim": false,
        "base64-limit": 4.5,
        "hex-limit": 3,
        "baseline": ".secrets.baseline",
        "exclude-files": ["package-lock\\.json", "dist/"],
        "exclude-lines": [],
        "disable-plugin": ["KeywordDetector"],
      }),
      [
        "--all-files",
        "--base64-limit=4.5",
        "--hex-limit=3",
        "--baseline=.secrets.baseline",
        "--exclude-files=package-lock\\.json",
        "--exclude-files=dist/",
        "--disable-plugin=KeywordDetector",
      ],
    );
  });

  it("returns no arguments for a configuration with only $schema", () => {
    assert.deepEqual(toArgs({ $schema: "x" }), []);
  });

  it("checks the configuration first", () => {
    assert.throws(() => toArgs({ "x; echo INJECTED #": true }), ConfigError);
  });
});

describe("formatArgs", () => {
  it("quotes every value and leaves flags bare", () => {
    assert.equal(
      formatArgs(
        toArgs({
          "all-files": true,
          "exclude-files": ["a b", "it's"],
          "hex-limit": 3,
        }),
      ),
      `--all-files --exclude-files='a b' --exclude-files='it'\\''s' --hex-limit='3'`,
    );
  });

  it("quotes a whole argument that is not an option", () => {
    assert.equal(formatArgs(["a b", "--x=1"]), `'a b' --x='1'`);
    assert.equal(quote("it's"), `'it'\\''s'`);
  });

  it("refuses a value with a line break, which xargs cannot read", () => {
    assert.throws(() => formatArgs(toArgs({ "exclude-lines": ["a\nb"] })), {
      name: "ConfigError",
      message:
        '--exclude-lines has a line break, which xargs cannot read: use "dsc run scan"',
    });
  });

  const args = toArgs({
    "all-files": true,
    "exclude-files": TRICKY,
    "word-list": "it's",
  });
  const line = formatArgs(args);

  it("is read back as the same arguments by sh", () => {
    assert.deepEqual(throughSh(line), args);
  });

  it("is read back as the same arguments by xargs", () => {
    assert.deepEqual(throughXargs(line), args);
  });

  it("is read back by xargs when xargs runs printf through sh", () => {
    const printed = execFileSync(
      "xargs",
      ["sh", "-c", 'printf "%s\\n" "$@"', "_"],
      {
        input: formatArgs([
          "--exclude-files=package-lock\\.json",
          "--exclude-files=.*",
        ]),
      },
    );
    assert.equal(
      printed.toString(),
      "--exclude-files=package-lock\\.json\n--exclude-files=.*\n",
    );
  });

  it("never runs a command hidden in a value", () => {
    throughSh(line);
    throughXargs(line);
    assert.equal(existsSync(join(work, "CANARY")), false);
  });
});

describe("the package entry", () => {
  it("does not run the command-line tool when imported", () => {
    const entry = new URL("dist/index.js", root).href;
    const output = execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `const m = await import(${JSON.stringify(entry)}); console.log(typeof m.toArgs)`,
      ],
      { cwd: work, encoding: "utf8" },
    );
    assert.equal(output, "function\n");
  });

  it("is what the package name resolves to", async () => {
    const byName = await import("detect-secrets-config");
    assert.equal(byName.toArgs, toArgs);
  });
});
