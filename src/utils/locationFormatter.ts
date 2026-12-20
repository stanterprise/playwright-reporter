import * as path from "path";
import type { FullConfig, Location } from "@playwright/test/reporter";

let locationRoot: string | undefined;

/**
 * Sets the directory that reported locations are made relative to: the folder
 * containing the Playwright config (usually the repository root), falling back
 * to `config.rootDir`.
 */
export function setLocationRoot(
  config: Pick<FullConfig, "configFile" | "rootDir">,
): void {
  locationRoot = config.configFile
    ? path.dirname(config.configFile)
    : config.rootDir || undefined;
}

/**
 * Formats a Playwright location as `file:line:column`, with the file relative
 * to the location root and using forward slashes, matching Playwright's HTML
 * report. Files outside the root keep their absolute path.
 */
export function formatLocation(location?: Location): string | undefined {
  if (!location?.file) return undefined;
  let file = location.file;
  if (locationRoot) {
    const relative = path.relative(locationRoot, file);
    if (relative && !relative.startsWith("..") && !path.isAbsolute(relative)) {
      file = relative;
    }
  }
  return `${file.replace(/\\/g, "/")}:${location.line}:${location.column}`;
}
