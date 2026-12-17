"use strict";

// 1. IMPORTS AND SHARED STATE
// Read the billing API and define the storage key and DOM helpers.
const { menu, byId, money, calculate, report } = Canteen;
const key = "tiffin-counter-v1";
const $ = id => document.getElementById(id);

// Build one HTML row for the receipt and financial breakdown.
const row = (label, value, final = false) => '<div class="money-row' + (final ? ' total' : '')
    + '"><span>' + label + '</span><b>' + value + '</b></div>';

// state holds the cart and orders; active identifies the view; busy guards writes.
let state, active = "menu", busy = false;

// 2. LOCAL STORAGE
// Load saved data, validate the cart and support older saved records.
function read() {
    const raw = localStorage.getItem(key);
    if (raw === null) return { cart: {}, code: "", bills: [], comboEnabled: true };
    const data = JSON.parse(raw);
    if (!Array.isArray(data.bills) || !data.cart || !["", "HCL10"].includes(data.code)) throw Error("Saved counter data is unreadable.");
    calculate(data.cart, data.code);
    data.comboEnabled ??= true;
    return data;
}

// Show messages using the accessible notification area.
function notify(message, error = false) {
    $("notice").className = error ? "error" : "";
    $("notice").textContent = message;
}

// Build the complete billing breakdown using paise-to-rupee formatting.
function breakdown(bill) {
    return row("Subtotal", money(bill.subtotal))
        + (bill.combo ? row("Combo savings × " + bill.pairs, "−" + money(bill.combo)) : "")
        + row("Coupon discount", (bill.discount ? "−" : "") + money(bill.discount))
        + row("Taxable amount", money(bill.taxable)) + row("GST (5%)", money(bill.gst))
        + row("Grand total", money(bill.total), true);
}

// 3. DOM RENDERING
// Recalculate the current bill and sales before updating every view.
function draw() {
    const sales = report(state.bills);
    const bill = calculate(state.cart, state.code, state.comboEnabled);
    renderMenu(sales);
    renderCart(bill, sales);
    renderExtras(sales, bill);
}

// Filter menu items by search, display remaining stock and disable unavailable items.
function renderMenu(sales) {
    const query = $("menu-search").value.trim().toLowerCase();
    const visible = menu.filter(i => i.name.toLowerCase().includes(query));
    $("menu-count").textContent = visible.length + (visible.length === 1 ? " item" : " items");
    $("cards").innerHTML = visible.map(i => {
        const stock = sales.items.get(i.id).stock;
        const qty = state.cart[i.id] || 0;
        const status = stock <= 3 ? '<span class="stock-status">' + (stock ? ' · Low stock' : ' · Sold out') + '</span>' : '';
        return '<article class="product"><img src="assets/' + i.id + '.jpg" alt="' + i.name + '"><div class="product-body"><div class="product-meta">'
            + i.category + '</div><h3>' + i.name + '</h3><div class="stock">' + stock + ' in stock'
            + status + (qty ? ' · ' + qty + ' in cart' : '') + '</div><div class="card-bottom"><span class="price">'
            + money(i.price) + '</span><button class="add" data-action="add" data-id="' + i.id + '" aria-label="Add '
            + i.name + '"' + (qty >= stock ? ' disabled' : '') + '>' + (!stock ? 'Sold out' : qty >= stock ? 'At limit' : '+ Add')
            + '</button></div></div></article>';
    }).join("") || '<p class="record">No menu items match your search.</p>';
}

// Render cart rows, quantity controls, coupon feedback and total amount.
function renderCart(bill, sales) {
    $("cart").innerHTML = bill.lines.length ? bill.lines.map(l => {
        const item = byId.get(l.id);
        const control = (act, label, symbol, cls) => '<button class="' + cls + '" data-action="'
            + act + '" data-id="' + l.id + '" aria-label="' + label + ' ' + item.name + '">' + symbol
            + '</button>';
        return '<div class="cart-row"><div><span class="cart-name">' + item.name + '</span><small>'
            + money(l.amount) + '</small></div><div class="quantity">' + control("minus", "Decrease", "−", "step")
            + '<input class="qty" type="number" min="1" step="1" max="' + sales.items.get(l.id).stock
            + '" value="' + l.qty + '" data-qty="' + l.id + '" aria-label="' + item.name + ' quantity">'
            + control("add", "Increase", "+", "step") + control("remove", "Remove", "Remove", "remove")
            + '</div></div>';
    }).join("") : '<div class="empty"><div class="bag" aria-hidden="true"></div><strong>Your order is empty</strong>Add an item from the menu to start.</div>';
    $("coupon").value = state.code;
    $("coupon-message").textContent = state.code ? (bill.eligible ? "HCL10 applied · 10% off" : "Coupon not applicable (min ₹300.00 after combo savings).") : "";
    $("totals").innerHTML = breakdown(bill);
    $("place").disabled = !bill.lines.length || busy;
}

