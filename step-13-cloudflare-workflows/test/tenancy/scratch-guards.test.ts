import { describe, expect, it } from "vitest";
import {
  onlyMissingBindings,
  parseScratchUrl,
  PLACEHOLDER_URL,
  ScratchGuardError,
  supplied,
} from "../support/scratch-guards";

/**
 * Pure guard tests with synthetic hosts and roles. No credential or external
 * database is used.
 */

const HOST = "scratch.example.test";
const OWNER = "neondb_owner";
const WORKER = "stockroom_app";

function categoryOf(run: () => unknown): string {
  try {
    run();
    return "NO_ERROR";
  } catch (error) {
    return error instanceof ScratchGuardError ? error.category : "UNKNOWN";
  }
}

describe("supplied", () => {
  it("rejects empty and the documented placeholder only", () => {
    expect(supplied("")).toBe(false);
    expect(supplied(PLACEHOLDER_URL)).toBe(false);
    expect(supplied("postgres://owner:x@scratch.example.test/testdb")).toBe(
      true,
    );
  });
});

describe("onlyMissingBindings", () => {
  it("is true only for a non-empty all-missing list", () => {
    expect(onlyMissingBindings([])).toBe(false);
    expect(
      onlyMissingBindings([
        "HYPERDRIVE: MISSING_BINDING",
        "TEST_FIXTURE_OWNER_URL_SHARED: MISSING_BINDING",
      ]),
    ).toBe(true);
    expect(
      onlyMissingBindings([
        "HYPERDRIVE: MISSING_BINDING",
        "SCRATCH_EXPECTED_HOST: MISSING_OR_MALFORMED",
      ]),
    ).toBe(false);
  });
});

describe("parseScratchUrl", () => {
  it("accepts the confirmed host and owner role", () => {
    expect(
      parseScratchUrl(
        "postgres://neondb_owner:x@scratch.example.test:5432/stockroom_scratch",
        "TEST_FIXTURE_OWNER_URL_SHARED",
        OWNER,
        HOST,
      ),
    ).toEqual({
      host: HOST,
      port: "5432",
      database: "stockroom_scratch",
      role: OWNER,
    });
  });

  it("rejects an unexpected host, including a production host", () => {
    expect(
      categoryOf(() =>
        parseScratchUrl(
          "postgres://neondb_owner:x@prod.example.test/stockroom_test",
          "OWNER",
          OWNER,
          HOST,
        ),
      ),
    ).toBe("HOST_MISMATCH");
  });

  it("rejects a production database name and a non-disposable name", () => {
    expect(
      categoryOf(() =>
        parseScratchUrl(
          `postgres://${OWNER}:x@${HOST}/neondb`,
          "OWNER",
          OWNER,
          HOST,
        ),
      ),
    ).toBe("DATABASE_NAME_REJECTED");

    expect(
      categoryOf(() =>
        parseScratchUrl(
          `postgres://${OWNER}:x@${HOST}/stockroom`,
          "OWNER",
          OWNER,
          HOST,
        ),
      ),
    ).toBe("DATABASE_NAME_REJECTED");
  });

  it("rejects a malformed URL, a wrong scheme and an empty host", () => {
    expect(
      categoryOf(() => parseScratchUrl("not-a-url", "OWNER", OWNER, HOST)),
    ).toBe("MISSING_OR_MALFORMED");

    expect(
      categoryOf(() =>
        parseScratchUrl(
          "mysql://owner:x@scratch.example.test/testdb",
          "OWNER",
          OWNER,
          HOST,
        ),
      ),
    ).toBe("MISSING_OR_MALFORMED");

    expect(
      categoryOf(() =>
        parseScratchUrl(
          `postgres://${OWNER}:x@${HOST}/testdb`,
          "OWNER",
          OWNER,
          "",
        ),
      ),
    ).toBe("MISSING_OR_MALFORMED");
  });

  it("rejects the wrong role", () => {
    expect(
      categoryOf(() =>
        parseScratchUrl(
          `postgres://${WORKER}:x@${HOST}/testdb`,
          "OWNER",
          OWNER,
          HOST,
        ),
      ),
    ).toBe("ROLE_MISMATCH");
  });

  it("accepts a Miniflare Hyperdrive sentinel only for the Worker role", () => {
    const sentinel = `${"a".repeat(32)}.hyperdrive.local`;

    expect(
      parseScratchUrl(
        `postgres://${WORKER}:x@${sentinel}:5432/testdb`,
        "HYPERDRIVE",
        WORKER,
        HOST,
      ).host,
    ).toBe(sentinel);

    expect(
      categoryOf(() =>
        parseScratchUrl(
          `postgres://${OWNER}:x@${sentinel}:5432/testdb`,
          "OWNER",
          OWNER,
          HOST,
        ),
      ),
    ).toBe("HOST_MISMATCH");
  });

  it("keeps values out of the error message", () => {
    let message = "";
    try {
      parseScratchUrl(
        "postgres://neondb_owner:super-secret@prod.example.test/private-db",
        "OWNER",
        OWNER,
        HOST,
      );
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).toBe("OWNER: HOST_MISMATCH");
    for (const value of [
      "neondb_owner",
      "super-secret",
      "prod.example.test",
      "private-db",
    ]) {
      expect(message).not.toContain(value);
    }
  });
});
