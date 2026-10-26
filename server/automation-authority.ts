import type { Identity } from "./supabase";
import { serviceClient } from "./supabase";
import type { AutomationSnapshot } from "../src/domain/automation-v3";
import type { AutomationState } from "../src/domain/automation-types";
import type { AutomationVersions } from "../src/domain/automation-v3";
export async function loadAutomationAuthority(
  id: Identity,
): Promise<{
  state: AutomationState | undefined;
  versions?: AutomationVersions;
}> {
  const normalized = async () => {
    const { state, ...versions } = await normalizedSnapshot(id);
    return { state, versions };
  };
  if (await normalizedActive(id)) return normalized();
  const legacy = await id.client
    .from("automation_state")
    .select("data")
    .eq("tenant_id", id.tenantId)
    .maybeSingle();
  if (legacy.error) throw legacy.error;
  // Activation can occur between the initial capability check and this read.
  // Re-resolve after reading JSON; never return an archive selected by that race.
  if (await normalizedActive(id)) return normalized();
  return { state: legacy.data?.data };
}

export async function normalizedActive(id: Identity): Promise<boolean> {
  const result = await id.client
    .from("automation_v3_control")
    .select("active")
    .eq("tenant_id", id.tenantId)
    .maybeSingle();
  if (result.error) {
    // Core does not yet have R3 installed. Only an absent relation is a legacy
    // capability; outages/permission failures must never select stale JSON.
    if (
      process.env.SELLERPIECE_R3_ENABLED !== "true" &&
      ["42P01", "PGRST205"].includes(result.error.code)
    )
      return false;
    throw Object.assign(
      new Error("Automation authority could not be verified"),
      { status: 503 },
    );
  }
  if (!result.data?.active) return false;
  if (process.env.SELLERPIECE_R3_ENABLED !== "true")
    throw Object.assign(
      new Error(
        "Normalized workspace requires R3 support; rollback explicitly before using legacy mode",
      ),
      { status: 503 },
    );
  return true;
}
export async function normalizedSnapshot(
  id: Identity,
): Promise<AutomationSnapshot> {
  const result = await serviceClient().rpc("automation_v3_bootstrap", {
    p_tenant: id.tenantId,
    p_actor: id.userId,
  });
  if (result.error)
    throw Object.assign(new Error("Normalized workspace could not be loaded"), {
      status: 503,
    });
  return result.data as AutomationSnapshot;
}