// 4. STATE UPDATES
// Read the latest state, apply a change, persist it and redraw the interface.
async function commit(change) {
    if (busy) return;
    busy = true;

    // Keep changes together; publish state only after LocalStorage succeeds.
    const update = () => {
        const next = read();
        const message = change(next);
        localStorage.setItem(key, JSON.stringify(next));
        state = next;
        notify(message);
        return true;
    };
    try {

        // Use the browser lock API when available to coordinate concurrent tabs.
        if (navigator.locks) return await navigator.locks.request(key, update);
        return update();
    } catch (err) {
        notify(err.name === "QuotaExceededError" ? "Storage is full. This change could not be saved." : err.message, true);
    } finally {
        busy = false;
        if (state) draw();
    }
}

// 5. NAVIGATION AND CART EVENTS
// Event delegation handles existing and dynamically created buttons.
document.addEventListener("click", e => {
    const button = e.target.closest("button");
    if (!button) return;

    // Switch visible views and maintain the accessible current-page marker.
    if (button.dataset.tab) {
        active = button.dataset.tab;
        for (const tab of document.querySelectorAll("[data-tab]")) {
            $(tab.dataset.tab + "-view").hidden = tab.dataset.tab !== active;
            if (tab.dataset.tab === active) tab.setAttribute("aria-current", "page");
            else tab.removeAttribute("aria-current");
        }
        notify("");
    }

    // Handle item addition, removal and quantity changes with stock checks.
    const { action, id } = button.dataset;
    if (!action) return;
    commit(next => {
        const name = byId.get(id).name;
        const qty = next.cart[id] || 0;
        if (action === "remove") {
            delete next.cart[id];
            return name + " removed.";
        }
        const wanted = qty + (action === "add" ? 1 : -1);
        if (wanted > report(next.bills).items.get(id).stock) throw Error("Stock limit reached for " + name + ".");
        if (wanted < 1) throw Error("Minimum quantity is 1. Use Remove to take the item off the bill.");
        next.cart[id] = wanted;
        return name + " · quantity " + wanted + ".";
    });
});

// 6. COUPON HANDLING
// Prevent form submission from reloading the page; normalize and validate the code.
$("coupon-form").addEventListener("submit", e => {
    e.preventDefault();
    const code = $("coupon").value.trim().toUpperCase();
    commit(next => {
        if (code && code !== "HCL10") throw Error("Unknown coupon. Enter HCL10 to apply the canteen discount.");
        next.code = code;
        return !code ? "Coupon cleared." : calculate(next.cart, code, next.comboEnabled).eligible ? "Coupon discount applied." : "Coupon not applicable (min ₹300.00).";
    });
});

// 7. CHECKOUT
// Validate bill, live stock and payment before saving the receipt.
$("place").addEventListener("click", async () => {
    const saved = await commit(next => {
        const bill = calculate(next.cart, next.code, next.comboEnabled);
        if (!bill.lines.length) throw Error("Add an item before placing an order.");
        const stock = report(next.bills).items;
        if (bill.lines.some(l => l.qty > stock.get(l.id).stock)) throw Error("Stock has changed. Update your cart.");

        // Record payment details and timestamp, then clear the current cart.
        const tender = Canteen.payment($("method").value, $("cash").value, bill.total);
        next.bills.push({ ...bill, tender, at: new Date().toISOString() });
        next.cart = {};
        next.code = "";
        return "Order " + next.bills.length + " placed · " + money(bill.total) + ". Bill saved to Order history.";
    });
    if (saved) resetPayment();
});

// Reload state and render the latest records.
function refresh() {
    try {
        state = read();
        draw();
    } catch {
        notify("Unable to read saved orders. Check browser storage before continuing.", true);
    }
}

// Refresh this tab when another tab updates the saved counter state.
window.addEventListener("storage", e => {
    if (!e.key || e.key === key) refresh();
});

