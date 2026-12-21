/**
 * Tests for options mapper to ensure all options are preserved
 */
import defineOptions from "../src/utils/optionsMapper";
import { StanterpriseReporterOptions } from "../src/types";

describe("defineOptions", () => {
  beforeEach(() => {
    // Clear any environment variables that might affect tests
    delete process.env.STANTERPRISE_GRPC_ADDRESS;
    delete process.env.STANTERPRISE_GRPC_ENABLED;
    delete process.env.STANTERPRISE_GRPC_TLS;
    delete process.env.STANTERPRISE_GRPC_HOST;
    delete process.env.STANTERPRISE_GRPC_PORT;
    delete process.env.STANTERPRISE_DEBUG;
    delete process.env.STANTERPRISE_DEBUG_FILE;
    delete process.env.STANTERPRISE_MAX_IN_FLIGHT;
  });

  it("defaults grpcMaxInFlight to 16 and reads STANTERPRISE_MAX_IN_FLIGHT", () => {
    expect(defineOptions({}).grpcMaxInFlight).toBe(16);
    process.env.STANTERPRISE_MAX_IN_FLIGHT = "4";
    expect(defineOptions({}).grpcMaxInFlight).toBe(4);
    expect(defineOptions({ grpcMaxInFlight: 2 }).grpcMaxInFlight).toBe(2);
    process.env.STANTERPRISE_MAX_IN_FLIGHT = "0";
    expect(() => defineOptions({})).toThrow(RangeError);
  });

  it("should apply default values for all options", () => {
    const result = defineOptions({});

    expect(result.grpcAddress).toBe("localhost:50051");
    expect(result.grpcEnabled).toBe(true);
    expect(result.grpcTimeout).toBe(1000);
    expect(result.grpcMaxMessageSize).toBe(104857600);
    expect(result.maxAttachmentSize).toBe(10485760);
    expect(result.maxTotalAttachmentSize).toBe(31457280);
    expect(result.verbose).toBe(false);
    expect(result.grpcMaxRetries).toBe(3);
    expect(result.grpcRetryDelay).toBe(100);
    expect(result.debug).toBe(false);
    expect(result.debugFile).toBe("stanterprise-debug.jsonl");
    expect(result.tls).toBe(true);
  });

  it("should preserve user-provided retry options", () => {
    const result = defineOptions({
      grpcMaxRetries: 5,
      grpcRetryDelay: 200,
    });

    expect(result.grpcMaxRetries).toBe(5);
    expect(result.grpcRetryDelay).toBe(200);
  });

  it("should preserve all user-provided options", () => {
    const providedOptions: StanterpriseReporterOptions = {
      grpcAddress: "example.com:50051",
      grpcEnabled: false,
      grpcTimeout: 2000,
      grpcMaxMessageSize: 200_000_000,
      maxAttachmentSize: 20_000_000,
      maxTotalAttachmentSize: 30_000_000,
      verbose: true,
      grpcMaxRetries: 10,
      grpcRetryDelay: 500,
      tls: false,
    };

    const result = defineOptions(providedOptions);

    expect(result.grpcAddress).toBe("example.com:50051");
    expect(result.grpcEnabled).toBe(false);
    expect(result.grpcTimeout).toBe(2000);
    expect(result.grpcMaxMessageSize).toBe(200_000_000);
    expect(result.maxAttachmentSize).toBe(20_000_000);
    expect(result.maxTotalAttachmentSize).toBe(30_000_000);
    expect(result.verbose).toBe(true);
    expect(result.grpcMaxRetries).toBe(10);
    expect(result.grpcRetryDelay).toBe(500);
    expect(result.tls).toBe(false);
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    "should reject invalid maxAttachmentSize value %s",
    (value) => {
      expect(() => defineOptions({ maxAttachmentSize: value })).toThrow(
        "maxAttachmentSize must be a finite non-negative number",
      );
    },
  );

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    "should reject invalid maxTotalAttachmentSize value %s",
    (value) => {
      expect(() => defineOptions({ maxTotalAttachmentSize: value })).toThrow(
        "maxTotalAttachmentSize must be a finite non-negative number",
      );
    },
  );

  it("should allow zero attachment size limits", () => {
    const result = defineOptions({
      maxAttachmentSize: 0,
      maxTotalAttachmentSize: 0,
    });

    expect(result.maxAttachmentSize).toBe(0);
    expect(result.maxTotalAttachmentSize).toBe(0);
  });

  it("should use environment variables when options not provided", () => {
    process.env.STANTERPRISE_GRPC_ADDRESS = "env-server.com:50051";
    process.env.STANTERPRISE_GRPC_ENABLED = "false";
    process.env.STANTERPRISE_GRPC_TLS = "false";

    const result = defineOptions({});

    expect(result.grpcAddress).toBe("env-server.com:50051");
    expect(result.grpcEnabled).toBe(false);
    expect(result.tls).toBe(false);
  });

  it("should prefer provided options over environment variables", () => {
    process.env.STANTERPRISE_GRPC_ADDRESS = "env-server.com:50051";
    process.env.STANTERPRISE_GRPC_ENABLED = "false";
    process.env.STANTERPRISE_GRPC_TLS = "false";

    const result = defineOptions({
      grpcAddress: "config-server.com:50051",
      grpcEnabled: true,
      tls: true,
    });

    expect(result.grpcAddress).toBe("config-server.com:50051");
    expect(result.grpcEnabled).toBe(true);
    expect(result.tls).toBe(true);
  });

  it("should prefer STANTERPRISE_GRPC_ADDRESS over STANTERPRISE_GRPC_HOST and STANTERPRISE_GRPC_PORT", () => {
    process.env.STANTERPRISE_GRPC_ADDRESS = "env-address:50051";
    process.env.STANTERPRISE_GRPC_HOST = "env-host";
    process.env.STANTERPRISE_GRPC_PORT = "7000";

    const result = defineOptions({});

    expect(result.grpcAddress).toBe("env-address:50051");
  });

  it("should build the gRPC address from environment host and port", () => {
    process.env.STANTERPRISE_GRPC_HOST = "env-host";
    process.env.STANTERPRISE_GRPC_PORT = "7000";

    const result = defineOptions({});

    expect(result.grpcAddress).toBe("env-host:7000");
  });

  it("should use the default port when only environment host is provided", () => {
    process.env.STANTERPRISE_GRPC_HOST = "env-host";

    const result = defineOptions({});

    expect(result.grpcAddress).toBe("env-host:50051");
  });

  it("should build the gRPC address from provided host and port", () => {
    const result = defineOptions({
      grpcHost: "config-host",
      grpcPort: 6000,
    });

    expect(result.grpcAddress).toBe("config-host:6000");
  });

  it("should use the default port when only a provided host is set", () => {
    const result = defineOptions({
      grpcHost: "config-host",
    });

    expect(result.grpcAddress).toBe("config-host:50051");
  });

  it("should prefer a provided grpcAddress over a provided host and port", () => {
    const result = defineOptions({
      grpcAddress: "config-address:50051",
      grpcHost: "config-host",
      grpcPort: 6000,
    });

    expect(result.grpcAddress).toBe("config-address:50051");
  });

  it("should prefer environment host and port over provided host and port", () => {
    process.env.STANTERPRISE_GRPC_HOST = "env-host";
    process.env.STANTERPRISE_GRPC_PORT = "7000";

    const result = defineOptions({
      grpcHost: "config-host",
      grpcPort: 6000,
    });

    expect(result.grpcAddress).toBe("env-host:7000");
  });

  it("should handle grpcMaxRetries of 0", () => {
    const result = defineOptions({
      grpcMaxRetries: 0,
    });

    expect(result.grpcMaxRetries).toBe(0);
  });

  it("should use nullish coalescing for grpcMaxRetries to support 0 value", () => {
    // Test that 0 is preserved (not replaced with default)
    const result1 = defineOptions({ grpcMaxRetries: 0 });
    expect(result1.grpcMaxRetries).toBe(0);

    // Test that undefined gets default
    const result2 = defineOptions({});
    expect(result2.grpcMaxRetries).toBe(3);
  });

  it("should enable debug via STANTERPRISE_DEBUG environment variable", () => {
    process.env.STANTERPRISE_DEBUG = "true";
    expect(defineOptions({}).debug).toBe(true);

    process.env.STANTERPRISE_DEBUG = "TRUE";
    expect(defineOptions({}).debug).toBe(true);

    process.env.STANTERPRISE_DEBUG = "True";
    expect(defineOptions({}).debug).toBe(true);
  });

  it("should set debugFile via STANTERPRISE_DEBUG_FILE environment variable", () => {
    process.env.STANTERPRISE_DEBUG_FILE = "env-debug.jsonl";

    const result = defineOptions({});

    expect(result.debugFile).toBe("env-debug.jsonl");
  });

  it("should prefer provided debug options over environment variables", () => {
    process.env.STANTERPRISE_DEBUG = "true";
    process.env.STANTERPRISE_DEBUG_FILE = "env-debug.jsonl";

    const result = defineOptions({
      debug: false,
      debugFile: "config-debug.jsonl",
    });

    expect(result.debug).toBe(false);
    expect(result.debugFile).toBe("config-debug.jsonl");
  });

  it("should enable tls when STANTERPRISE_GRPC_TLS is true regardless of casing", () => {
    process.env.STANTERPRISE_GRPC_TLS = "TRUE";
    expect(defineOptions({}).tls).toBe(true);

    process.env.STANTERPRISE_GRPC_TLS = "True";
    expect(defineOptions({}).tls).toBe(true);
  });

  it("should default tls to true when STANTERPRISE_GRPC_TLS is unset or not true", () => {
    expect(defineOptions({}).tls).toBe(true);

    process.env.STANTERPRISE_GRPC_TLS = "invalid";
    expect(defineOptions({}).tls).toBe(false);
  });
});
