export const INSURANCE_POLICIES = [
  { key: "blutzs_a", label: "Blutzs Financial - Layer A", section: "blutzs" },
  { key: "blutzs_b", label: "Blutzs Financial - Shield B", section: "blutzs" },
  { key: "blutzs_c", label: "Blutzs Financial - Guard C", section: "blutzs" },
  { key: "darkblue_a", label: "Dark Blue - Lock A", section: "darkblue" },
  { key: "darkblue_b", label: "Dark Blue - Tax B", section: "darkblue" },
  { key: "darkblue_c", label: "Dark Blue - Weekly C", section: "darkblue" },
  { key: "crossgo_a", label: "Cross Go - Yield A", section: "crossgo" },
  { key: "crossgo_b", label: "Cross Go - Theft B", section: "crossgo" },
  { key: "crossgo_c", label: "Cross Go - Coupon C", section: "crossgo" }
];

export const DEFAULT_INSURANCE_PRICING = {
  policyPrices: Object.fromEntries(INSURANCE_POLICIES.map(({ key }) => [key, 35000]))
};

export const ALL_POLICIES_DISCOUNT = 0.05;

const INSURANCE_POLICY_ALIASES = {
  contract_guard: "blutzs_c"
};

function getConfiguredPrice(value, fallback) {
  if (value === null || value === undefined || value === "") return fallback;
  const price = Number(value);
  return Number.isFinite(price) && price >= 0 ? Math.round(price) : fallback;
}

export function normalizeInsurancePricing(config = {}) {
  return {
    policyPrices: Object.fromEntries(INSURANCE_POLICIES.map(({ key }) => [
      key,
      getConfiguredPrice(config.policyPrices?.[key], DEFAULT_INSURANCE_PRICING.policyPrices[key])
    ]))
  };
}

export function calculateInsuranceSectionTotals(config = DEFAULT_INSURANCE_PRICING) {
  const { policyPrices } = normalizeInsurancePricing(config);
  const sectionKeys = [...new Set(INSURANCE_POLICIES.map(({ section }) => section))];

  return Object.fromEntries(sectionKeys.map((section) => [
    section,
    INSURANCE_POLICIES
      .filter((policy) => policy.section === section)
      .reduce((total, policy) => total + policyPrices[policy.key], 0)
  ]));
}

export function calculateInsurancePremium(policyKeys, config = DEFAULT_INSURANCE_PRICING) {
  const pricing = normalizeInsurancePricing(config);
  const selected = new Set(policyKeys.map((key) => INSURANCE_POLICY_ALIASES[key] || key));
  const individualTotal = INSURANCE_POLICIES.reduce((total, { key }) => (
    total + (selected.has(key) ? pricing.policyPrices[key] : 0)
  ), 0);
  const hasAllPolicies = INSURANCE_POLICIES.every(({ key }) => selected.has(key));

  return hasAllPolicies
    ? Math.round(individualTotal * (1 - ALL_POLICIES_DISCOUNT))
    : individualTotal;
}