// Format sequential receipt numbers with leading zeroes.
const token = id => "#" + String(id).padStart(3, "0");

// 8. COUNTER STATUS
// Update date, receipt token, offer availability and all secondary views.
function renderExtras(sales, bill) {
    $("today").textContent = new Date().toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
    $("token").textContent = token(state.bills.length + 1);
    $("clear-cart").disabled = !bill.lines.length;
    $("remove-coupon").disabled = !state.code;
    $("combo").checked = state.comboEnabled;
    const capacity = Math.min(...["biryani", "tea"].map(id => sales.items.get(id).stock - (state.cart[id] || 0)));
    $("add-combo").disabled = capacity < 1;
    const offer = state.comboEnabled ? (bill.pairs ? money(bill.combo) + " saved in this cart" : "Automatic offer active") : "Offer paused";
    $("combo-status").textContent = offer + " · " + capacity + " more pairs available";
    $("print-last").disabled = !state.bills.length;
    $("export").disabled = !state.bills.length;
    renderPayment(bill);
    renderInventory(sales);
    renderHistory();
    renderReport(sales);
}

// 9. PAYMENT PREVIEW
// Show cash-only inputs and calculate change or display validation errors.
function renderPayment(bill = calculate(state.cart, state.code, state.comboEnabled)) {
    $("cash-fields").hidden = $("method").value !== "Cash";
    try {
        const tender = Canteen.payment($("method").value, $("cash").value, bill.total);
        $("change").className = "";
        $("change").textContent = tender.method === "Cash" && bill.lines.length ? "Change to return · " + money(tender.change) : "";
    } catch (err) {
        $("change").className = "invalid";
        $("change").textContent = err.message;
    }
}

// Restore the default payment method after checkout or cart replacement.
function resetPayment() {
    $("method").value = "Cash";
    $("cash").value = "";
    renderPayment();
}

// 10. INVENTORY VIEW
// Display remaining stock and mark products with three or fewer units.
function renderInventory(sales) {
    const low = menu.filter(i => sales.items.get(i.id).stock <= 3).length;
    $("stock-alert").textContent = low ? low + (low === 1 ? " item needs" : " items need")
        + " attention." : "All stock levels are healthy.";
    $("inventory").innerHTML = menu.map(i => {
        const stock = sales.items.get(i.id).stock;
        return '<article class="stat stock-card' + (stock <= 3 ? ' low' : '') + '"><h2>' + i.name
            + '</h2><small>' + (stock === 0 ? 'Sold out' : stock <= 3 ? 'Low stock' : 'In stock')
            + '</small><strong>' + stock + ' / ' + i.initial + '</strong><progress aria-label="'
            + i.name + ' remaining stock" value="' + stock + '" max="' + i.initial + '"></progress></article>';
    }).join("");
}

// Read payment information safely for both current and older receipts.
function methodOf(bill) {
    return ["Cash", "Card", "UPI"].includes(bill.tender?.method) ? bill.tender.method : "Unrecorded";
}

// 11. RECEIPT TEMPLATE
// Build the saved receipt from historical bill values, including tender details.
function receipt(bill) {
    let html = '<p class="muted">' + new Date(bill.at).toLocaleString() + '</p>';
    html += bill.lines.map(l => row(byId.get(l.id).name + ' × ' + l.qty, money(l.amount))).join("");
    if (bill.code) html += '<small>HCL10 · ' + (bill.discount ? 'Applied' : 'Coupon not applicable') + '</small>';
    html += breakdown(bill) + row("Payment method", methodOf(bill));
    if (methodOf(bill) === "Cash") html += row("Cash received", money(bill.tender.received))
        + row("Change", money(bill.tender.change));
    return html;
}

// 12. ORDER HISTORY
// Search completed receipts by order token, food item or payment method.
function renderHistory() {
    const query = $("history-search").value.trim().toLowerCase();
    const entries = state.bills.map((bill, i) => ({ bill, id: i + 1 })).reverse().filter(({ bill, id }) => {
        const names = bill.lines.map(l => byId.get(l.id).name);
        return [token(id), methodOf(bill), ...names].join(" ").toLowerCase().includes(query);
    });
    $("history").innerHTML = entries.map(({ bill, id }) =>
        '<details class="record"><summary>Order ' + token(id) + ' · ' + money(bill.total) + ' · '
            + methodOf(bill) + '</summary>' + receipt(bill) + '<button class="mini" data-print="'
            + id + '">Print receipt</button></details>'
    ).join("") || '<p class="record">' + (state.bills.length ? 'No orders match your search.' : 'Your first completed bill will appear here.')
        + '</p>';
}

