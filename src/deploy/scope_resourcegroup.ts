// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.
import * as core from "@actions/core";
import { DeploymentResult, splitCliArguments } from "../utils/utils";
import { AzCliHelper } from "../utils/azhelper";

export async function deployResourceGroupScope(
  azCli: AzCliHelper,
  resourceGroupName: string,
  template: string | undefined,
  deploymentMode: string | undefined,
  deploymentName: string,
  parameters: string | undefined,
  failOnStdErr: boolean,
  maskedOutputs: string[] | undefined,
  additionalArguments: string | undefined,
): Promise<DeploymentResult | undefined> {
  // Check if resourceGroupName is set
  if (!resourceGroupName) {
    throw Error("ResourceGroup name must be set.");
  }

  // Check if the resourceGroup exists
  const rgExists = await azCli.resourceGroupExists(resourceGroupName);
  if (!rgExists) {
    throw Error(`Resource Group ${resourceGroupName} could not be found.`);
  }

  // create the parameter list
  const validateParameters: string[] = ["--resource-group", resourceGroupName];
  if (template) {
    validateParameters.push(
      template.startsWith("http") ? "--template-uri" : "--template-file",
      template,
    );
  }
  validateParameters.push(
    "--mode",
    deploymentMode && deploymentMode != "validate"
      ? deploymentMode
      : "Incremental",
  );
  if (deploymentName) {
    validateParameters.push("--name", deploymentName);
  }
  if (parameters) {
    const parsedParameters = splitCliArguments(parameters);
    if (parsedParameters.length > 0) {
      validateParameters.push("--parameters", ...parsedParameters);
    }
  }

  const azDeployParameters = [...validateParameters];
  if (additionalArguments) {
    azDeployParameters.push(...splitCliArguments(additionalArguments));
  }

  // validate the deployment
  core.info("Validating template...");
  await azCli.validate(
    ["deployment", "group", "validate", ...validateParameters, "-o", "json"],
    deploymentMode === "validate",
  );

  if (deploymentMode != "validate") {
    // execute the deployment
    core.info("Creating deployment...");
    return await azCli.deploy(
      ["deployment", "group", "create", ...azDeployParameters, "-o", "json"],
      maskedOutputs,
      failOnStdErr,
    );
  }
}
