/**
 * Utility functions for processing test attachments
 */
import type { TestResult, TestStep } from "@playwright/test/reporter";
import { common } from "@stanterprise/protobuf";
import { readFileSync, statSync } from "node:fs";

const Attachment = common.v1.common.Attachment;

const BYTES_PER_MB = 1_048_576;
const DEFAULT_MAX_ATTACHMENT_SIZE = 10 * BYTES_PER_MB;
const DEFAULT_MAX_TOTAL_ATTACHMENT_SIZE = 15 * BYTES_PER_MB;

/**
 * Process Playwright test attachments into protobuf Attachment objects
 * File-backed attachments are read locally and sent as content; local paths
 * are not useful to the Observer server.
 */
export function processAttachments(
  result: TestResult | TestStep,
  maxAttachmentSize: number = DEFAULT_MAX_ATTACHMENT_SIZE,
  maxTotalAttachmentSize: number = DEFAULT_MAX_TOTAL_ATTACHMENT_SIZE,
): InstanceType<typeof Attachment>[] {
  const attachments: InstanceType<typeof Attachment>[] = [];

  if (!result.attachments || result.attachments.length === 0) {
    return attachments;
  }

  let totalAttachmentSize = 0;

  for (const attachment of result.attachments) {
    const att = new Attachment({
      name: attachment.name,
      mime_type: attachment.contentType,
    });

    let content = attachment.body;
    if (attachment.path) {
      try {
        const fileSize = statSync(attachment.path).size;
        if (fileSize > maxAttachmentSize) {
          warnAttachmentTooLarge(attachment.name, fileSize, maxAttachmentSize);
          attachments.push(att);
          continue;
        }
        if (totalAttachmentSize + fileSize > maxTotalAttachmentSize) {
          warnAttachmentExceedsTotal(
            attachment.name,
            fileSize,
            maxTotalAttachmentSize,
          );
          attachments.push(att);
          continue;
        }
        content = readFileSync(attachment.path);
      } catch (error) {
        console.error(
          `Failed to read attachment "${attachment.name}" from its file path`,
          error,
        );
        attachments.push(att);
        continue;
      }
    }

    if (content) {
      const bodySize = content.length;

      if (bodySize > maxAttachmentSize) {
        warnAttachmentTooLarge(attachment.name, bodySize, maxAttachmentSize);
        attachments.push(att);
        continue;
      }

      if (totalAttachmentSize + bodySize > maxTotalAttachmentSize) {
        warnAttachmentExceedsTotal(
          attachment.name,
          bodySize,
          maxTotalAttachmentSize,
        );
        attachments.push(att);
        continue;
      }

      att.content = content;
      totalAttachmentSize += bodySize;
    }

    attachments.push(att);
  }

  return attachments;
}

function warnAttachmentTooLarge(
  name: string,
  size: number,
  maxSize: number,
): void {
  console.warn(
    `Attachment "${name}" (${(size / BYTES_PER_MB).toFixed(2)}MB) exceeds max size ` +
      `(${(maxSize / BYTES_PER_MB).toFixed(2)}MB). Skipping content.`,
  );
}

function warnAttachmentExceedsTotal(
  name: string,
  size: number,
  maxTotalSize: number,
): void {
  console.warn(
    `Attachment "${name}" (${(size / BYTES_PER_MB).toFixed(
      2,
    )}MB) would exceed total attachment size limit ` +
      `(${(maxTotalSize / BYTES_PER_MB).toFixed(2)}MB). Skipping content.`,
  );
}

/**
 * Extract error information from test results
 */
export function extractErrorInfo(result: TestResult): {
  errorMessage: string;
  stackTrace: string;
  errors: string[];
} {
  let errorMessage = "";
  let stackTrace = "";
  const errors: string[] = [];

  if (result.errors && result.errors.length > 0) {
    errorMessage = result.errors.map((e) => e.message || "").join("\n");
    stackTrace = result.errors.map((e) => e.stack || "").join("\n");
    errors.push(...result.errors.map((e) => e.message || ""));
  }

  return { errorMessage, stackTrace, errors };
}
