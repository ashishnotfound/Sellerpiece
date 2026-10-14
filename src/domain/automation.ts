import type { AutomationState, AutomationControl } from "./automation-types";
export function defaultAutomation(): AutomationState {
  const control = (): AutomationControl => ({
    currency: "INR",
    enabled: false,
    mode: "Read only",
    emergencyStop: false,
    maxDailyChanges: 20,
    maxBidChangeBps: 1000,
    maxBudgetChangeBps: 1000,
    maxDailyBudget: 100000,
    spendLimit: 100000,
  });
  return {
    revision: 0,
    repricer: control(),
    ppc: control(),
    protections: [],
    rules: [],
    assignments: [],
    models: [],
    observations: [],
    campaigns: [],
    adGroups: [],
    targets: [],
    searchTerms: [],
    ppcRules: [],
    proposals: [],
    executions: [],
    approvals: [],
  };
}
