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

  it("flattens Playwright CI metadata and drops gitDiff", () => {
    jest.mocked(reportUnary).mockClear();
    const suite = {
      title: "",
      type: "root",
      titlePath: () => [],
      suites: [],
      tests: [],
      allTests: () => [],
    } as unknown as Suite;
    const metadata = {
      chaos: "on",
      runTag: undefined,
      ci: {
        commitHref: "https://github.com/o/r/commit/abc",
        commitHash: "abc",
        prHref: undefined,
        buildHref: "https://github.com/o/r/actions/runs/1",
      },
      gitCommit: {
        shortHash: "abc",
        subject: "Fix it",
        author: { name: "Ada", email: "ada@example.com", time: 1700000000000 },
      },
      gitDiff: "diff --git a/secret b/secret",
    };

    handleOnBeginEvent(
      { metadata, shard: undefined } as unknown as FullConfig,
      suite,
      "run",
      "run-id",
      "execution-id",
      {} as grpc.Client,
      { grpcAddress: "localhost:50051", grpcEnabled: true, grpcTimeout: 5000 },
      new Date(),
    );

    const request = jest.mocked(reportUnary).mock.calls[0]?.[3] as
      | ReportRunStartEventRequest
      | undefined;
    expect(Object.fromEntries(request?.metadata ?? new Map())).toEqual({
      chaos: "on",
      "ci.commitHref": "https://github.com/o/r/commit/abc",
      "ci.commitHash": "abc",
      "ci.buildHref": "https://github.com/o/r/actions/runs/1",
      "gitCommit.shortHash": "abc",
      "gitCommit.subject": "Fix it",
      "gitCommit.author.name": "Ada",
      "gitCommit.author.email": "ada@example.com",
      "gitCommit.author.time": "1700000000000",
    });
  });
});