// 13. SALES REPORT
// Generate summary cards, gross-sales bars and an item-level table.
function renderReport(sales) {
    const metrics = [
        ["Total revenue", money(sales.revenue)],
        ["Completed orders", state.bills.length],
        ["Items sold", sales.units],
        ["Top seller by gross sales", sales.top.join(" &amp; ") || "—"],
        ["Gross sales", money(sales.gross)],
        ["Total savings", money(sales.savings)],
        ["GST collected", money(sales.tax)],
        ["Average bill", money(sales.average)]
    ];
    const cards = metrics.map(([name, value]) => '<div class="stat"><span class="muted">'
        + name + '</span><strong>' + value + '</strong></div>').join("");

    // Scale each sales bar relative to the largest gross revenue.
    const max = Math.max(1, ...Array.from(sales.items.values(), r => r.gross));
    const bars = menu.map(i => {
        const gross = sales.items.get(i.id).gross;
        return '<div class="bar-row"><span>' + i.name + '</span><progress aria-label="' + i.name
            + ' gross sales" max="' + max + '" value="' + gross + '"></progress><span>' + money(gross)
            + '</span></div>';
    }).join("");
    const lines = menu.map(i => {
        const r = sales.items.get(i.id);
        return '<tr><td>' + i.name + '</td><td>' + r.qty + '</td><td>' + money(r.gross) + '</td><td>' + r.stock + '</td></tr>';
    }).join("");
    $("report").innerHTML = '<div class="stats summary">' + cards + '</div><div class="report-table"><h2>Gross sales by item</h2>'
        + bars + '</div><div class="report-table"><h2>Item sales</h2><table><thead><tr><th>Item</th><th>Qty sold</th><th>Gross sales</th><th>Stock left</th></tr></thead><tbody>'
        + lines + '</tbody></table><p class="muted mt-3 mb-0">Gross sales use menu prices. Total revenue includes discounts and GST.</p></div>';
}

// 14. PRINT RECEIPT
// Populate the print-only region and open the browser print dialog.
function printBill(id) {
    const bill = state.bills[id - 1];
    if (!bill) return;
    $("print-area").innerHTML = '<h1>Tiffin Counter</h1><h2>Receipt ' + token(id) + '</h2>' + receipt(bill);
    window.print();
}

