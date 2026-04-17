/**
 * widget.js — Zoho CRM Location & Vendor Widget
 * Used in Blueprint Phase on Lead records.
 *
 * Flow:
 *  1. PageLoad → read current lead data & prefill fields
 *  2. User fills City / State / Country / Pincode
 *  3. "Search" → query Vendors module filtered by Zip_Code
 *  4. User selects a vendor (optional)
 *  5. Submit → update Lead record with location + vendor
 */

console.log("[Widget] Initialising Location & Vendor Widget...");

/* ────────────────────────────────────────────────────────────
   State
──────────────────────────────────────────────────────────── */
const state = {
  entityId: null,
  entityModule: null,
  selectedVendor: null,
  vendors: [],
  lastSearchPin: null,
};

/* ────────────────────────────────────────────────────────────
   DOM Refs
──────────────────────────────────────────────────────────── */
const $ = (id) => document.getElementById(id);

const DOM = {
  pincode: $("pincode"),
  city: $("city"),
  state: $("state"),
  country: $("country"),

  btnSearch: $("btnSearchVendors"),
  btnSubmit: $("btnSubmit"),
  btnReset: $("btnReset"),

  vendorLoading: $("vendorLoading"),
  vendorEmpty: $("vendorEmpty"),
  vendorNoResults: $("vendorNoResults"),
  vendorList: $("vendorList"),
  vendorCount: $("vendorCount"),

  sectionVendors: $("sectionVendors"),
  sectionSummary: $("sectionSummary"),
  summaryGrid: $("summaryGrid"),

  statusBadge: $("statusBadge"),
  badgeDot: document.querySelector(".badge-dot"),
  badgeText: document.querySelector(".badge-text"),

  step1: $("step1"),
  step2: $("step2"),
  step3: $("step3"),

  toast: $("toast"),
  toastMsg: $("toastMsg"),
};

/* ────────────────────────────────────────────────────────────
   Utilities
──────────────────────────────────────────────────────────── */

