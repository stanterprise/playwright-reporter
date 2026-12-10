import { expect, test } from "@playwright/test";

test("01 plain pass", async () => {});
test("02 plain fail", async () => {
  expect(1).toBe(2);
});
test.fail("03 test.fail declared, fails", async () => {
  expect(1).toBe(2);
});
test.fail("04 test.fail declared, passes", async () => {});
test("05 test.fail in body, fails", async () => {
  test.fail();
  expect(1).toBe(2);
});
test("06 conditional test.fail, fails", async () => {
  test.fail(true, "known bug");
  expect(1).toBe(2);
});
test("07 test.fail with timeout", async () => {
  test.fail();
  await new Promise((resolve) => setTimeout(resolve, 1000));
});
test.skip("08 test.skip declared", async () => {});
test("09 test.skip in body", async () => {
  test.skip();
});
test("10 conditional test.skip", async () => {
  test.skip(true, "reason");
});
test.fixme("11 test.fixme declared", async () => {});
test("12 test.fixme in body", async () => {
  test.fixme();
});
test.describe("retry outcomes", () => {
  test.describe.configure({ retries: 1 });
  test("13 fail then pass retry", async ({}, testInfo) => {
    expect(testInfo.retry).toBe(1);
  });
  test.fail("14 test.fail pass then fail retry", async ({}, testInfo) => {
    if (testInfo.retry === 1) expect(1).toBe(2);
  });
  test("19 failure then skip retry", async ({}, testInfo) => {
    if (testInfo.retry === 1) test.skip();
    expect(1).toBe(2);
  });
});
test("15 plain timeout", async () => {
  await new Promise((resolve) => setTimeout(resolve, 1000));
});
test("16 test.slow and pass", async () => {
  test.slow();
});
test("17 soft assertion failure", async () => {
  expect.soft(1).toBe(2);
});
test("18 expectedStatus changed in test", async () => {
  test.info().expectedStatus = "failed";
  expect(1).toBe(2);
});
test.describe("20 test.fail on describe", () => {
  test.fail();
  test("20 test.fail on describe", async () => {
    expect(1).toBe(2);
  });
});
