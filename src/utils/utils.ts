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

// The runner masks exact substrings, so each string leaf is registered in its raw form, along with each of its lines.
export function registerSecretValue(value: unknown) {
  if (typeof value === "string") {
    for (const secret of new Set([value, ...value.split(/\r?\n/)])) {
      if (secret.trim().length > 0) {
        setSecret(secret);
      }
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