// Show toast notification
let toastTimer;
function showToast(msg, type = "default", duration = 3000) {
  DOM.toastMsg.textContent = msg;
  DOM.toast.className = `toast visible ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(
    () => DOM.toast.classList.remove("visible"),
    duration,
  );
}

// Set header badge status
function setBadge(text, type = "") {
  DOM.badgeText.textContent = text;
  DOM.badgeDot.className = `badge-dot ${type}`;
}

// Mark progress step
function setStep(n) {
  [DOM.step1, DOM.step2, DOM.step3].forEach((el, i) => {
    el.classList.remove("active", "done");
    if (i + 1 < n) el.classList.add("done");
    if (i + 1 === n) el.classList.add("active");
  });
}

// Show / hide vendor sub-states
function setVendorState(stateKey) {
  DOM.vendorLoading.classList.remove("visible");
  DOM.vendorEmpty.classList.remove("visible");
  DOM.vendorNoResults.classList.remove("visible");
  DOM.vendorList.innerHTML = "";
  DOM.vendorCount.textContent = "";

  if (stateKey === "loading") DOM.vendorLoading.classList.add("visible");
  if (stateKey === "empty") DOM.vendorEmpty.classList.add("visible");
  if (stateKey === "none") DOM.vendorNoResults.classList.add("visible");
}

// Field validation helper
function validateField(input, errorId, msg) {
  const val = input.value.trim();
  const err = $(errorId);
  if (!val) {
    input.classList.add("has-error");
    input.classList.remove("has-success");
    err.textContent = msg;
    return false;
  }
  input.classList.remove("has-error");
  input.classList.add("has-success");
  err.textContent = "";
  return true;
}

function clearFieldState(input, errorId) {
  input.classList.remove("has-error", "has-success");
  $(errorId).textContent = "";
}

function validatePincode() {
  const pin = DOM.pincode.value.trim();
  const err = $("errorPincode");

  if (!/^\d{6}$/.test(pin)) {
    DOM.pincode.classList.add("has-error");
    DOM.pincode.classList.remove("has-success");
    err.textContent = "Pincode must be exactly 6 digits.";
    return false;
  }

  DOM.pincode.classList.remove("has-error");
  DOM.pincode.classList.add("has-success");
  err.textContent = "";
  return true;
}

/* ────────────────────────────────────────────────────────────
   Prefill from existing Lead record
──────────────────────────────────────────────────────────── */
function prefillFromRecord(record) {
  /* Map Zoho Lead fields → widget inputs.
     Adjust field API names to match your CRM layout if needed. */
  const map = {
    city: ["City", "Mailing_City", "Lead_City"],
    state: ["State", "Mailing_State", "Lead_State"],
    country: ["Country", "Mailing_Country", "Lead_Country"],
    pincode: ["Zip_Code", "Mailing_Zip", "Lead_Zip", "Pincode"],
  };

  for (const [field, keys] of Object.entries(map)) {
    for (const key of keys) {
      if (record[key]) {
        DOM[field].value = record[key];
        DOM[field].classList.add("has-success");
        break;
      }
    }
  }
}

/* ────────────────────────────────────────────────────────────
   Vendor Search (Zoho CRM Vendors module)
──────────────────────────────────────────────────────────── */
async function searchVendorsByPincode(pincode) {
  /**
   * Search in the "Vendors" module where Zip_Code equals the entered pincode.
   * ZOHO.CRM.API.searchRecord supports criteria-based search.
   *
   * NOTE: Adjust "Zip_Code" to your actual vendor zip/pincode API field name
   * if it differs in your CRM org.
   */
  try {
    const response = await ZOHO.CRM.API.searchRecord({
      Entity: "Vendors",
      Type: "criteria",
      Query: `(Zip_Code:equals:${pincode})`,
    });

    if (
      response &&
      response.data &&
      Array.isArray(response.data) &&
      response.data.length > 0
    ) {
      return response.data;
    }
    return [];
  } catch (err) {
    console.error("[Widget] Vendor search error:", err);
    return [];
  }
}

/* ────────────────────────────────────────────────────────────
   Render Vendor Cards
──────────────────────────────────────────────────────────── */
function renderVendors(vendors) {
  DOM.vendorList.innerHTML = "";

  vendors.forEach((v) => {
    const card = document.createElement("div");
    card.className = "vendor-card";
    card.dataset.id = v.id;

    // Safely pull fields with fallbacks
    const name = v.Vendor_Name || v.Name || "—";
    const city = v.City || v.Billing_City || "";
    const state = v.State || v.Billing_State || "";
    const zip = v.Zip_Code || v.Billing_Zip || "";
    const phone = v.Phone || v.Mobile || "";

    const metaParts = [
      city
        ? `<span class="vendor-meta-item">${city}${state ? ", " + state : ""}</span>`
        : "",
      phone ? `<span class="vendor-meta-item">📞 ${phone}</span>` : "",
      zip ? `<span class="vendor-pin-tag">${zip}</span>` : "",
    ]
      .filter(Boolean)
      .join("");

    card.innerHTML = `
      <div class="vendor-radio"></div>
      <div class="vendor-info">
        <div class="vendor-name">${name}</div>
        <div class="vendor-meta">${metaParts}</div>
      </div>
    `;

    card.addEventListener("click", () => selectVendor(v, card));
    DOM.vendorList.appendChild(card);
  });
}

/* ────────────────────────────────────────────────────────────
   Select Vendor
──────────────────────────────────────────────────────────── */
function selectVendor(vendor, cardEl) {
  document
    .querySelectorAll(".vendor-card")
    .forEach((c) => c.classList.remove("selected"));
  cardEl.classList.add("selected");
  state.selectedVendor = vendor;
  console.log(
    "[Widget] Vendor selected:",
    vendor.id,
    vendor.Vendor_Name || vendor.Name,
  );
  refreshSummary();
  setStep(3);
}

/* ────────────────────────────────────────────────────────────
   Handle Search Click
──────────────────────────────────────────────────────────── */
DOM.btnSearch.addEventListener("click", async () => {
  const pin = DOM.pincode.value.trim();

  if (!pin) {
    DOM.pincode.classList.add("has-error");
    $("errorPincode").textContent = "Please enter a pincode to search.";
    return;
  }

  // Clear previous error
  DOM.pincode.classList.remove("has-error");
  $("errorPincode").textContent = "";

  if (pin === state.lastSearchPin) {
    showToast("Already showing results for this pincode.", "default", 2000);
    return;
  }

  state.lastSearchPin = pin;
  state.selectedVendor = null;
  state.vendors = [];

  setBadge("Searching…", "loading");
  DOM.btnSearch.disabled = true;
  setVendorState("loading");
  setStep(2);

  const vendors = await searchVendorsByPincode(pin);
  state.vendors = vendors;

  DOM.btnSearch.disabled = false;

  if (vendors.length === 0) {
    setVendorState("none");
    DOM.vendorCount.textContent = "";
    setBadge("No vendors", "error");
    showToast("No vendors found for this pincode.", "error");
  } else {
    setVendorState("results");
    DOM.vendorCount.textContent = vendors.length;
    renderVendors(vendors);
    setBadge("Vendors found", "success");
    showToast(`${vendors.length} vendor(s) found for ${pin}.`, "success");
  }

  refreshSummary();
});

// // Also allow pressing Enter in pincode field to trigger search
// DOM.pincode.addEventListener("keydown", (e) => {
//   if (e.key === "Enter") DOM.btnSearch.click();
// });

DOM.pincode.addEventListener("input", (e) => {
  let value = e.target.value.replace(/\D/g, ""); // only digits

  if (value.length > 6) {
    value = value.slice(0, 6); // max 6 digits
  }

  e.target.value = value;
});

/* ────────────────────────────────────────────────────────────
   Refresh Summary Panel
──────────────────────────────────────────────────────────── */
function refreshSummary() {
  const city = DOM.city.value.trim();
  const st = DOM.state.value.trim();
  const country = DOM.country.value.trim();
  const pin = DOM.pincode.value.trim();

  if (!city && !st && !country && !pin) {
    DOM.sectionSummary.style.display = "none";
    return;
  }

  DOM.sectionSummary.style.display = "";

  const vendorName = state.selectedVendor
    ? state.selectedVendor.Vendor_Name || state.selectedVendor.Name || "—"
    : "<span style='color:var(--text-muted);font-style:italic;'>None selected</span>";

  DOM.summaryGrid.innerHTML = `
    <div class="summary-item">
      <div class="summary-key">City</div>
      <div class="summary-val">${city || "—"}</div>
    </div>
    <div class="summary-item">
      <div class="summary-key">State</div>
      <div class="summary-val">${st || "—"}</div>
    </div>
    <div class="summary-item">
      <div class="summary-key">Country</div>
      <div class="summary-val">${country || "—"}</div>
    </div>
    <div class="summary-item">
      <div class="summary-key">Pincode</div>
      <div class="summary-val mono">${pin || "—"}</div>
    </div>
    <div class="summary-item full-width">
      <div class="summary-key">Selected Vendor</div>
      <div class="summary-val">${vendorName}</div>
    </div>
  `;
}

// Live update summary on field input
[DOM.city, DOM.state, DOM.country, DOM.pincode].forEach((el) => {
  el.addEventListener("input", refreshSummary);
  el.addEventListener("blur", refreshSummary);
});

/* ────────────────────────────────────────────────────────────
   Validate All Fields
──────────────────────────────────────────────────────────── */
function validateAll() {
  // const v1 = validateField(DOM.pincode, "errorPincode", "Pincode is required.");
  const v1 = validatePincode();
  const v2 = validateField(DOM.city, "errorCity", "City is required.");
  const v3 = validateField(DOM.state, "errorState", "State is required.");
  const v4 = validateField(DOM.country, "errorCountry", "Country is required.");
  return v1 && v2 && v3 && v4;
}

/* ────────────────────────────────────────────────────────────
   Submit — Update Lead Record
──────────────────────────────────────────────────────────── */
DOM.btnSubmit.addEventListener("click", async () => {
  if (!validateAll()) {
    showToast("Please fill all required fields.", "error");
    return;
  }

  if (!state.entityId || !state.entityModule) {
    showToast("CRM context not loaded. Please reload.", "error");
    return;
  }

  DOM.btnSubmit.disabled = true;
  DOM.btnSubmit.textContent = "Updating…";
  setBadge("Saving…", "loading");

  /**
   * Build the update payload.
   *
   * IMPORTANT: Adjust these field API names to match your CRM Lead layout.
   * Common Zoho Lead address fields:
   *   City, State, Country, Zip_Code
   *   (or) Mailing_City, Mailing_State, Mailing_Country, Mailing_Zip
   *
   * Vendor lookup field — adjust "Vendor_Name" to your actual lookup API name.
   * If it's a lookup/relate field it typically needs `{ id, name }` format.
   */
  const payload = {
    id: state.entityId,
    City: DOM.city.value.trim(),
    State: DOM.state.value.trim(),
    Country: DOM.country.value.trim(),
    Zip_Code: DOM.pincode.value.trim(),
  };

  // If a vendor was selected, link it (adjust field name as needed)
  if (state.selectedVendor) {
    payload["Partner"] = {
      id: state.selectedVendor.id,
      //   name: state.selectedVendor.Vendor_Name || state.selectedVendor.Name,
    };
    // If your org uses a plain text vendor field instead of a lookup, use:
    // payload["Vendor_Name"] = state.selectedVendor.Vendor_Name || state.selectedVendor.Name;
  }

  console.log("[Widget] Updating record with payload:", payload);

  try {
    const updateResp = await ZOHO.CRM.API.updateRecord({
      Entity: state.entityModule,
      APIData: payload,
      Trigger: ["workflow"],
    });

    console.log("[Widget] Update response:", updateResp);

    const result = updateResp?.data?.[0];
    if (result?.code === "SUCCESS" || result?.status === "success") {
      setBadge("Saved!", "success");
      showToast("Lead record updated successfully! ✓", "success", 4000);
      setStep(3);

      // 🔹 Move to next Blueprint stage
      try {
        await ZOHO.CRM.BLUEPRINT.proceed();

        console.log("[Widget] Blueprint moved to next stage");
      } catch (bpError) {
        console.error("[Widget] Blueprint transition failed:", bpError);
      }

      // Optionally close the widget after success (Blueprint transition)
      setTimeout(() => {
        if (typeof ZOHO?.CRM?.UI?.Popup?.close === "function") {
          ZOHO.CRM.UI.Popup.close();
        }
      }, 2000);
    } else {
      throw new Error(result?.message || "Unknown error from CRM API.");
    }
  } catch (err) {
    console.error("[Widget] Update failed:", err);
    setBadge("Error", "error");
    showToast(
      "Failed to update record. Check console for details.",
      "error",
      5000,
    );
    DOM.btnSubmit.disabled = false;
    DOM.btnSubmit.innerHTML = `
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
        <polyline points="20 6 9 17 4 12"/>
      </svg>
      Update Lead Record
    `;
  }
});

/* ────────────────────────────────────────────────────────────
   Reset
──────────────────────────────────────────────────────────── */
DOM.btnReset.addEventListener("click", () => {
  [DOM.pincode, DOM.city, DOM.state, DOM.country].forEach((el) => {
    el.value = "";
    clearFieldState(
      el,
      `error${el.id.charAt(0).toUpperCase() + el.id.slice(1)}`,
    );
  });

  state.selectedVendor = null;
  state.vendors = [];
  state.lastSearchPin = null;

  setVendorState("empty");
  DOM.sectionSummary.style.display = "none";
  DOM.vendorCount.textContent = "";

  DOM.btnSubmit.disabled = false;
  DOM.btnSubmit.innerHTML = `
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
      <polyline points="20 6 9 17 4 12"/>
    </svg>
    Update Lead Record
  `;

  setBadge("Ready", "");
  setStep(1);
  showToast("Form cleared.", "default", 2000);
});

/* ────────────────────────────────────────────────────────────
   PageLoad — Entry Point
──────────────────────────────────────────────────────────── */
ZOHO.embeddedApp.on("PageLoad", async function (data) {
  console.log("[Widget] PageLoad data:", data);

  try {
    const taskId = data?.EntityId;
    const module = data?.Entity;

    if (!taskId || !module) {
      throw new Error("Missing CRM context (EntityId / Entity).");
    }

    state.entityId = taskId;
    state.entityModule = module;

    setBadge("Loading…", "loading");

    // Fetch the current lead record to prefill existing values
    const response = await ZOHO.CRM.API.getRecord({
      Entity: module,
      RecordID: taskId,
    });

    console.log("[Widget] CRM record:", response);

    if (response?.data?.[0]) {
      prefillFromRecord(response.data[0]);
      refreshSummary();
    }

    setBadge("Ready", "");
    setVendorState("empty");
    console.log("[Widget] Initialised successfully.");
  } catch (err) {
    console.error("[Widget] Init error:", err);
    setBadge("Error", "error");
    showToast("Failed to load CRM record. " + err.message, "error", 5000);
  }
});

ZOHO.embeddedApp.init();
console.log("[Widget] ZOHO.embeddedApp.init() called.");
