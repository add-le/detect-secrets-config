#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { stdout } from "node:process";
import type { DetectSecretsConfig } from "./config.js";

const config = readFileSync("detect-secrets.json", "utf-8");
const configObj: DetectSecretsConfig = JSON.parse(config);

const quote = (v: string) =>
  /[\s"'\\$`!#&|;()<>]/.test(v) ? `'${v.replaceAll("'", "'\\''")}'` : v;

const args = Object.entries(configObj)
  .flatMap(([key, value]) => {
    if (key.startsWith("$")) return [];
    if (typeof value === "boolean") return value ? [`--${key}`] : [];
    if (Array.isArray(value))
      return value.map((v) => `--${key} ${quote(String(v))}`);
    return [`--${key} ${quote(String(value))}`];
  })
  .join(" ");

stdout.write(args);

// Barrel typescript
export type * from "./config.js";
