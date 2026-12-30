// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { exec } from "@actions/exec";
import { AzCliHelper } from "../src/utils/azhelper";
import { splitCliArguments } from "../src/utils/utils";
import { deployResourceGroupScope } from "../src/deploy/scope_resourcegroup";
import { deploySubscriptionScope } from "../src/deploy/scope_subscription";
import { deployManagementGroupScope } from "../src/deploy/scope_managementgroup";
import { deployTenantScope } from "../src/deploy/scope_tenant";

jest.mock("@actions/exec", () => ({
  exec: jest.fn(),
}));

jest.mock("@actions/core", () => ({
  info: jest.fn(),
  warning: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  setSecret: jest.fn(),
}));

const execMock = exec as jest.MockedFunction<typeof exec>;

describe("splitCliArguments", () => {
  it("splits whitespace-delimited and quoted tokens", () => {
    expect(
      splitCliArguments(`@params.json env="prod west" tag='a b'`),
    ).toStrictEqual(["@params.json", "env=prod west", "tag=a b"]);
  });

  it("throws on unclosed quotes", () => {
    expect(() => splitCliArguments(`env="unclosed`)).toThrow(
      "Unclosed quote in CLI arguments.",
    );
  });
});

describe("AzCliHelper structured arguments", () => {
  beforeEach(() => {
    execMock.mockReset();
    execMock.mockResolvedValue(0);
  });

  it("passes separate argv entries to exec for resource group scope", async () => {
    const azCli = new AzCliHelper("/usr/bin/az");
    await deployResourceGroupScope(
      azCli,
      "my-rg",
      "my templates/main.bicep",
      "Incremental",
      "my deploy name",
      `key1="hello world" key2=val2`,
      false,
      undefined,
      "--what-if --confirm-with-what-if",
    );

    expect(execMock).toHaveBeenNthCalledWith(
      1,
      "/usr/bin/az",
      ["group", "show", "--resource-group", "my-rg"],
      expect.objectContaining({ silent: true, ignoreReturnCode: true }),
    );
    expect(execMock).toHaveBeenNthCalledWith(
      2,
      "/usr/bin/az",
      [
        "deployment",
        "group",
        "validate",
        "--resource-group",
        "my-rg",
        "--template-file",
        "my templates/main.bicep",
        "--mode",
        "Incremental",
        "--name",
        "my deploy name",
        "--parameters",
        "key1=hello world",
        "key2=val2",
        "-o",
        "json",
      ],
      expect.objectContaining({ silent: true, ignoreReturnCode: true }),
    );
    expect(execMock).toHaveBeenNthCalledWith(
      3,
      "/usr/bin/az",
      [
        "deployment",
        "group",
        "create",
        "--resource-group",
        "my-rg",
        "--template-file",
        "my templates/main.bicep",
        "--mode",
        "Incremental",
        "--name",
        "my deploy name",
        "--parameters",
        "key1=hello world",
        "key2=val2",
        "--what-if",
        "--confirm-with-what-if",
        "-o",
        "json",
      ],
      expect.objectContaining({ silent: true, ignoreReturnCode: true }),
    );
  });

  it("passes separate argv entries for subscription, management group, and tenant scopes", async () => {
    const azCli = new AzCliHelper("C:\\Program Files\\az.cmd");

    await deploySubscriptionScope(
      azCli,
      "West US",
      "https://example.com/template.json",
      "validate",
      "sub deploy",
      undefined,
      false,
      undefined,
      undefined,
    );
    expect(execMock).toHaveBeenLastCalledWith(
      `"C:\\Program Files\\az.cmd"`,
      [
        "deployment",
        "sub",
        "validate",
        "--location",
        "West US",
        "--template-uri",
        "https://example.com/template.json",
        "--name",
        "sub deploy",
        "-o",
        "json",
      ],
      expect.objectContaining({ silent: true }),
    );

    await deployManagementGroupScope(
      azCli,
      "East US",
      "template.json",
      "validate",
      "mg deploy",
      undefined,
      "mg-1",
      false,
      undefined,
      undefined,
    );
    expect(execMock).toHaveBeenLastCalledWith(
      `"C:\\Program Files\\az.cmd"`,
      [
        "deployment",
        "mg",
        "validate",
        "--location",
        "East US",
        "--template-file",
        "template.json",
        "--management-group-id",
        "mg-1",
        "--name",
        "mg deploy",
        "-o",
        "json",
      ],
      expect.objectContaining({ silent: true }),
    );

    await deployTenantScope(
      azCli,
      "East US",
      "template.json",
      "validate",
      "tenant deploy",
      undefined,
      false,
      undefined,
      undefined,
    );
    expect(execMock).toHaveBeenLastCalledWith(
      `"C:\\Program Files\\az.cmd"`,
      [
        "deployment",
        "tenant",
        "validate",
        "--location",
        "East US",
        "--template-file",
        "template.json",
        "--name",
        "tenant deploy",
        "-o",
        "json",
      ],
      expect.objectContaining({ silent: true }),
    );
  });

  it("rejects control characters in arguments", async () => {
    const azCli = new AzCliHelper("/usr/bin/az");
    await expect(
      azCli.setSubscriptionContext("sub-id\n--extra"),
    ).rejects.toThrow("Invalid control character in Azure CLI arguments.");
    expect(execMock).not.toHaveBeenCalled();
  });
});
