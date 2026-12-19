#!/usr/bin/env node
import { spawn } from "node:child_process";
import { argv, exit, stderr, stdout } from "node:process";
import { styleText } from "node:util";
import { ConfigError, formatArgs, readConfig, toArgs } from "./index.js";

const USAGE = `Usage:
  dsc                     Print the flags of ./detect-secrets.json, quoted for xargs:
                            dsc | xargs detect-secrets scan > .secrets.baseline
  dsc run scan [ARG...]   Run "detect-secrets scan" with these flags, then ARG...,
                            without a shell
  dsc --help              Show this help
`;

function fail(message: string): never {
  stderr.write(`${styleText("red", `dsc: ${message}`, { stream: stderr })}\n`);
  exit(1);
}

function runDetectSecrets(args: string[]): void {
  const child = spawn("detect-secrets", args, { stdio: "inherit" });
  child.on("error", (error: NodeJS.ErrnoException) =>
    fail(
      error.code === "ENOENT"
        ? "detect-secrets not found in PATH (pip install detect-secrets)"
        : `cannot run detect-secrets: ${error.message}`,
    ),
  );
  child.on("exit", (code) => exit(code ?? 1));
}

const [command, ...rest] = argv.slice(2);

if (command === "--help" || command === "-h") {
  stdout.write(USAGE);
  exit(0);
}
if (command !== undefined && command !== "run")
  fail(`unknown argument ${JSON.stringify(command)} (see dsc --help)`);
if (command === "run" && rest[0] !== "scan")
  fail(`"run" only supports "scan": dsc run scan [ARG...]`);

try {
  const args = toArgs(readConfig());
  if (command === "run") runDetectSecrets(["scan", ...args, ...rest.slice(1)]);
  else if (args.length > 0) stdout.write(`${formatArgs(args)}\n`);
} catch (error) {
  if (error instanceof ConfigError) fail(error.message);
  throw error;
}
