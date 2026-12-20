import { FullConfig, Suite } from "@playwright/test/reporter";
import * as grpc from "@grpc/grpc-js";
import { ReportRunStartEventRequest } from "@stanterprise/protobuf/testsystem/v1/events";
import { reportUnary } from "../src/client/grpcClient";
import { handleOnBeginEvent } from "../src/handlers/onBeginHandler";
import { StanterpriseReporterOptions } from "../src/types";

jest.mock("../src/client/grpcClient", () => ({
  reportUnary: jest.fn().mockResolvedValue(undefined),
}));

describe("handleOnBeginEvent", () => {
  it("reports the supplied run start time", () => {
    const startTime = new Date("2026-04-18T09:30:00.123Z");
    const suite = {
      title: "",
      type: "root",
      titlePath: () => [],
      suites: [],
      tests: [],
      allTests: () => [],
    } as unknown as Suite;
    const options: StanterpriseReporterOptions = {
      grpcAddress: "localhost:50051",
      grpcEnabled: true,
      grpcTimeout: 5000,
    };

    handleOnBeginEvent(
      { metadata: {}, shard: undefined } as unknown as FullConfig,
      suite,
      "run",
      "run-id",
      "execution-id",
      {} as grpc.Client,
      options,
      startTime,
    );

    const request = jest.mocked(reportUnary).mock.calls[0]?.[3] as
      | ReportRunStartEventRequest
      | undefined;
    expect(request?.start_time?.seconds).toBe(
      Math.floor(startTime.getTime() / 1000),
    );
    expect(request?.start_time?.nanos).toBe(123_000_000);
  });
});
