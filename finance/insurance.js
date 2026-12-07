// ---------- insurance.js (ULTRA-MODERN REDESIGN + SLACK RESTORED) ----------
import { db, auth } from "../firebaseConfig.js";
import { 
    doc, updateDoc, increment, runTransaction, onSnapshot
} from "https://www.gstatic.com/firebasejs/9.23.0/firebase-firestore.js";
import { logHistory } from "../historyManager.js";
import { sendSlackMessage } from "../slackNotifier.js";
import { buildBpsBalanceUpdate } from "../expirationUtils.js";
import {
    ALL_POLICIES_DISCOUNT,
    calculateInsurancePremium,
    calculateInsuranceSectionTotals,
    DEFAULT_INSURANCE_PRICING,
    INSURANCE_POLICIES,
    normalizeInsurancePricing
} from "./insurancePricing.js";

const insurancePricingRef = doc(db, "settings", "insurancePricing");
let currentInsurancePricing = DEFAULT_INSURANCE_PRICING;

const POLICY_MAP = {
    "blutzs_c": "contract_guard", 
    "darkblue_c": "darkblue_c", 
    "crossgo_b": "crossgo_b"
};

// FIX: Pre-built inverse map so toRawKey is O(1) and immune to duplicate-value
// ambiguity that the previous Object.entries().find() approach could silently mishandle.
const POLICY_MAP_INVERSE = Object.fromEntries(
    Object.entries(POLICY_MAP).map(([raw, mapped]) => [mapped, raw])
);

// ─── Helpers ────────────────────────────────────────────────────────────────

/** Convert a raw btn.dataset.pkg key → the mapped DB key */
const toMappedKey = (rawKey) => POLICY_MAP[rawKey] || rawKey;

/** Convert a mapped DB key back → raw btn.dataset.pkg key */
const toRawKey = (mappedKey) => POLICY_MAP_INVERSE[mappedKey] || mappedKey;

const toSortedMappedJSON = (rawKeyIterable) =>
    JSON.stringify([...rawKeyIterable].map(toMappedKey).sort());

const isPendingCancellation = (pendingPkgs) =>
    Array.isArray(pendingPkgs) && pendingPkgs.length === 0;

// ─── Main export ─────────────────────────────────────────────────────────────

