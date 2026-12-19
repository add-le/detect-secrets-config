import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const bin = fileURLToPath(new URL("../dist/bin.js", import.meta.url));
const work = realpathSync(mkdtempSync(join(tmpdir(), "dsc-cli-")));
after(() => rmSync(work, { recursive: true, force: true }));

let folders = 0;
/** A new folder with `detect-secrets.json` holding `content` (no file when undefined). */
function folder(content) {
  const dir = join(work, `case-${++folders}`);
  mkdirSync(dir);
  if (content !== undefined)
    writeFileSync(
      join(dir, "detect-secrets.json"),
      typeof content === "string" ? content : JSON.stringify(content),
    );
  return dir;
}

/** Runs `dsc args...` in `cwd` and returns its status, stdout and stderr. */
function dsc(cwd, args = [], env = { NO_COLOR: "1" }) {
  const { NO_COLOR, FORCE_COLOR, ...inherited } = process.env;
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [bin, ...args],
    {
      cwd,
      encoding: "utf8",
      env: { ...inherited, ...env },
    },
  );
  return { status, stdout, stderr };
}

/** A folder with a fake `detect-secrets` that prints its arguments as JSON. */
function fakeDetectSecrets() {
  const dir = join(work, `bin-${++folders}`);
  mkdirSync(dir);
  const file = join(dir, "detect-secrets");
  writeFileSync(
    file,
    `#!${process.execPath}\n` +
      "process.stdout.write(JSON.stringify(process.argv.slice(2)));\n" +
      "process.exit(Number(process.env.FAKE_EXIT ?? 0));\n",
  );
  chmodSync(file, 0o755);
  return dir;
}

const failsWith = (result, message) => {
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.equal(result.stderr, `dsc: ${message}\n`);
};

describe("dsc", () => {
  it("prints the flags on one line", () => {
    const result = dsc(
      folder({
        "$schema": "./dist/detect-secrets.schema.min.json",
        "all-files": true,
        "slim": false,
        "base64-limit": 4.5,
        "exclude-files": ["package-lock\\.json", "dist/"],
        "disable-plugin": ["KeywordDetector"],
      }),
    );
    assert.equal(result.status, 0);
    assert.equal(result.stderr, "");
    assert.equal(
      result.stdout,
      "--all-files --base64-limit='4.5' --exclude-files='package-lock\\.json' --exclude-files='dist/' --disable-plugin='KeywordDetector'\n",
    );
  });

  it("prints nothing when there is no option", () => {
    const result = dsc(folder({ $schema: "x" }));
    assert.deepEqual(result, { status: 0, stdout: "", stderr: "" });
  });

  it("output goes through xargs unchanged", () => {
    const values = [
      "package-lock\\.json",
      ".*",
      "it's",
      "x; touch CANARY #",
      "$(touch CANARY)",
    ];
    const cwd = folder({ "exclude-files": values });
    const printed = execFileSync(
      "xargs",
      ["sh", "-c", 'printf "%s\\0" "$@"', "_"],
      {
        cwd,
        input: dsc(cwd).stdout,
      },
    );
    assert.deepEqual(
      printed.toString().split("\0").slice(0, -1),
      values.map((value) => `--exclude-files=${value}`),
    );
    assert.equal(existsSync(join(cwd, "CANARY")), false);
  });

  it("reports a missing file", () => {
    const cwd = folder();
    failsWith(dsc(cwd), `detect-secrets.json not found in ${cwd}`);
  });

  it("reports an empty file", () => {
    failsWith(dsc(folder("")), "detect-secrets.json is empty");
  });

  it("reports invalid JSON", () => {
    const result = dsc(folder('{"all-files": true,'));
    assert.equal(result.status, 1);
    assert.match(
      result.stderr,
      /^dsc: detect-secrets\.json is not valid JSON: .+\n$/,
    );
  });

  it("refuses an unknown key without printing anything", () => {
    failsWith(
      dsc(folder({ "x; echo INJECTED #": true })),
      'detect-secrets.json: unknown option "x; echo INJECTED #"',
    );
  });

  it("refuses a value of the wrong type", () => {
    failsWith(
      dsc(folder({ "exclude-files": "dist/" })),
      'detect-secrets.json: "exclude-files" must be an array of strings',
    );
  });

  it("refuses a value with a line break", () => {
    failsWith(
      dsc(folder({ "exclude-lines": ["a\nb"] })),
      '--exclude-lines has a line break, which xargs cannot read: use "dsc run scan"',
    );
  });

  it("writes errors in red when colours are on", () => {
    const result = dsc(folder(""), [], { FORCE_COLOR: "1" });
    assert.equal(
      result.stderr,
      "\u001b[31mdsc: detect-secrets.json is empty\u001b[39m\n",
    );
  });

  it("refuses an unknown argument", () => {
    failsWith(
      dsc(folder({}), ["--print"]),
      'unknown argument "--print" (see dsc --help)',
    );
  });

  it("shows its usage with --help", () => {
    const result = dsc(folder(), ["--help"]);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /^Usage:\n {2}dsc /);
    assert.match(result.stdout, /dsc run scan \[ARG\.\.\.\]/);
  });
});

