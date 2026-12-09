export type OfferStatusCategory = "active" | "limited" | "paused" | "testing" | "other";

export function formatOfferStatusLabel(rawStatus?: string | null): string {
  const cleaned = String(rawStatus ?? "").trim();
  if (!cleaned) return "Active";
  return cleaned;
}

export function classifyOfferStatus(rawStatus?: string | null): OfferStatusCategory {
  const low = String(rawStatus ?? "")
    .trim()
    .toLowerCase();
  if (!low || ["active", "live", "approved", "enabled", "running"].includes(low)) {
    return "active";
  }
  if (["testing", "test"].includes(low) || low.includes("test")) {
    return "testing";
  }
  if (
    ["paused", "inactive", "stopped", "disabled", "suspended", "expired", "offline"].includes(
      low,
    ) ||
    low.includes("pause") ||
    low.includes("inactiv") ||
    low.includes("stop")
  ) {
    return "paused";
  }
  if (
    [
      "limited",
      "capped",
      "cap reached",
      "daily cap reached",
      "throttle",
      "throttled",
      "restricted",
      "pending",
    ].includes(low) ||
    low.includes("limit") ||
    low.includes("cap") ||
    low.includes("restrict") ||
    low.includes("throttl")
  ) {
    return "limited";
  }
  return "other";
}