export function initInsurance(userData) {
    const pkgButtons   = document.querySelectorAll(".package-option");
    const updateBtn    = document.getElementById("update-insurance-btn");
    const confirmBtn   = document.getElementById("confirm-insurance-payment-btn");
    const cancelBtn    = document.getElementById("cancel-insurance-btn");
    const totalDisplay = document.getElementById("insurance-total-cost");
    const billingStatus= document.getElementById("insurance-billing-status");

    if (!updateBtn) return;

    const activePkgs   = new Set(userData.insurance?.activePackages || []);
    const pendingPkgs  = userData.insurance?.pendingPackages;
    const hasPendingInDB = pendingPkgs !== null && pendingPkgs !== undefined;

    const initialList = hasPendingInDB
        ? pendingPkgs.map(toRawKey)
        : Array.from(activePkgs).map(toRawKey);

    let stagingPackages = new Set(initialList);

    const calculateTotal = () =>
        calculateInsurancePremium(Array.from(stagingPackages), currentInsurancePricing);

    const refreshPriceLabels = () => {
        INSURANCE_POLICIES.forEach(({ key }) => {
            const button = document.querySelector(`.package-option[data-pkg="${key}"]`);
            const packageInfo = button?.querySelector(".package-info");
            if (!packageInfo) return;

            let priceLabel = packageInfo.querySelector(".insurance-policy-price");
            if (!priceLabel) {
                priceLabel = document.createElement("span");
                priceLabel.className = "insurance-policy-price";
                priceLabel.style.cssText = "display: block; margin-top: 5px; color: #f59e0b; font-size: 0.72rem; font-weight: 800;";
                packageInfo.appendChild(priceLabel);
            }
            priceLabel.textContent = `$${currentInsurancePricing.policyPrices[key].toLocaleString()} / month`;
        });

        const sectionTotals = calculateInsuranceSectionTotals(currentInsurancePricing);
        document.querySelectorAll("[data-insurance-section-price]").forEach((label) => {
            const sectionTotal = sectionTotals[label.dataset.insuranceSectionPrice];
            label.textContent = `Section total: $${sectionTotal.toLocaleString()} / month`;
        });
        const allInLabel = document.getElementById("insurance-all-in-price");
        if (allInLabel) {
            const allPolicyPrice = calculateInsurancePremium(
                INSURANCE_POLICIES.map(({ key }) => key),
                currentInsurancePricing
            );
            allInLabel.textContent = `${ALL_POLICIES_DISCOUNT * 100}% MASTER DEAL: Select all 9 modules for $${allPolicyPrice.toLocaleString()} / month.`;
        }
    };

    // ─── UI Refresh ──────────────────────────────────────────────────────────

    const refreshUI = () => {
        let activeCount       = 0;
        let pendingAddCount   = 0;
        let pendingRemoveCount= 0;

        pkgButtons.forEach(btn => {
            const pkg       = btn.dataset.pkg;
            const mappedPkg = toMappedKey(pkg);

            const isActiveInDB  = activePkgs.has(mappedPkg);
            const isStagedInUI  = stagingPackages.has(pkg);

            btn.classList.remove("selected", "active-policy", "pending-add", "pending-remove");

            if (isActiveInDB && isStagedInUI) {
                activeCount++;
                btn.style.cssText = `
                    border: 2px solid #3498db;
                    background: var(--input-bg);
                    box-shadow: 0 0 12px rgba(52, 152, 219, 0.2);
                    opacity: 1; filter: none; text-decoration: none;
                `;
                btn.classList.add("active-policy", "selected");

            } else if (isActiveInDB && !isStagedInUI) {
                pendingRemoveCount++;
                btn.style.cssText = `
                    border: 2px dashed #e74c3c;
                    background: var(--input-bg);
                    opacity: 0.5; filter: grayscale(1);
                    text-decoration: line-through; color: #e74c3c;
                `;
                btn.classList.add("active-policy", "pending-remove");

            } else if (!isActiveInDB && isStagedInUI) {
                pendingAddCount++;
                btn.style.cssText = `
                    border: 2px solid #2ecc71;
                    background: var(--input-bg);
                    box-shadow: 0 0 15px rgba(46, 204, 113, 0.25);
                    opacity: 1; filter: none; text-decoration: none;
                `;
                btn.classList.add("selected", "pending-add");

            } else {
                btn.style.cssText = `
                    border: 1px solid var(--border-color);
                    background: var(--input-bg);
                    opacity: 0.7; filter: none; text-decoration: none; color: inherit;
                `;
            }
        });

        const total = calculateTotal();
        if (totalDisplay) {
            totalDisplay.textContent = `$${total.toLocaleString()}`;
            totalDisplay.style.color = stagingPackages.size > 0 ? "var(--text-main)" : "var(--text-muted)";
        }

        const badgesHTML = `
            <div class="insurance-status-badges" style="display:flex;gap:6px;justify-content:flex-end;margin-bottom:12px;
                        font-weight:900;font-family:sans-serif;font-size:0.6rem;letter-spacing:1px;">
                <span style="background:#3498db;color:#fff;padding:3px 10px;border-radius:4px;
                             box-shadow:0 2px 8px rgba(52,152,219,0.3);">ACTIVE [${activeCount}]</span>
                ${pendingAddCount > 0
                    ? `<span style="background:#2ecc71;color:#fff;padding:3px 10px;border-radius:4px;
                                   box-shadow:0 2px 8px rgba(46,204,113,0.3);">+${pendingAddCount} NEW</span>`
                    : ''}
                ${pendingRemoveCount > 0
                    ? `<span style="background:#e74c3c;color:#fff;padding:3px 10px;border-radius:4px;
                                   box-shadow:0 2px 8px rgba(231,76,60,0.3);">-${pendingRemoveCount} DROP</span>`
                    : ''}
            </div>`;

        const hasActiveCoverage = activePkgs.size > 0;
        const hasNextBillDate   = !!userData.insurance?.nextBillingDate;
        const isCancelling      = hasPendingInDB && isPendingCancellation(pendingPkgs);

        confirmBtn?.classList.add("hidden");
        updateBtn?.classList.add("hidden");
        cancelBtn?.classList.add("hidden");

        const statusStyle = "padding:12px 15px;border-radius:10px;font-size:0.75rem;line-height:1.4;";

        if (!hasActiveCoverage && !hasNextBillDate) {
            confirmBtn?.classList.remove("hidden");
            billingStatus.innerHTML = `${badgesHTML}
                <div style="${statusStyle} background:rgba(255,255,255,0.03);
                     border:1px solid rgba(255,255,255,0.1);color:#888;">
                    <strong>NO COVERAGE</strong><br>Establish a policy to secure your assets.
                </div>`;

        } else if (isCancelling) {
            confirmBtn?.classList.remove("hidden");
            const date = new Date(userData.insurance.nextBillingDate).toLocaleDateString();
            billingStatus.innerHTML = `${badgesHTML}
                <div style="${statusStyle} background:rgba(231,76,60,0.1);
                     border:1px solid #e74c3c;color:#e74c3c;">
                    <strong>TERMINATION SCHEDULED</strong><br>Coverage ends: ${date}
                </div>`;

        } else if (hasPendingInDB) {
            updateBtn?.classList.remove("hidden");
            cancelBtn?.classList.remove("hidden");
            const date = new Date(userData.insurance.nextBillingDate).toLocaleDateString();
            billingStatus.innerHTML = `${badgesHTML}
                <div style="${statusStyle} background:rgba(241,196,15,0.1);
                     border:1px solid #f1c40f;color:#f1c40f;">
                    <strong>AMENDMENT QUEUED</strong><br>Applies on: ${date}
                </div>`;

        } else {
            updateBtn?.classList.remove("hidden");
            cancelBtn?.classList.remove("hidden");
            const date = new Date(userData.insurance.nextBillingDate).toLocaleDateString();
            billingStatus.innerHTML = `${badgesHTML}
                <div style="${statusStyle} background:rgba(52,152,219,0.1);
                     border:1px solid #3498db;color:#3498db;">
                    <strong>PROTECTION ACTIVE</strong><br>Billing Date: ${date}
                </div>`;
        }

        if (updateBtn) {
            updateBtn.disabled =
                toSortedMappedJSON(initialList) === toSortedMappedJSON(stagingPackages);
        }

        if (confirmBtn) {
            confirmBtn.onclick = isCancelling
                ? handleConfirmCancellation
                : handleInitialActivation;
        }
    };

    // ─── Package toggle ───────────────────────────────────────────────────────

    pkgButtons.forEach(btn => {
        btn.onclick = () => {
            const pkg = btn.dataset.pkg;
            stagingPackages.has(pkg) ? stagingPackages.delete(pkg) : stagingPackages.add(pkg);
            refreshUI();
        };
    });

    // ─── Action handlers ──────────────────────────────────────────────────────

    const handleInitialActivation = async () => {
        const total = calculateTotal();
        if (stagingPackages.size === 0) return alert("Select at least one policy.");
        if (!confirm(`Confirm activation for $${total.toLocaleString()}?`)) return;

        const userRef = doc(db, "users", auth.currentUser.uid);
        try {
            const chargedTotal = await runTransaction(db, async (transaction) => {
                const userSnap = await transaction.get(userRef);
                const pricingSnap = await transaction.get(insurancePricingRef);
                const latestPricing = normalizeInsurancePricing(pricingSnap.exists() ? pricingSnap.data() : {});
                const currentTotal = calculateInsurancePremium(Array.from(stagingPackages), latestPricing);
                if (currentTotal !== total) {
                    throw new Error("Insurance prices changed. Review the updated total and confirm again.");
                }
                const balance = userSnap.data().balance || 0;
                if (balance < currentTotal) throw new Error("Insufficient balance.");

                const nextBill = new Date();
                nextBill.setMonth(nextBill.getMonth() + 1);

                const finalPackages = Array.from(stagingPackages).map(toMappedKey);

                transaction.update(userRef, {
                    balance: increment(-currentTotal),
                    "insurance.activePackages": finalPackages,
                    "insurance.monthlyPremium": currentTotal,
                    "insurance.nextBillingDate": nextBill.toISOString(),
                    "insurance.pendingPackages": null,
                    "insurance.pendingPremium": null,
                    "activePolicies": finalPackages
                });
                return currentTotal;
            });

            sendSlackMessage(`🛡️ *New Insurance Policy:* ${userData.username} activated ${stagingPackages.size} modules for $${chargedTotal.toLocaleString()}.`);
            await logHistory(auth.currentUser.uid, `Insurance Activated: -$${chargedTotal.toLocaleString()}`, "membership");
            location.reload();
        } catch (e) { alert(e); }
    };

    const handleScheduleUpdate = async () => {
        const total = calculateTotal();
        if (stagingPackages.size === 0) return alert("Use Cancel button.");
        if (!confirm(`Schedule this plan for next month?`)) return;

        try {
            const finalPackages = Array.from(stagingPackages).map(toMappedKey);
            await updateDoc(doc(db, "users", auth.currentUser.uid), {
                "insurance.pendingPackages": finalPackages,
                "insurance.pendingPremium": total
            });
            sendSlackMessage(`⚙️ *Insurance Update Scheduled:* ${userData.username} modified their plan for next cycle (Projected Premium: $${total.toLocaleString()}).`);
            alert("Plan successfully scheduled!");
            location.reload();
        } catch (e) { alert(e.message); }
    };

    const handleConfirmCancellation = async () => {
        if (!confirm("Revert the scheduled cancellation and keep your current coverage?")) return;
        try {
            await updateDoc(doc(db, "users", auth.currentUser.uid), {
                "insurance.pendingPackages": null,
                "insurance.pendingPremium": null
            });
            sendSlackMessage(`↩️ *Insurance Cancellation Reversed:* ${userData.username} reverted their scheduled termination.`);
            location.reload();
        } catch (e) { alert(e.message); }
    };

    if (updateBtn) updateBtn.onclick = handleScheduleUpdate;

    if (cancelBtn) {
        cancelBtn.onclick = async () => {
            if (!confirm("Stop all coverage at the end of the current cycle?")) return;
            try {
                await updateDoc(doc(db, "users", auth.currentUser.uid), {
                    "insurance.pendingPackages": [],
                    "insurance.pendingPremium": 0
                });
                sendSlackMessage(`🚫 *Insurance Cancellation:* ${userData.username} has scheduled all coverage to terminate at the end of the current cycle.`);
                location.reload();
            } catch (e) { console.error(e); }
        };
    }

    onSnapshot(insurancePricingRef, (snapshot) => {
        currentInsurancePricing = normalizeInsurancePricing(snapshot.exists() ? snapshot.data() : {});
        refreshPriceLabels();
        refreshUI();
    }, (error) => {
        console.error("Insurance pricing listener error:", error);
        if (billingStatus) billingStatus.textContent = "Unable to load current insurance prices.";
        document.querySelectorAll("[data-insurance-section-price]").forEach((label) => {
            label.textContent = "Section total unavailable";
        });
    });

    window.addEventListener("insurance-pricing-updated", (event) => {
        currentInsurancePricing = normalizeInsurancePricing(event.detail || {});
        refreshPriceLabels();
        refreshUI();
    });

    refreshPriceLabels();
    refreshUI();
    processInsuranceCycle(auth.currentUser.uid, userData);
}

// ─── Billing cycle processor ──────────────────────────────────────────────────

/**
 * NOTE: This runs client-side on every page load. If two tabs or sessions load
 * simultaneously after the billing date, both could process the cycle. Migrating
 * this to a Firebase Cloud Function with a Firestore transaction is strongly
 * recommended to prevent double-charges in production.
 */
async function processInsuranceCycle(uid, userData) {
    if (!userData.insurance?.nextBillingDate) return;
    const now         = new Date();
    const billingDate = new Date(userData.insurance.nextBillingDate);

    if (now >= billingDate) {
        try {
            const userRef = doc(db, "users", uid);

            let renewalResult = { didLapse: false, premium: 0 };

            await runTransaction(db, async (transaction) => {
                const userSnap = await transaction.get(userRef);
                const pricingSnap = await transaction.get(insurancePricingRef);
                const liveInsurance = userSnap.data()?.insurance || {};
                const liveBalance = userSnap.data().balance || 0;
                const nextPackages = liveInsurance.pendingPackages ?? liveInsurance.activePackages;
                const pricing = normalizeInsurancePricing(pricingSnap.exists() ? pricingSnap.data() : {});
                const premium = calculateInsurancePremium(nextPackages || [], pricing);
                const shouldLapse = !nextPackages || nextPackages.length === 0 || liveBalance < premium;

                renewalResult = { didLapse: shouldLapse, premium };

                if (shouldLapse) {
                    transaction.update(userRef, {
                        "insurance.activePackages": [],
                        "activePolicies": [],
                        "insurance.pendingPackages": null,
                        "insurance.pendingPremium": null,
                        "insurance.monthlyPremium": 0,
                        "insurance.nextBillingDate": null
                    });
                } else {
                    const nextCycle = new Date();
                    nextCycle.setMonth(nextCycle.getMonth() + 1);
                    transaction.update(userRef, {
                        balance: increment(-premium),
                        "insurance.activePackages": nextPackages,
                        "activePolicies": nextPackages,
                        "insurance.monthlyPremium": premium,
                        "insurance.pendingPackages": null,
                        "insurance.pendingPremium": null,
                        "insurance.nextBillingDate": nextCycle.toISOString()
                    });
                }
            });

            // Notify based on what the transaction actually committed.
            if (renewalResult.didLapse) {
                sendSlackMessage(`❌ *Insurance Lapsed:* ${userData.username}'s coverage has expired or was terminated due to insufficient funds.`);
            } else {
                sendSlackMessage(`♻️ *Insurance Renewed:* ${userData.username} paid $${renewalResult.premium.toLocaleString()} for the upcoming cycle.`);
                await logHistory(uid, `Insurance Renewed: -$${renewalResult.premium.toLocaleString()}`, "membership");
            }
        } catch (e) { console.error(e); }
    }
}

