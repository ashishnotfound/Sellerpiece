/** Finance retains its established provider name for reconciliation. Versioned
 * provenance also identifies finance-only R4 imports when other scopes fail. */
export function isAmazonReadImport(
  provider: string,
  data: { importVersion?: string },
) {
  return provider.startsWith("r40-") || data.importVersion === "r40a";
}
