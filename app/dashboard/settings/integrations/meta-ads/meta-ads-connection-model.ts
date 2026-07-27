export type MetaAdAccount = {
  id: string;
  name: string;
  accountStatus: number | null;
  currency: string | null;
};

export type MetaBusiness = {
  id: string;
  name: string;
  accounts: MetaAdAccount[];
};

export type MetaConnectionView = {
  connectionStatus: string;
  businessManagerId: string | null;
  businessManagerName: string | null;
  adAccountId: string | null;
  adAccountName: string | null;
  scheduledSyncEnabled: boolean;
  syncFrequency: string;
  lastSyncLabel: string;
  lastSyncStatus: string | null;
  lastTestStatus: string | null;
};

export type MetaSelection = {
  businessId: string;
  accountId: string;
};

const dateFormatter = new Intl.DateTimeFormat("en-IE", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Dublin"
});

export function formatMetaDateTime(value: string | null) {
  return value ? dateFormatter.format(new Date(value)) : "Not yet";
}

export function initialMetaSelection(connection: MetaConnectionView | null): MetaSelection {
  return {
    businessId: connection?.businessManagerId ?? "",
    accountId: connection?.adAccountId ?? ""
  };
}

export function uniqueSortedMetaAccounts(accounts: readonly MetaAdAccount[]) {
  const unique = new Map<string, MetaAdAccount>();
  for (const account of accounts) if (!unique.has(account.id)) unique.set(account.id, account);
  return [...unique.values()].sort((left, right) => {
    const activeFirst = Number(right.accountStatus === 1) - Number(left.accountStatus === 1);
    return activeFirst || left.name.localeCompare(right.name, "en", { sensitivity: "base" }) || left.id.localeCompare(right.id, "en");
  });
}

export function normaliseMetaBusinesses(businesses: readonly MetaBusiness[]) {
  const unique = new Map<string, MetaBusiness>();
  for (const business of businesses) {
    const existing = unique.get(business.id);
    unique.set(business.id, {
      id: business.id,
      name: existing?.name ?? business.name,
      accounts: uniqueSortedMetaAccounts([...(existing?.accounts ?? []), ...business.accounts])
    });
  }
  return [...unique.values()].sort((left, right) => {
    const personalLast = Number(left.id === "personal") - Number(right.id === "personal");
    return personalLast || left.name.localeCompare(right.name, "en", { sensitivity: "base" }) || left.id.localeCompare(right.id, "en");
  });
}

export function selectedMetaBusiness(businesses: readonly MetaBusiness[], businessId: string) {
  return businesses.find((business) => business.id === businessId) ?? null;
}

export function selectableMetaAccounts(businesses: readonly MetaBusiness[], businessId: string) {
  const selectedBusiness = selectedMetaBusiness(businesses, businessId);
  const personalAccess = businesses.find((business) => business.id === "personal") ?? null;
  const selectedAccounts = selectedBusiness?.accounts ?? [];
  const usePersonalAccounts = selectedBusiness?.id !== "personal" && selectedAccounts.length === 0 && Boolean(personalAccess?.accounts.length);
  return uniqueSortedMetaAccounts(usePersonalAccounts ? personalAccess?.accounts ?? [] : selectedAccounts);
}

export function isMetaSaveDisabled(pending: boolean, accountId: string) {
  return pending || !accountId;
}
