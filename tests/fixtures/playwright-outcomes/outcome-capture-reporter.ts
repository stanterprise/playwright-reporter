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
  retry: number;
  status: string;
};

export default class OutcomeCaptureReporter implements Reporter {
  private readonly outcomes = new Map<string, OutcomeRecord[]>();

  onTestEnd(test: TestCase, result: TestResult): void {
    const attempts = this.outcomes.get(test.title) ?? [];
    attempts.push({
      expectedStatus: test.expectedStatus,
      outcome: test.outcome(),
      retry: result.retry,
      status: result.status,
    });
    this.outcomes.set(test.title, attempts);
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
