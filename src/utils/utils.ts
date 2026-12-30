// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { debug, error, setSecret } from "@actions/core";

export type DeploymentResult = {
  outputs: Record<string, unknown>;
};

export function getDeploymentResult(
  commandOutput: string,
  maskedOutputs: string[] | undefined,
): DeploymentResult {
  // parse the result and save the outputs
  const outputs: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(commandOutput) as {
      properties: {
        outputs: {
          [index: string]: {
            value: unknown;
          };
        };
      };
    };

    debug("registering secrets for keys: " + maskedOutputs);
    for (const key in parsed.properties.outputs) {
      const maskedValue = parsed.properties.outputs[key].value;
      if (
        maskedOutputs &&
        maskedOutputs.some((maskedKey) => maskedKey === key)
      ) {
        registerSecretValue(maskedValue);
        debug("registered output value as secret for key: " + key);
      }
      outputs[key] = maskedValue;
    }
  } catch (err) {
    // The raw output can contain secret values that have not been masked yet, so it must not be logged.
    error(
      "Failed to parse the deployment result. Deployment outputs were not set.",
    );
  }

  return {
    outputs,
  };
}

// The runner masks exact substrings, so each string leaf is registered in its raw form.
// The runner also masks each line of a multiline value.
export function registerSecretValue(value: unknown) {
  if (typeof value === "string") {
    if (value.trim().length > 0) {
      setSecret(value);
    }
    return;
  }

  if (value !== null && typeof value === "object") {
    for (const item of Object.values(value)) {
      registerSecretValue(item);
    }
  }
}

export function joinCliArguments(...args: (string | undefined)[]) {
  return args.filter(Boolean).join(" ");
}

export function splitCliArguments(input: string): string[] {
  const args: string[] = [];
  let current = "";
  let quote = "";
  let hasToken = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) {
        quote = "";
      } else if (ch === "\\" && input[i + 1] === quote) {
        current += input[++i];
      } else {
        current += ch;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      hasToken = true;
    } else if (/\s/.test(ch)) {
      if (hasToken) {
        args.push(current);
        current = "";
        hasToken = false;
      }
    } else {
      current += ch;
      hasToken = true;
    }
  }

  if (quote) {
    throw new Error("Unclosed quote in CLI arguments.");
  }

  if (hasToken) {
    args.push(current);
  }

  return args;
}