// ─── EST helpers (matches economyLogger / dashboard date logic) ───────────────

function getESTDateString(offsetDays = 0) {
    const now = new Date();
    const estDate = new Date(now.getTime() + (now.getTimezoneOffset() * 60000) - (5 * 3600000));
    estDate.setDate(estDate.getDate() + offsetDays);
    return estDate.toISOString().split("T")[0];
}

function isESTMonday() {
    const now = new Date();
    const estDate = new Date(now.getTime() + (now.getTimezoneOffset() * 60000) - (5 * 3600000));
    return estDate.getUTCDay() === 1;
}

// ─── Monday BPS allowance ─────────────────────────────────────────────────────

async function checkMondayAllowance(uid, userData) {
    if (!userData?.insurance?.activePackages?.includes("darkblue_c")) return;
    if (!isESTMonday()) return;

    const todayStr = getESTDateString();

    // FIX: Use a transaction to guard against two simultaneous page loads on
    // Monday both passing the stale lastBpsDate check and each awarding +5 BPS.
    // The transaction reads live Firestore state before writing, so only the
    // first caller actually increments; the second bails out cleanly.
    try {
        const userRef = doc(db, "users", uid);
        let awarded = false;

        await runTransaction(db, async (transaction) => {
            const userSnap = await transaction.get(userRef);
            const liveData = userSnap.data() || {};

            if (!liveData.insurance?.activePackages?.includes("darkblue_c")) return;
            if (liveData.insurance?.lastBpsDate === todayStr) return;

            awarded = true;
            transaction.update(userRef, {
                ...buildBpsBalanceUpdate(liveData, 5, new Date()),
                "insurance.lastBpsDate": todayStr
            });
        });

        if (awarded) {
            await logHistory(uid, "Dark Blue Weekly C: +5 BPS", "membership");
        }
    } catch (e) { console.error(e); }
}

export { processInsuranceCycle, checkMondayAllowance };