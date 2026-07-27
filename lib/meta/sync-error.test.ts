import assert from "node:assert/strict";
import test from "node:test";
import { metaSyncErrorMessage } from "./sync-error.ts";

test("keeps a plain Supabase error diagnostic instead of replacing it with a generic sync error", () => {
  assert.equal(
    metaSyncErrorMessage({ message: "Column campaigns.meta_effective_status does not exist", details: "schema cache is stale", hint: "Apply the migration", code: "PGRST204" }),
    "Column campaigns.meta_effective_status does not exist schema cache is stale Apply the migration (PGRST204)"
  );
});

test("uses normal Error messages and never serializes arbitrary error objects", () => {
  assert.equal(metaSyncErrorMessage(new Error("Meta returned an invalid token.")), "Meta returned an invalid token.");
  assert.equal(metaSyncErrorMessage({ value: "not diagnostic" }), "Meta Ads sync failed without a diagnostic message.");
});
