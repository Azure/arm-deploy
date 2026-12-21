// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { coreMock } from "./mocks";
import { getDeploymentResult } from "../src/utils/utils";

function deploymentOutput(outputs: Record<string, unknown>) {
  const result = { properties: { outputs: {} as Record<string, unknown> } };
  for (const [key, value] of Object.entries(outputs)) {
    result.properties.outputs[key] = { type: typeof value, value };
  }

  return JSON.stringify(result, null, 2);
}

// Mirrors the runner: each registered value and each of its lines is replaced wherever it occurs in a log line.
function maskLog(text: string) {
  const secrets = new Set<string>();
  for (const [value] of coreMock.setSecret.mock.calls as [string][]) {
    secrets.add(value);
    value.split(/[\r\n]+/).map(line => line.trim()).filter(Boolean).forEach(line => secrets.add(line));
  }

  return [...secrets]
    .sort((a, b) => b.length - a.length)
    .reduce((masked, secret) => masked.split(secret).join("***"), text);
}

afterEach(() => {
  jest.clearAllMocks();
});

describe("getDeploymentResult", () => {
  it("masks a string output in its raw form", () => {
    const stdOut = deploymentOutput({ serverIp: "10.1.2.3", name: "public" });

    const result = getDeploymentResult(stdOut, ["serverIp"]);

    expect(result.outputs).toEqual({ serverIp: "10.1.2.3", name: "public" });
    expect(maskLog("serverIp=10.1.2.3 name=public")).toBe("serverIp=*** name=public");
    expect(maskLog(stdOut)).not.toContain("10.1.2.3");
  });

  it("masks each line of a multiline string output", () => {
    const stdOut = deploymentOutput({ cert: "line-one-secret\nline-two-secret" });

    getDeploymentResult(stdOut, ["cert"]);

    expect(coreMock.setSecret.mock.calls).toEqual([["line-one-secret\nline-two-secret"]]);
    expect(maskLog("first=line-one-secret second=line-two-secret")).toBe("first=*** second=***");
    expect(maskLog(stdOut)).not.toMatch(/line-(one|two)-secret/);
  });

  it("masks string values nested in object and array outputs", () => {
    const value = { host: "db.internal", keys: ["synthetic-key-1", 42], enabled: true };
    const stdOut = deploymentOutput({ settings: value });

    getDeploymentResult(stdOut, ["settings"]);

    expect(maskLog("host=db.internal key=synthetic-key-1")).toBe("host=*** key=***");
    expect(maskLog(JSON.stringify(value))).not.toMatch(/db\.internal|synthetic-key-1/);
    expect(coreMock.setSecret.mock.calls).toEqual([["db.internal"], ["synthetic-key-1"]]);
  });

  it("does not mask number outputs", () => {
    getDeploymentResult(deploymentOutput({ port: 8080 }), ["port"]);

    expect(coreMock.setSecret).not.toHaveBeenCalled();
  });

  it("does not register outputs that are not listed", () => {
    getDeploymentResult(deploymentOutput({ name: "public" }), ["other"]);

    expect(coreMock.setSecret).not.toHaveBeenCalled();
  });

  it("does not log the az output when it cannot be parsed", () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});

    const result = getDeploymentResult("not-json synthetic-secret", ["serverIp"]);

    expect(result.outputs).toEqual({});
    const logged = [...consoleError.mock.calls, ...coreMock.error.mock.calls, ...coreMock.debug.mock.calls];
    expect(JSON.stringify(logged)).not.toContain("synthetic-secret");
    consoleError.mockRestore();
  });
});
