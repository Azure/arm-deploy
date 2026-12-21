// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { debug, error, setSecret } from "@actions/core";

export type DeploymentResult = {
  outputs: Record<string, unknown>;
};

export function getDeploymentResult(commandOutput: string, maskedOutputs: string[]|undefined): DeploymentResult {
  // parse the result and save the outputs
  const outputs: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(commandOutput) as {
      properties: {
        outputs: {
          [index: string]: {
            value: any;
          };
        };
      };
    };

    debug("registering secrets for keys: " + maskedOutputs);
    for (const key in parsed.properties.outputs) {
      const maskedValue = parsed.properties.outputs[key].value;
      if (maskedOutputs && maskedOutputs.some(maskedKey => maskedKey === key)) {
        registerSecretValue(maskedValue);
        debug("registered output value as secret for key: " + key);
      }
      outputs[key] = maskedValue;
    }
  } catch (err) {
    // The raw output can contain secret values that have not been masked yet, so it must not be logged.
    error("Failed to parse the deployment result. Deployment outputs were not set.");
  }

  return {
    outputs,
  };
}

// The runner masks exact substrings, so secrets must be registered in the forms later steps print:
// each raw string (and each of its lines), plus the JSON-escaped form that appears in az output.
export function registerSecretValue(value: unknown, isNested = false) {
  if (typeof value === "string") {
    registerSecretString(value);
    return;
  }

  if (value !== null && typeof value === "object") {
    for (const item of Object.values(value)) {
      registerSecretValue(item, true);
    }

    registerSecretString(JSON.stringify(value));
    return;
  }

  // Nested numbers and booleans are not masked on their own, as that would hide unrelated log text.
  if (!isNested && typeof value === "number") {
    registerSecretString(String(value));
  }
}

function registerSecretString(value: string) {
  const forms = new Set<string>([value, JSON.stringify(value).slice(1, -1)]);
  for (const line of value.split(/\r?\n/)) {
    forms.add(line);
  }

  for (const form of forms) {
    if (form.trim().length > 0) {
      setSecret(form);
    }
  }
}

export function joinCliArguments(...args: (string | undefined)[]) {
  return args.filter(Boolean).join(" ");
}
