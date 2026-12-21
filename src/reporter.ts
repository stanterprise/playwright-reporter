import type {
  Reporter,
  FullConfig,
  Suite,
  TestCase,
  TestResult,
  FullResult,
  TestStep,
  TestError,
} from "@playwright/test/reporter";
import * as grpc from "@grpc/grpc-js";
import { randomUUID } from "crypto";
import { StanterpriseReporterOptions } from "./types";
import defineOptions from "./utils/optionsMapper";
import { initDebugFile } from "./utils/debugLogger";
import { setLocationRoot } from "./utils/locationFormatter";
import getClient from "./client/grpcClient";
import { MessageQueue } from "./client/messageQueue";
import {
  handleOnBeginEvent,
  handleOnEndEvent,
  handleOnErrorEvent,
  handleOnStepBeginEvent,
  handleOnStepEndEvent,
  handleOnTestBeginEvent,
  handleOnTestEndEvent,
} from "./handlers";

export default class StanterpriseReporter implements Reporter {
  // Generic gRPC client (we call unary methods by path directly).
  private grpcClient: grpc.Client | null = null;
  private options: StanterpriseReporterOptions =
    {} as StanterpriseReporterOptions;

  // Generate a unique run ID for this test run
  private runId: string = "";
  private executionId: string = "";

  private runStartTime: Date = new Date();

  // Pipelined message queue – keeps per-test and run start/end ordering
  private messageQueue: MessageQueue;
  private metadata: Record<string, string> = {};

  constructor(
    options: StanterpriseReporterOptions = {} as StanterpriseReporterOptions,
  ) {
    this.options = defineOptions(options);
    this.messageQueue = new MessageQueue(this.options.grpcMaxInFlight);

    if (this.options.verbose) {
      console.log("Stanterprise Reporter: Initialized with options:", {
        grpcAddress: this.options.grpcAddress,
        grpcEnabled: this.options.grpcEnabled,
        grpcTimeout: this.options.grpcTimeout,
        verbose: this.options.verbose,
      });
    }

    // Generate a UUID for runId
    this.runId = process.env.STANTERPRISE_RUN_ID || randomUUID();

    this.executionId = process.env.STANTERPRISE_EXECUTION_ID || randomUUID();

    // Initialize debug file (creates/truncates it) when debug mode is enabled
    initDebugFile(this.options);
  }

  onBegin(config: FullConfig, suite: Suite): void {
    this.runStartTime = new Date();
    setLocationRoot(config);
    if (config.shard) {
      this.metadata["shard.current"] = String(config.shard.current);
      this.metadata["shard.total"] = String(config.shard.total);
    }
    // Lazily create the client if enabled.
    if (this.options.grpcEnabled) {
      this.grpcClient = getClient(this.options);
      if (!this.grpcClient) {
        console.warn(
          `Stanterprise Reporter: Failed to create gRPC client. Disabling gRPC reporting.`,
        );
        this.options.grpcEnabled = false;
      }
    } else {
      if (this.options.verbose) {
        console.log(
          "Stanterprise Reporter: gRPC disabled via STANTERPRISE_GRPC_ENABLED=false",
        );
      }
    }
    if (this.options.verbose) {
      console.log(
        `Stanterprise Reporter: Test run started with ID: ${this.runId}`,
      );
      console.log(`Number of tests: ${suite.allTests().length}`);
      console.log(`Run started at: ${this.runStartTime.toISOString()}`);
      if (config.shard) {
        console.log(`Shard: ${config.shard.current} of ${config.shard.total}`);
      }
    }
    if (this.options.grpcEnabled) {
      handleOnBeginEvent(
        config,
        suite,
        process.env.STANTERPRISE_TEST_RUN_NAME || "Playwright Test Run",
        this.runId,
        this.executionId,
        this.grpcClient!,
        this.options,
        this.runStartTime,
        this.messageQueue,
      );
    }
  }

  async onExit(): Promise<void> {
    // Wait for all enqueued messages to be sent before closing the connection.
    await this.drainQueue();

    console.log(
      `Stanterprise Reporter: Test run completed - Run ID: ${this.runId}`,
    );
    // Cleanup gRPC client
    try {
      this.grpcClient?.close();
    } catch (e) {
      console.error(
        "Stanterprise Reporter: Error during gRPC client cleanup in onExit:",
        e,
      );
    }
  }

