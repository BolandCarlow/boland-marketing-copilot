import assert from "node:assert/strict";
import test from "node:test";
import { initialMetaConnectionActionState } from "./meta-ads-action-state.ts";
import {
  formatMetaDateTime,
  initialMetaSelection,
  isMetaSaveDisabled,
  normaliseMetaBusinesses,
  selectableMetaAccounts,
  type MetaConnectionView
} from "./meta-ads-connection-model.ts";

const connection: MetaConnectionView = {
  connectionStatus: "connected",
  businessManagerId: "business-1",
  businessManagerName: "Boland Carlow",
  adAccountId: "act_893503347363068",
  adAccountName: "Boland Carlow Ads",
  scheduledSyncEnabled: true,
  syncFrequency: "daily",
  lastSyncLabel: "27 Jul 2026, 13:00",
  lastSyncStatus: "succeeded",
  lastTestStatus: "succeeded"
};

test("server props and the first client selection use the same saved values", () => {
  assert.deepEqual(initialMetaSelection(connection), {
    businessId: "business-1",
    accountId: "act_893503347363068"
  });
  assert.deepEqual(initialMetaConnectionActionState, { status: "idle", message: "" });
});

test("business and account selection stays stable after sorted account discovery", () => {
  const source = [{ id: "business-1", name: "Boland Carlow", accounts: [
    { id: "act_b", name: "Zulu", accountStatus: 2, currency: "EUR" },
    { id: "act_a", name: "Alpha", accountStatus: 1, currency: "EUR" },
    { id: "act_a", name: "Alpha duplicate", accountStatus: 1, currency: "EUR" }
  ] }];
  const businesses = normaliseMetaBusinesses(source);
  assert.deepEqual(source[0].accounts.map((account) => account.id), ["act_b", "act_a", "act_a"]);
  assert.equal(businesses[0].id, initialMetaSelection(connection).businessId);
  assert.deepEqual(selectableMetaAccounts(businesses, "business-1").map((account) => account.id), ["act_a", "act_b"]);
});

test("the save control re-enables after an action completes", () => {
  assert.equal(isMetaSaveDisabled(true, connection.adAccountId ?? ""), true);
  assert.equal(isMetaSaveDisabled(false, connection.adAccountId ?? ""), false);
});

test("last-sync text is fixed to the server-selected timezone", () => {
  assert.equal(formatMetaDateTime("2026-07-27T12:00:00.000Z"), "27 Jul 2026, 13:00");
});
