import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_LOAN_PRODUCTS,
  getEligibleLoanProducts,
  getLoanProduct,
  getLoanTierLabel,
  normalizeLoanProducts
} from "../finance/loanProducts.js";

test("uses the established loan options and daily rates when no catalog exists", () => {
  const products = normalizeLoanProducts(undefined);

  assert.equal(products.length, 6);
  assert.equal(getLoanProduct(products, "loan_750000", 750000).dailyInterestPercent, 2);
  assert.equal(getLoanProduct(products, "loan_50000", 50000).dailyInterestPercent, 5);
});

test("keeps configured products and resolves active loans by product id", () => {
  const products = normalizeLoanProducts([
    { id: "loan_custom", name: "Custom", amount: 125000, dailyInterestPercent: 3.25, enabled: true },
    { id: "invalid", name: "Bad rate", amount: 1000, dailyInterestPercent: 101, enabled: true }
  ]);

  assert.equal(products.length, 1);
  assert.equal(getLoanProduct(products, "loan_custom", 125000).dailyInterestPercent, 3.25);
  assert.equal(getLoanProduct(products, "missing", 750000).id, "loan_750000");
});

test("uses amount-based tier labels for configured loan sizes", () => {
  assert.equal(getLoanTierLabel(50000), "Fair+");
  assert.equal(getLoanTierLabel(250000), "Good+");
  assert.equal(getLoanTierLabel(500000), "Elite+");
  assert.equal(DEFAULT_LOAN_PRODUCTS[0].enabled, true);
});

test("only offers enabled loans within the borrower's credit limit", () => {
  const products = [
    { id: "small", name: "Small", amount: 50000, dailyInterestPercent: 4, enabled: true },
    { id: "large", name: "Large", amount: 250000, dailyInterestPercent: 4, enabled: true },
    { id: "paused", name: "Paused", amount: 25000, dailyInterestPercent: 4, enabled: false }
  ];

  assert.deepEqual(getEligibleLoanProducts(products, 100000).map(({ id }) => id), ["small"]);
});
