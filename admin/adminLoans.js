import { db } from "../firebaseConfig.js";
import { doc, onSnapshot, setDoc } from "https://www.gstatic.com/firebasejs/9.23.0/firebase-firestore.js";
import { DEFAULT_LOAN_PRODUCTS, normalizeLoanProducts } from "../finance/loanProducts.js";

const loanConfigRef = doc(db, "settings", "loanConfig");

export function initAdminLoansUI() {
  const list = document.getElementById("admin-loan-products");
  const nameInput = document.getElementById("admin-loan-name");
  const amountInput = document.getElementById("admin-loan-amount");
  const interestInput = document.getElementById("admin-loan-interest");
  const addButton = document.getElementById("admin-add-loan");
  const status = document.getElementById("admin-loan-status");
  if (!list || !nameInput || !amountInput || !interestInput || !addButton || !status) return;

  let products = DEFAULT_LOAN_PRODUCTS.map((product) => ({ ...product }));
  onSnapshot(loanConfigRef, (snapshot) => {
    products = normalizeLoanProducts(snapshot.exists() ? snapshot.data().products : undefined);
    renderLoanProducts(list, products, status);
  }, (error) => {
    console.error("Loan settings listener error:", error);
    status.textContent = "Unable to load loan settings.";
  });

  addButton.addEventListener("click", async () => {
    const name = nameInput.value.trim();
    const amount = Number(amountInput.value);
    const dailyInterestPercent = Number(interestInput.value);
    if (!name || name.length > 50 || !Number.isSafeInteger(amount) || amount <= 0 || amount > 1000000 ||
        interestInput.value.trim() === "" ||
        !Number.isFinite(dailyInterestPercent) || dailyInterestPercent < 0 || dailyInterestPercent > 100) {
      alert("Enter a name (up to 50 characters), an amount from $1 to $1,000,000, and a daily interest rate from 0% to 100%.");
      return;
    }

    const product = {
      id: `loan_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      name,
      amount,
      dailyInterestPercent,
      enabled: true
    };
    addButton.disabled = true;
    try {
      await saveProducts([...products, product]);
      nameInput.value = "";
      amountInput.value = "";
      interestInput.value = "";
      status.textContent = "Loan option created and available to eligible users.";
    } catch (error) {
      console.error("Loan option create error:", error);
      status.textContent = "Unable to create loan option.";
      alert("Unable to create the loan option.");
    } finally {
      addButton.disabled = false;
    }
  });
}

function renderLoanProducts(container, products, status) {
  container.replaceChildren();
  if (!products.length) {
    const empty = document.createElement("p");
    empty.textContent = "No loan options configured.";
    container.appendChild(empty);
    return;
  }

  for (const product of products) {
    const row = document.createElement("div");
    row.style.cssText = "display:grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap:10px; align-items:end; padding:12px; border:1px solid var(--border-glass); border-radius:var(--radius-sm);";

    const name = createInput("Name", product.name, "text");
    const amount = createInput("Amount ($)", product.amount, "number");
    amount.input.min = "1";
    amount.input.max = "1000000";
    amount.input.step = "1";
    const interest = createInput("Daily interest (%)", product.dailyInterestPercent, "number");
    interest.input.min = "0";
    interest.input.max = "100";
    interest.input.step = "0.01";

    const saveButton = document.createElement("button");
    saveButton.type = "button";
    saveButton.className = "btn-primary";
    saveButton.textContent = "Save";
    saveButton.addEventListener("click", async () => {
      const nextName = name.input.value.trim();
      const nextAmount = Number(amount.input.value);
      const nextRate = Number(interest.input.value);
      if (!nextName || nextName.length > 50 || !Number.isSafeInteger(nextAmount) ||
          nextAmount <= 0 || nextAmount > 1000000 ||
          interest.input.value.trim() === "" ||
          !Number.isFinite(nextRate) || nextRate < 0 || nextRate > 100) {
        alert("Enter a name (up to 50 characters), an amount from $1 to $1,000,000, and a daily interest rate from 0% to 100%.");
        return;
      }

      saveButton.disabled = true;
      try {
        const updated = products.map((item) => item.id === product.id
          ? { ...item, name: nextName, amount: nextAmount, dailyInterestPercent: nextRate }
          : item);
        await saveProducts(updated);
        status.textContent = "Loan option saved. The new rate applies to outstanding loans on their next interest accrual.";
      } catch (error) {
        console.error("Loan option update error:", error);
        status.textContent = "Unable to save loan option.";
        alert("Unable to save the loan option.");
      } finally {
        saveButton.disabled = false;
      }
    });

    const toggleButton = document.createElement("button");
    toggleButton.type = "button";
    toggleButton.className = product.enabled ? "btn-danger" : "btn-secondary";
    toggleButton.textContent = product.enabled ? "Disable" : "Enable";
    toggleButton.addEventListener("click", async () => {
      toggleButton.disabled = true;
      try {
        const updated = products.map((item) => item.id === product.id
          ? { ...item, enabled: !item.enabled }
          : item);
        await saveProducts(updated);
        status.textContent = product.enabled
          ? "Loan option disabled for new borrowing. Existing loans remain active."
          : "Loan option enabled for eligible users.";
      } catch (error) {
        console.error("Loan option status update error:", error);
        status.textContent = "Unable to change loan option status.";
        alert("Unable to change the loan option status.");
      } finally {
        toggleButton.disabled = false;
      }
    });

    const state = document.createElement("span");
    state.textContent = product.enabled ? "Enabled" : "Disabled";
    state.style.color = product.enabled ? "#10b981" : "#f43f5e";
    row.append(name.wrapper, amount.wrapper, interest.wrapper, state, saveButton, toggleButton);
    container.appendChild(row);
  }
}

function createInput(labelText, value, type) {
  const wrapper = document.createElement("label");
  wrapper.className = "stat-label";
  wrapper.textContent = labelText;
  const input = document.createElement("input");
  input.type = type;
  input.value = String(value);
  input.style.cssText = "display:block; width:100%; margin-top:6px;";
  wrapper.appendChild(input);
  return { wrapper, input };
}

async function saveProducts(products) {
  await setDoc(loanConfigRef, {
    products: normalizeLoanProducts(products),
    updatedAt: new Date().toISOString()
  });
}
