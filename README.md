# Detect Secrets Config

[![GPLv3 License](https://img.shields.io/badge/License-GPL%20v3-yellow.svg)](https://opensource.org/licenses/)
[![Language TypeScript](https://img.shields.io/badge/Language-typescript-blue)](https://www.typescriptlang.org/)
[![Tool detect-secrets](https://img.shields.io/badge/Tool-detect--secrets-blue)](https://github.com/Yelp/detect-secrets)

Keep the options of Yelp's [detect-secrets](https://github.com/Yelp/detect-secrets) in a JSON file, checked by a schema, instead of a long command line repeated in every script and CI step.

## Features

- One `detect-secrets.json` per repository, read by every command that runs detect-secrets
- JSON schema with a description of each option, so the editor completes and checks the file
- Checks the file before use: a missing or broken file, an unknown option or a value of the wrong type stops with a short error
- Prints the matching flags for `xargs`, each value quoted so that regex backslashes, `*`, quotes and spaces reach detect-secrets unchanged
- `dsc run scan` runs detect-secrets with the flags itself, with no shell in between
- TypeScript types (`DetectSecretsConfig`) and functions (`readConfig`, `toArgs`) for your own scripts

## Installation

Needs Node.js 22 or later and detect-secrets (`pip install detect-secrets`).

In the repository to scan:

```bash
  npm install --save-dev github:add-le/detect-secrets-config
```

npm builds the package while it fetches it, and adds the `dsc` command (also named `detect-secrets-config`).
npm 12 refuses git dependencies unless asked: add `--allow-git=root`.
npm may also warn that the `prepare` script was blocked; `dsc` works all the same.

To work on the project:

```bash
  git clone https://github.com/add-le/detect-secrets-config.git
  cd detect-secrets-config
  npm ci
  npm test
```

## Usage

`detect-secrets.json`, at the root of the repository to scan:

```json
{
  "$schema": "./node_modules/detect-secrets-config/dist/detect-secrets.schema.min.json",
  "exclude-files": ["package-lock\\.json", "^dist/"],
  "exclude-lines": ["-----BEGIN"],
  "disable-plugin": ["KeywordDetector"]
}
```

Each key is a long option of `detect-secrets scan`, without the `--`. `true` adds the flag, `false` leaves it out, and an array repeats the option once per item.

Run detect-secrets with these options:

```bash
  npx dsc run scan > .secrets.baseline
  npx dsc run scan --baseline .secrets.baseline
```

Arguments after `scan` go to detect-secrets as they are. `dsc` exits with the exit code of detect-secrets.

Or print the flags and pass them on with `xargs`:

```bash
  npx dsc
  # --exclude-files='package-lock\.json' --exclude-files='^dist/' --exclude-lines='-----BEGIN' --disable-plugin='KeywordDetector'

  npx dsc | xargs detect-secrets scan > .secrets.baseline
```

Prefer `dsc run scan` in scripts and CI:

- When `dsc` prints nothing (a file with no option, or an error), GNU `xargs` runs detect-secrets without your options, and macOS `xargs` does not run it at all, which leaves `.secrets.baseline` empty. Without `set -o pipefail`, the command still succeeds.
- A value with a line break cannot go through `xargs`, so `dsc` refuses to print it.

From a script, pass the arguments to detect-secrets as an array:

```js
import { execFileSync } from "node:child_process";
import { readConfig, toArgs } from "detect-secrets-config";

const baseline = execFileSync("detect-secrets", [
  "scan",
  ...toArgs(readConfig()),
]);
```

## Authors

- [@add-le](https://github.com/add-le)

## License

[GPL v3](https://github.com/add-le/detect-secrets-config/blob/master/LICENSE)
