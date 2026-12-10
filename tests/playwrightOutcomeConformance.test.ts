import { spawnSync } from "child_process";
import { mkdtempSync, readFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";

type CapturedOutcome = {
  expectedStatus: string;
  outcome: string;
  retry: number;
  status: string;
};

type FinalOutcome = Omit<CapturedOutcome, "retry">;

const expectedOutcomes: Record<string, FinalOutcome> = {
  "01 plain pass": {
    expectedStatus: "passed",
    outcome: "expected",
    status: "passed",
  },
  "02 plain fail": {
    expectedStatus: "passed",
    outcome: "unexpected",
    status: "failed",
  },
  "03 test.fail declared, fails": {
    expectedStatus: "failed",
    outcome: "expected",
    status: "failed",
  },
  "04 test.fail declared, passes": {
    expectedStatus: "failed",
    outcome: "unexpected",
    status: "passed",
  },
  "05 test.fail in body, fails": {
    expectedStatus: "failed",
    outcome: "expected",
    status: "failed",
  },
  "06 conditional test.fail, fails": {
    expectedStatus: "failed",
    outcome: "expected",
    status: "failed",
  },
  "07 test.fail with timeout": {
    expectedStatus: "failed",
    outcome: "unexpected",
    status: "timedOut",
  },
  "08 test.skip declared": {
    expectedStatus: "skipped",
    outcome: "skipped",
    status: "skipped",
  },
  "09 test.skip in body": {
    expectedStatus: "skipped",
    outcome: "skipped",
    status: "skipped",
  },
  "10 conditional test.skip": {
    expectedStatus: "skipped",
    outcome: "skipped",
    status: "skipped",
  },
  "11 test.fixme declared": {
    expectedStatus: "skipped",
    outcome: "skipped",
    status: "skipped",
  },
  "12 test.fixme in body": {
    expectedStatus: "skipped",
    outcome: "skipped",
    status: "skipped",
  },
  "13 fail then pass retry": {
    expectedStatus: "passed",
    outcome: "flaky",
    status: "passed",
  },
  "14 test.fail pass then fail retry": {
    expectedStatus: "failed",
    outcome: "flaky",
    status: "failed",
  },
  "15 plain timeout": {
    expectedStatus: "passed",
    outcome: "unexpected",
    status: "timedOut",
  },
  "16 test.slow and pass": {
    expectedStatus: "passed",
    outcome: "expected",
    status: "passed",
  },
  "17 soft assertion failure": {
    expectedStatus: "passed",
    outcome: "unexpected",
    status: "failed",
  },
  "18 expectedStatus changed in test": {
    expectedStatus: "failed",
    outcome: "expected",
    status: "failed",
  },
  "19 failure then skip retry": {
    expectedStatus: "skipped",
    outcome: "flaky",
    status: "skipped",
  },
  "20 test.fail on describe": {
    expectedStatus: "failed",
    outcome: "expected",
    status: "failed",
  },
};

const expectedRetryAttempts: Record<string, CapturedOutcome[]> = {
  "13 fail then pass retry": [
    {
      expectedStatus: "passed",
      outcome: "unexpected",
      retry: 0,
      status: "failed",
    },
    {
      expectedStatus: "passed",
      outcome: "flaky",
      retry: 1,
      status: "passed",
    },
  ],
  "14 test.fail pass then fail retry": [
    {
      expectedStatus: "failed",
      outcome: "unexpected",
      retry: 0,
      status: "passed",
    },
    {
      expectedStatus: "failed",
      outcome: "flaky",
      retry: 1,
      status: "failed",
    },
  ],
  "19 failure then skip retry": [
    {
      expectedStatus: "passed",
      outcome: "unexpected",
      retry: 0,
      status: "failed",
    },
    {
      expectedStatus: "skipped",
      outcome: "flaky",
      retry: 1,
      status: "skipped",
    },
  ],
};

describe("Playwright outcome conformance", () => {
  jest.setTimeout(55_000);

  it("captures expectedStatus, raw attempt status, and outcome for all scenarios", () => {
    const tempDir = mkdtempSync(path.join(tmpdir(), "pw-outcome-conformance-"));
    const capturePath = path.join(tempDir, "outcomes.json");

    try {
      const env: NodeJS.ProcessEnv = {
        ...process.env,
        PW_OUTCOME_CAPTURE_PATH: capturePath,
      };
      delete env.JEST_WORKER_ID;
      const run = spawnSync(
        path.resolve(__dirname, "../node_modules/.bin/playwright"),
        [
          "test",
          "--config",
          path.resolve(
            __dirname,
            "fixtures/playwright-outcomes/playwright.config.ts",
          ),
        ],
        {
          cwd: path.resolve(__dirname, "fixtures/playwright-outcomes"),
          env,
          stdio: "pipe",
          timeout: 45_000,
        },
      );
      if (run.error || run.signal || run.status !== 1) {
        throw new Error(
          `Playwright conformance run exited unexpectedly (status ${run.status}, signal ${run.signal}): ${run.stdout.toString()}\n${run.stderr.toString()}`,
        );
      }
      const captured = JSON.parse(
        readFileSync(capturePath, "utf8"),
      ) as Record<string, CapturedOutcome[]>;
      if (Object.keys(captured).length === 0) {
        throw new Error(
          `Playwright captured no tests. stdout: ${run.stdout.toString()}\nstderr: ${run.stderr.toString()}`,
        );
      }
      const finalOutcomes = Object.fromEntries(
        Object.entries(captured).map(([title, attempts]) => {
          const { expectedStatus, outcome, status } = attempts.at(-1) ?? {};
          return [title, { expectedStatus, outcome, status }];
        }),
      );
      expect(finalOutcomes).toEqual(expectedOutcomes);
      for (const [title, attempts] of Object.entries(expectedRetryAttempts)) {
        expect(captured[title]).toEqual(attempts);
      }
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