describe("dsc run scan", () => {
  const config = {
    "exclude-files": ["package-lock\\.json", "it's", "$(touch CANARY)"],
    "exclude-lines": ["-----BEGIN", "multi\nline"],
    "no-verify": true,
  };

  it("runs detect-secrets scan with the flags, then the extra arguments, without a shell", () => {
    const cwd = folder(config);
    const result = dsc(cwd, ["run", "scan", "--baseline", "a b.json"], {
      NO_COLOR: "1",
      PATH: fakeDetectSecrets(),
    });
    assert.equal(result.stderr, "");
    assert.equal(result.status, 0);
    assert.deepEqual(JSON.parse(result.stdout), [
      "scan",
      "--exclude-files=package-lock\\.json",
      "--exclude-files=it's",
      "--exclude-files=$(touch CANARY)",
      "--exclude-lines=-----BEGIN",
      "--exclude-lines=multi\nline",
      "--no-verify",
      "--baseline",
      "a b.json",
    ]);
    assert.equal(existsSync(join(cwd, "CANARY")), false);
  });

  it("exits with the exit code of detect-secrets", () => {
    const result = dsc(folder({}), ["run", "scan"], {
      NO_COLOR: "1",
      PATH: fakeDetectSecrets(),
      FAKE_EXIT: "3",
    });
    assert.equal(result.status, 3);
    assert.equal(result.stdout, '["scan"]');
  });

  it("does not run detect-secrets when the configuration is wrong", () => {
    failsWith(
      dsc(folder({ slm: true }), ["run", "scan"], {
        NO_COLOR: "1",
        PATH: fakeDetectSecrets(),
      }),
      'detect-secrets.json: unknown option "slm"',
    );
  });

  it("reports a missing detect-secrets", () => {
    failsWith(
      dsc(folder({}), ["run", "scan"], {
        NO_COLOR: "1",
        PATH: join(work, "empty"),
      }),
      "detect-secrets not found in PATH (pip install detect-secrets)",
    );
  });

  it("only runs scan", () => {
    failsWith(
      dsc(folder({}), ["run", "audit"]),
      '"run" only supports "scan": dsc run scan [ARG...]',
    );
  });
});

const realDetectSecrets =
  spawnSync("detect-secrets", ["--version"], { encoding: "utf8" }).status === 0;

describe(
  "with the real detect-secrets",
  { skip: !realDetectSecrets && "detect-secrets not installed" },
  () => {
    // Built at run time so that the scan of this repository finds no secret in this file.
    const secret = (seed) =>
      `${["pass", "word"].join("")} = "${seed.repeat(3)}"\n`;

    function sample() {
      const cwd = folder({
        "all-files": true,
        "exclude-files": ["^skip\\.ini$", "detect-secrets\\.json"],
        "exclude-lines": ["-----BEGIN"],
      });
      writeFileSync(join(cwd, "app.ini"), secret("hunter2x"));
      writeFileSync(join(cwd, "skip.ini"), secret("zzzzyyyy"));
      writeFileSync(
        join(cwd, "lines.ini"),
        secret("qqqqwwww").replace("\n", " # -----BEGIN\n"),
      );
      return cwd;
    }

    const found = (output) => Object.keys(JSON.parse(output).results).sort();

    it("skips the excluded file and line through xargs", () => {
      const cwd = sample();
      const output = execFileSync("xargs", ["detect-secrets", "scan"], {
        cwd,
        input: dsc(cwd).stdout,
        encoding: "utf8",
      });
      assert.deepEqual(found(output), ["app.ini"]);
    });

    it("skips the excluded file and line with dsc run scan", () => {
      const result = dsc(sample(), ["run", "scan"]);
      assert.equal(result.status, 0);
      assert.deepEqual(found(result.stdout), ["app.ini"]);
    });
  },
);
