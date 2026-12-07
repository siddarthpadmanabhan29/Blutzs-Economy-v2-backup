import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateInsuranceSectionTotals,
  calculateInsurancePremium,
  DEFAULT_INSURANCE_PRICING,
  INSURANCE_POLICIES
} from "../finance/insurancePricing.js";

test("recalculates section totals from current individual policy prices", () => {
  const pricing = {
    policyPrices: { ...DEFAULT_INSURANCE_PRICING.policyPrices, blutzs_a: 42000, crossgo_c: 5000 }
  };

  assert.deepEqual(calculateInsuranceSectionTotals(pricing), {
    blutzs: 112000,
    darkblue: 105000,
    crossgo: 75000
  });
});

test("sums individual policy prices for partial and complete sections", () => {
  assert.equal(calculateInsurancePremium(["blutzs_a", "blutzs_b"]), 70000);
  assert.equal(calculateInsurancePremium(["blutzs_a", "blutzs_b", "blutzs_c"]), 105000);
});

test("applies configured policy prices before the full-selection discount", () => {
  const pricing = {
    ...DEFAULT_INSURANCE_PRICING,
    policyPrices: { ...DEFAULT_INSURANCE_PRICING.policyPrices, blutzs_a: 42000 }
  };

  assert.equal(calculateInsurancePremium(["blutzs_a"], pricing), 42000);
  assert.equal(calculateInsurancePremium(["blutzs_a", "blutzs_b", "blutzs_c"], pricing), 112000);
  assert.equal(calculateInsurancePremium(INSURANCE_POLICIES.map(({ key }) => key), pricing), 305900);
});

test("prices the stored database key used for Blutzs Guard C", () => {
  assert.equal(calculateInsurancePremium(["contract_guard"]), 35000);
});

test("applies a 5% discount to all policies and never to an incomplete selection", () => {
  const pricing = {
    ...DEFAULT_INSURANCE_PRICING,
    policyPrices: { ...DEFAULT_INSURANCE_PRICING.policyPrices, crossgo_c: 5000 }
  };
  const allPolicyKeys = INSURANCE_POLICIES.map(({ key }) => key);

  assert.equal(calculateInsurancePremium(allPolicyKeys, pricing), 270750);
  assert.equal(calculateInsurancePremium(allPolicyKeys.slice(0, -1), pricing), 280000);
});

test("falls back to default prices for invalid stored values", () => {
  const pricing = {
    policyPrices: { blutzs_a: -1 },
    sectionPrices: { blutzs: "invalid" },
    allInPrice: null
  };

  assert.equal(calculateInsurancePremium(["blutzs_a"], pricing), 35000);
  assert.equal(calculateInsurancePremium(["blutzs_a", "blutzs_b", "blutzs_c"], pricing), 105000);
  assert.equal(calculateInsurancePremium(INSURANCE_POLICIES.map(({ key }) => key), pricing), 299250);
});
