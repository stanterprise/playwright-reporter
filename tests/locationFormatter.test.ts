import * as path from "path";
import {
  formatLocation,
  setLocationRoot,
} from "../src/utils/locationFormatter";

describe("formatLocation", () => {
  const root = path.resolve("/work/repo");

  beforeEach(() => {
    setLocationRoot({
      configFile: path.join(root, "playwright.config.ts"),
      rootDir: path.join(root, "tests"),
    });
  });

  it("makes files relative to the config folder", () => {
    expect(
      formatLocation({
        file: path.join(root, "tests", "ui", "login.spec.ts"),
        line: 12,
        column: 5,
      }),
    ).toBe("tests/ui/login.spec.ts:12:5");
  });

  it("keeps absolute paths for files outside the config folder", () => {
    const outside = path.resolve("/elsewhere/shared.ts");
    expect(formatLocation({ file: outside, line: 1, column: 2 })).toBe(
      `${outside.replace(/\\/g, "/")}:1:2`,
    );
  });

  it("falls back to rootDir when there is no config file", () => {
    setLocationRoot({ configFile: undefined, rootDir: root });
    expect(
      formatLocation({ file: path.join(root, "a.spec.ts"), line: 3, column: 1 }),
    ).toBe("a.spec.ts:3:1");
  });

  it("returns undefined without a location", () => {
    expect(formatLocation(undefined)).toBeUndefined();
  });
});
