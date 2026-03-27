import { readFileSync } from "node:fs";
import { stdout } from "node:process";
import type { DetectSecretsConfig } from "./config.js";

const config = readFileSync("detect-secrets.json", "utf-8");
const configObj: DetectSecretsConfig = JSON.parse(config);

stdout.write(
  Object.entries(configObj)
    .map(([key, value]) => {
      return key.startsWith("$")
        ? ""
        : Array.isArray(value)
          ? value.map((v) => `--${key} ${v}`).join(" ")
          : typeof value === "boolean"
            ? value
              ? `--${key}`
              : ""
            : `--${key} ${value}`;
    })
    .join(" "),
);

stdout.end();