  private async drainQueue(): Promise<void> {
    const queue = this.messageQueue;
    if (queue.size === 0) {
      return;
    }
    const started = Date.now();
    const settledBefore = queue.settled;
    let announced = false;
    const timer = setTimeout(() => {
      announced = true;
      console.log(
        `Stanterprise Reporter: sending ${queue.size} pending event(s)...`,
      );
    }, 2000);
    try {
      await queue.drain();
    } finally {
      clearTimeout(timer);
    }
    if (announced) {
      const seconds = ((Date.now() - started) / 1000).toFixed(1);
      console.log(
        `Stanterprise Reporter: finished sending ${queue.settled - settledBefore} event(s) in ${seconds}s`,
      );
    }
  }

  onEnd(
    result: FullResult,
  ): Promise<{ status?: FullResult["status"] } | undefined | void> | void {
    const runDuration = Date.now() - this.runStartTime.getTime();
    if (this.options.verbose) {
      console.log(
        `Stanterprise Reporter: Test run ended - Run ID: ${this.runId}`,
      );
      console.log(`Final result: ${result.status}`);
      console.log(
        `Run duration: ${runDuration}ms (Playwright duration: ${result.duration}ms)`,
      );
      console.log(`Run start time: ${this.runStartTime.toISOString()}`);
      console.log(`Playwright start time: ${result.startTime.toISOString()}`);
    }

    if (this.options.grpcEnabled) {
      handleOnEndEvent(
        result,
        this.runId,
        this.executionId,
        this.grpcClient!,
        this.options,
        this.messageQueue,
        this.metadata,
      );
    }

    return Promise.resolve();
  }

  onTestBegin(test: TestCase, result: TestResult): void {
    if (this.options.verbose) {
      console.log(`Stanterprise Reporter: Test started - ${test.title}`);
      console.log(`  Run ID: ${this.runId}`);
      console.log(`  Test ID: ${test.id}`);
    }
    if (this.options.grpcEnabled) {
      handleOnTestBeginEvent(
        test,
        result,
        this.runId,
        this.executionId,
        this.grpcClient!,
        this.options,
        this.messageQueue,
      );
    }
  }

  async onStepBegin(
    test: TestCase,
    result: TestResult,
    step: TestStep,
  ): Promise<void> {
    if (this.options.verbose) {
      console.log(`Stanterprise Reporter: Step started - ${step.title}`);
      console.log(`  Category: ${step.category}`);
    }
    if (this.options.grpcEnabled) {
      handleOnStepBeginEvent(
        test,
        result,
        step,
        this.runId,
        this.executionId,
        this.grpcClient!,
        this.options,
        this.messageQueue,
      );
    }
  }

  onStepEnd(test: TestCase, result: TestResult, step: TestStep): void {
    if (this.options.verbose) {
      console.log(`Stanterprise Reporter: Step ended - ${step.title}`);
      console.log(`  Duration: ${step.duration}ms`);
    }
    if (this.options.grpcEnabled) {
      handleOnStepEndEvent(
        test,
        result,
        step,
        this.runId,
        this.executionId,
        this.grpcClient!,
        this.options,
        this.messageQueue,
      );
    }
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    if (this.options.verbose) {
      console.log(`Stanterprise Reporter: Test ended - ${test.title}`);
      console.log(`  Status: ${result.status}`);
      console.log(`  Duration: ${result.duration}ms`);
    }
    if (this.options.grpcEnabled) {
      handleOnTestEndEvent(
        test,
        result,
        this.runId,
        this.executionId,
        this.grpcClient!,
        this.options,
        this.messageQueue,
      );
    }
  }

  onError(error: TestError): void {
    console.error(
      "Stanterprise Reporter: An error occurred during the test run",
    );
    console.error(`Error: ${error.message}`);
    if (error.stack) {
      console.error(`Stack trace: ${error.stack}`);
    }
    if (this.options.grpcEnabled) {
      handleOnErrorEvent(
        error,
        this.runId,
        this.executionId,
        this.grpcClient!,
        this.options,
        this.messageQueue,
      );
    }
  }

  onStdErr(
    chunk: string | Buffer,
    test: void | TestCase,
    result: void | TestResult,
  ): void {
    console.error(
      `Stanterprise Reporter: Standard error output - ${chunk.toString()}`,
    );
  }

  onStdOut(
    chunk: string | Buffer,
    test: void | TestCase,
    result: void | TestResult,
  ): void {
    if (this.options.verbose) {
      console.log(
        `Stanterprise Reporter: Standard output - ${chunk.toString()}`,
      );
    }
  }
}
