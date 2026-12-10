import { writeFileSync } from "fs";
import type {
  FullResult,
  Reporter,
  TestCase,
  TestResult,
} from "@playwright/test/reporter";

type OutcomeRecord = {
  expectedStatus: string;
  outcome: string;
  status: string;
};

export default class OutcomeCaptureReporter implements Reporter {
  private readonly outcomes = new Map<string, OutcomeRecord>();

  onTestEnd(test: TestCase, result: TestResult): void {
    this.outcomes.set(test.title, {
      expectedStatus: test.expectedStatus,
      outcome: test.outcome(),
      status: result.status,
    });
  }

  onEnd(_result: FullResult): void {
    const capturePath = process.env.PW_OUTCOME_CAPTURE_PATH;
    if (!capturePath) {
      throw new Error("PW_OUTCOME_CAPTURE_PATH is required");
    }
    writeFileSync(
      capturePath,
      JSON.stringify(Object.fromEntries(this.outcomes), null, 2),
    );
  }
}
