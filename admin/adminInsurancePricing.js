import { db } from "../firebaseConfig.js";
import { doc, getDoc, onSnapshot, setDoc } from "https://www.gstatic.com/firebasejs/9.23.0/firebase-firestore.js";
import {
  DEFAULT_INSURANCE_PRICING,
  INSURANCE_POLICIES
} from "../finance/insurancePricing.js";

const insurancePricingRef = doc(db, "settings", "insurancePricing");

export function initInsurancePricingUI() {
  const container = document.getElementById("admin-insurance-pricing-controls");
  const status = document.getElementById("admin-insurance-pricing-status");
  const saveButton = document.getElementById("admin-save-insurance-pricing");
  if (!container || !status || !saveButton) return;

  container.replaceChildren();
  const appendPriceInput = (label, key, value, group) => {
    const wrapper = document.createElement("label");
    wrapper.className = "stat-label";
    wrapper.textContent = label;

    const input = document.createElement("input");
    input.type = "number";
    input.min = "0";
    input.step = "1";
    input.value = String(value);
    input.dataset.insurancePrice = key;
    input.dataset.priceGroup = group;
    input.style.cssText = "display: block; width: 100%; margin-top: 6px;";
    wrapper.appendChild(input);
    container.appendChild(wrapper);
  };

  INSURANCE_POLICIES.forEach(({ key, label }) => {
    appendPriceInput(label, key, DEFAULT_INSURANCE_PRICING.policyPrices[key], "policyPrices");
  });

  const refreshInputs = (config = {}) => {
    INSURANCE_POLICIES.forEach(({ key }) => {
      const input = container.querySelector(`[data-price-group="policyPrices"][data-insurance-price="${key}"]`);
      if (input && document.activeElement !== input) {
        input.value = String(config.policyPrices?.[key] ?? DEFAULT_INSURANCE_PRICING.policyPrices[key]);
      }
    });
  };

  onSnapshot(insurancePricingRef, (snapshot) => {
    const config = snapshot.exists() ? snapshot.data() : DEFAULT_INSURANCE_PRICING;
    refreshInputs(config);
    status.textContent = "Current insurance prices are live. Saved changes affect new purchases and the next renewal.";
  }, (error) => {
    console.error("Insurance pricing listener error:", error);
    status.textContent = "Unable to load insurance pricing settings.";
  });

  saveButton.addEventListener("click", async () => {
    const nextPricing = { policyPrices: {} };
    const inputs = container.querySelectorAll("[data-insurance-price]");
    for (const input of inputs) {
      const price = Number(input.value);
      if (!Number.isSafeInteger(price) || price < 0) {
        alert("Enter a whole-number price of 0 or more for every insurance policy.");
        input.focus();
        return;
      }
      nextPricing[input.dataset.priceGroup][input.dataset.insurancePrice] = price;
    }

    saveButton.disabled = true;
    try {
      const snapshot = await getDoc(insurancePricingRef);
      const latest = snapshot.exists() ? snapshot.data() : {};
      const updated = {
        ...latest,
        ...nextPricing,
        updatedAt: new Date().toISOString()
      };
      delete updated.sectionPrices;
      delete updated.allInPrice;
      await setDoc(insurancePricingRef, updated);
      window.dispatchEvent(new CustomEvent("insurance-pricing-updated", { detail: updated }));
      status.textContent = "Insurance prices saved. New purchases use them immediately; active policies use them at their next renewal.";
      alert("Insurance pricing updated.");
    } catch (error) {
      console.error("Insurance pricing update error:", error);
      status.textContent = "Unable to save insurance pricing settings.";
      alert("Unable to update insurance prices.");
    } finally {
      saveButton.disabled = false;
    }
  });
}
