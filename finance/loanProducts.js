export const DEFAULT_LOAN_PRODUCTS = [
  { id: "loan_50000", name: "$50,000", amount: 50000, dailyInterestPercent: 5, enabled: true },
  { id: "loan_100000", name: "$100,000", amount: 100000, dailyInterestPercent: 5, enabled: true },
  { id: "loan_250000", name: "$250,000", amount: 250000, dailyInterestPercent: 5, enabled: true },
  { id: "loan_500000", name: "$500,000", amount: 500000, dailyInterestPercent: 5, enabled: true },
  { id: "loan_750000", name: "$750,000", amount: 750000, dailyInterestPercent: 2, enabled: true },
  { id: "loan_1000000", name: "$1,000,000", amount: 1000000, dailyInterestPercent: 2, enabled: true }
];

export function normalizeLoanProducts(products) {
  if (!Array.isArray(products)) return DEFAULT_LOAN_PRODUCTS.map((product) => ({ ...product }));

  return products
    .filter((product) => product && typeof product.id === "string" && product.id.length > 0)
    .map((product) => ({
      id: product.id,
      name: typeof product.name === "string" && product.name.trim() ? product.name.trim() : `$${Number(product.amount || 0).toLocaleString()}`,
      amount: Number(product.amount),
      dailyInterestPercent: Number(product.dailyInterestPercent),
      enabled: product.enabled === true
    }))
    .filter((product) => Number.isSafeInteger(product.amount) && product.amount > 0 &&
      Number.isFinite(product.dailyInterestPercent) && product.dailyInterestPercent >= 0 &&
      product.dailyInterestPercent <= 100);
}

export function getLoanProduct(products, productId, originalAmount) {
  const catalog = normalizeLoanProducts(products);
  return catalog.find((product) => product.id === productId) ||
    catalog.find((product) => product.amount === Number(originalAmount)) ||
    DEFAULT_LOAN_PRODUCTS.find((product) => product.amount === Number(originalAmount)) ||
    null;
}

export function getEligibleLoanProducts(products, maximumAmount) {
  return normalizeLoanProducts(products).filter((product) => product.enabled && product.amount <= maximumAmount);
}

export function getLoanTierLabel(amount) {
  if (amount <= 50000) return "Fair+";
  if (amount <= 250000) return "Good+";
  return "Elite+";
}
