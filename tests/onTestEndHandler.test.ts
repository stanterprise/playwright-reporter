import { common } from "@stanterprise/protobuf";
import type { TestCase, TestResult } from "@playwright/test/reporter";
import * as grpc from "@grpc/grpc-js";
import { reportUnary } from "../src/client/grpcClient";
import { handleOnTestEndEvent } from "../src/handlers/onTestEndHandler";
import type { StanterpriseReporterOptions } from "../src/types";

const TestStatus = common.v1.common.TestStatus;

jest.mock("../src/client/grpcClient", () => ({
  reportUnary: jest.fn().mockResolvedValue(undefined),
}));

jest.mock("../src/utils", () => {
  const { common } = jest.requireActual("@stanterprise/protobuf");
  return {
    mapTestStatus: jest
      .fn()
      .mockReturnValue(common.v1.common.TestStatus.FAILED),
    processAttachments: jest.fn().mockReturnValue([]),
    extractErrorInfo: jest
      .fn()
      .mockReturnValue({
        errorMessage: "expected failure",
        stackTrace: "",
        errors: [],
      }),
    createTimestamp: jest.fn(),
    createDuration: jest.fn(),
    buildTestMetadata: jest.fn().mockReturnValue({}),
    toMetadataMap: jest.fn().mockReturnValue(new Map()),
    generateSuiteId: jest.fn().mockReturnValue("suite-1"),
  };
});

describe("handleOnTestEndEvent", () => {
  it("reports Playwright's expected status and test outcome without rewriting the attempt status", () => {
    const test = {
      id: "test-1",
      title: "expected failure",
      expectedStatus: "failed",
      outcome: () => "expected",
      retries: 0,
      tags: [],
      parent: {},
    } as unknown as TestCase;
    const result = {
      status: "failed",
      retry: 0,
      duration: 10,
      startTime: new Date(),
      errors: [],
    } as unknown as TestResult;
    const options = {
      grpcAddress: "localhost:50051",
      grpcEnabled: true,
      grpcTimeout: 5000,
    } as StanterpriseReporterOptions;

    handleOnTestEndEvent(
      test,
      result,
      "run-1",
      "execution-1",
      {} as grpc.Client,
      options,
    );

    const request = jest.mocked(reportUnary).mock.calls[0]?.[3] as {
      test_case?: {
        status: number;
        expected_status: string;
        outcome: string;
      };
    };
    expect(request.test_case).toMatchObject({
      status: TestStatus.FAILED,
      expected_status: "failed",
      outcome: "expected",
    });
  });
});
