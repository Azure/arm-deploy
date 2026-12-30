// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.
import { ExecOptions, exec } from "@actions/exec";
import * as core from "@actions/core";
import { getDeploymentResult } from "./utils";
import { which } from "@actions/io";

export class AzCliHelper {
  constructor(private azPath: string) {}

  setSubscriptionContext = setSubscriptionContext.bind(null, this.azPath);
  resourceGroupExists = resourceGroupExists.bind(null, this.azPath);
  deploy = deploy.bind(null, this.azPath);
  validate = validate.bind(null, this.azPath);
}

export async function getAzCliHelper() {
  const azPath = await which("az", true);

  return new AzCliHelper(azPath);
}

async function setSubscriptionContext(azPath: string, subscriptionId: string) {
  await callAzCli(azPath, ["account", "set", "--subscription", subscriptionId], {
    silent: true,
  });
}

async function resourceGroupExists(azPath: string, resourceGroupName: string) {
  const exitCode = await callAzCli(
    azPath,
    ["group", "show", "--resource-group", resourceGroupName],
    { silent: true, ignoreReturnCode: true },
  );

  return exitCode === 0;
}

async function deploy(
  azPath: string,
  args: string[],
  maskedOutputs: string[] | undefined,
  failOnStdErr: boolean,
) {
  let hasStdErr = false;
  let stdOut = "";
  const options: ExecOptions = {
    silent: true,
    ignoreReturnCode: true,
    failOnStdErr: false,
    listeners: {
      stderr: (data: BufferSource) => {
        const error = data.toString();
        if (error && error.trim().length !== 0) {
          hasStdErr = true;
          core.error(error);
        }
      },
      stdout: (data: BufferSource) => {
        stdOut += data.toString();
      },
      debug: (data: string) => {
        core.debug(data);
      },
    },
  };

  const exitCode = await callAzCli(azPath, args, options);

  if (exitCode != 0) {
    throw new Error("Deployment failed.");
  }

  if (hasStdErr && failOnStdErr) {
    throw new Error(
      "Deployment process failed as some lines were written to stderr",
    );
  }

  core.info("Parsing outputs...");
  // getDeploymentResult handles the secret masking. stdOut is not logged: masks only match raw values,
  // and secret strings appear JSON-escaped in stdOut.
  return getDeploymentResult(stdOut, maskedOutputs);
}

async function validate(
  azPath: string,
  args: string[],
  failOnNonZeroExit: boolean,
) {
  const options: ExecOptions = {
    silent: true,
    ignoreReturnCode: true,
    listeners: {
      stderr: (data: BufferSource) => {
        core.warning(data.toString());
      },
    },
  };

  const exitCode = await callAzCli(azPath, args, options);

  if (failOnNonZeroExit && exitCode != 0) {
    throw new Error("Template validation failed.");
  } else if (exitCode != 0) {
    core.warning("Template validation failed.");
  }
}

function hasControlCharacters(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) {
      return true;
    }
  }
  return false;
}

async function callAzCli(
  azPath: string,
  args: string[],
  options: ExecOptions,
) {
  if (args.some(hasControlCharacters)) {
    throw new Error("Invalid control character in Azure CLI arguments.");
  }
  const executable = /\s/.test(azPath) ? `"${azPath}"` : azPath;
  return await exec(executable, args, options);
}