// 15. CSV EXPORT
// Generate item totals and completed receipts as a downloadable CSV.
function exportSales() {
    const sales = report(state.bills);
    const rupees = n => (n / 100).toFixed(2);
    const rows = [["Item", "Quantity sold", "Gross sales INR", "Stock left"]];
    for (const i of menu) {
        const item = sales.items.get(i.id);
        rows.push([i.name, item.qty, rupees(item.gross), item.stock]);
    }
    rows.push([], ["Revenue including GST", rupees(sales.revenue)], [],
        ["Order token", "Date", "Payment", "Subtotal INR", "Combo savings INR", "Coupon discount INR", "GST INR", "Grand total INR", "Cash received INR", "Change INR"]);
    state.bills.forEach((b, i) => {
        const cash = methodOf(b) === "Cash";
        rows.push([token(i + 1), b.at, methodOf(b), ...[b.subtotal, b.combo, b.discount, b.gst, b.total].map(rupees), cash ? rupees(b.tender.received) : "", cash ? rupees(b.tender.change) : ""]);
    });

    // Escape CSV values, add a UTF-8 BOM and release the temporary URL after download.
    const csv = rows.map(fields => fields.map(v => '"' + String(v).replaceAll('"', '""') + '"').join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "tiffin-counter-sales.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// 16. STOCK VALIDATION
// Reject fractional, negative or unavailable quantities before saving.
function checkStock(cart, bills) {
    const { items } = report(bills);
    for (const [id, qty] of Object.entries(cart)) {
        if (!Number.isInteger(qty) || qty < 1) throw Error("Enter a positive whole quantity.");
        if (qty > items.get(id).stock) throw Error("Stock limit reached for " + byId.get(id).name + ".");
    }
}

// Handle typed quantities using the dynamic cart container.
$("cart").addEventListener("change", e => {
    const id = e.target.dataset.qty;
    if (!id) return;
    const qty = e.target.valueAsNumber;
    commit(next => {
        if (!next.cart[id]) throw Error("This item is no longer in the cart.");
        checkStock({ [id]: qty }, next.bills);
        next.cart[id] = qty;
        return byId.get(id).name + " · quantity " + qty + ".";
    });
});

// Save the automatic combo preference when its checkbox changes.
$("combo").addEventListener("change", e => {
    const enabled = e.target.checked;
    commit(next => {
        next.comboEnabled = enabled;
        return enabled ? "Automatic offers enabled." : "Automatic offers paused.";
    });
});

// Add one biryani and one tea, verify stock and enable offers.
$("add-combo").addEventListener("click", () => commit(next => {
    const cart = { ...next.cart };
    for (const id of ["biryani", "tea"]) cart[id] = (cart[id] || 0) + 1;
    checkStock(cart, next.bills);
    next.cart = cart;
    next.comboEnabled = true;
    return "Biryani and tea added. Combo savings applied.";
}));

// Remove the active coupon from the current cart.
$("remove-coupon").addEventListener("click", () => commit(next => {
    next.code = "";
    return "Coupon cleared.";
}));

// Ask for confirmation before removing all cart items and the coupon.
$("clear-cart").addEventListener("click", async () => {
    if (!confirm("Clear all items and the coupon from this cart?")) return;
    if (await commit(next => {
        next.cart = {};
        next.code = "";
        return "Cart cleared.";
    })) resetPayment();
});

// 17. DEMO DATA
// Load one of the two demonstration carts after validating available stock.
for (const button of document.querySelectorAll("[data-sample]")) {
    button.addEventListener("click", async () => {
        if (Object.keys(state.cart).length && !confirm("Replace your current cart with this sample?")) return;
        const n = button.dataset.sample;
        const cart = n === "1" ? { biryani: 2, dosa: 2, tea: 4 } : { dosa: 1, tea: 3 };
        const saved = await commit(next => {
            checkStock(cart, next.bills);
            Object.assign(next, { cart, code: "HCL10", comboEnabled: false });
            return "Sample " + n + " loaded with automatic offers paused.";
        });
        if (saved) {
            resetPayment();
            $("menu-search").value = "";
            renderMenu(report(state.bills));
        }
    });
}

// Restore demo state only after the user confirms deletion of saved orders.
$("reset").addEventListener("click", async () => {
    if (!confirm("Delete all Tiffin Counter bills and the cart in this browser, restore starting stock and pause automatic offers?")) return;
    if (await commit(next => {
        Object.assign(next, { cart: {}, code: "", bills: [], comboEnabled: false });
        return "Demo reset. Initial stock restored.";
    })) {
        resetPayment();
        $("menu-search").value = "";
        $("history-search").value = "";
        draw();
    }
});

// 18. SEARCH, PAYMENT AND EXPORT EVENTS
// Update the appropriate view or output when a control is used.
$("menu-search").addEventListener("input", () => renderMenu(report(state.bills)));
$("history-search").addEventListener("input", renderHistory);

// Clear outdated notices and refresh the live cash calculation.
function updatePaymentPreview() {
    notify("");
    renderPayment();
}
$("method").addEventListener("change", updatePaymentPreview);
$("cash").addEventListener("input", updatePaymentPreview);
$("print-last").addEventListener("click", () => printBill(state.bills.length));
$("history").addEventListener("click", e => {
    if (e.target.dataset.print) printBill(Number(e.target.dataset.print));
});
$("export").addEventListener("click", exportSales);

// 19. THEME CONTROL
// Apply the selected theme via Bootstrap data attributes and update the button.
function setTheme(dark) {
    document.documentElement.dataset.bsTheme = dark ? "dark" : "light";
    $("theme").setAttribute("aria-pressed", String(dark));
    $("theme").textContent = dark ? "Light theme" : "Dark theme";
}

// Read the saved theme; use light mode if storage is inaccessible.
try {
    setTheme(localStorage.getItem("tiffin-theme") === "dark");
} catch {
    setTheme(false);
}
$("theme").addEventListener("click", () => {
    const dark = document.documentElement.dataset.bsTheme !== "dark";
    setTheme(dark);
    try {
        localStorage.setItem("tiffin-theme", dark ? "dark" : "light");
    } catch {
        notify("Theme changed for this session.");
    }
});

// 20. INITIALIZATION
// Load and render the application on startup.
refresh();
