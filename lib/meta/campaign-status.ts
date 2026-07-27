export type MetaCampaignLifecycle = "active" | "paused" | "archived" | "deleted" | "completed" | "unknown";

/**
 * Meta's `effective_status` is the authoritative delivery state. The `status`
 * field is used only for older Graph responses which do not include it.
 */
export function metaCampaignEffectiveStatus(effectiveStatus: string | null | undefined, status: string | null | undefined) {
  return (effectiveStatus?.trim() || status?.trim() || "").toUpperCase() || null;
}

export function metaCampaignLifecycle(effectiveStatus: string | null | undefined, status: string | null | undefined): MetaCampaignLifecycle {
  const value = metaCampaignEffectiveStatus(effectiveStatus, status);
  if (value === "ACTIVE") return "active";
  if (value?.includes("DELETED")) return "deleted";
  if (value?.includes("ARCHIVED")) return "archived";
  if (value?.includes("PAUSED")) return "paused";
  if (value === "COMPLETED" || value === "ENDED" || value === "INACTIVE") return "completed";
  return "unknown";
}

export function isMetaCampaignActive(effectiveStatus: string | null | undefined, status: string | null | undefined) {
  return metaCampaignLifecycle(effectiveStatus, status) === "active";
}
