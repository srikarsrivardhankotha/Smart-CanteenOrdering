"use strict";

// 1. IMPORTS AND SHARED STATE
// Read the billing API and define the UI preference key and DOM helpers.
const { money, calculate } = Canteen;
let menu = [], byId = new Map(), inventory = new Map(), sales;
let loaded = false, loading = false;
const $ = id => document.getElementById(id);

// Build one HTML row for the receipt and financial breakdown.
const row = (label, value, final = false) => '<div class="money-row' + (final ? ' total' : '')
    + '"><span>' + label + '</span><b>' + value + '</b></div>';

// Cart state stays in memory; orders and counter data come from the API.
let state = { cart: {}, code: "", bills: [], comboEnabled: true };
let active = "menu", busy = false;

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

function normalizeMenu(data) {
    if (!Array.isArray(data) || data.length !== Canteen.menu.length) throw Error("The menu response is invalid.");
    const ids = new Set();
    for (const item of data) {
        const billingItem = Canteen.byId.get(item.id);
        if (ids.has(item.id) || !billingItem || item.price !== billingItem.price || item.initial !== billingItem.initial)
            throw Error("The menu does not match the supported billing items.");
        ids.add(item.id);
    }
    return data;
}

function normalizeInventory(data, items) {
    if (!Array.isArray(data)) throw Error("The inventory response is invalid.");
    const stock = new Map(data.map(item => [item.id, item.stock]));
    for (const item of items) {
        const quantity = stock.get(item.id);
        if (!Number.isInteger(quantity) || quantity < 0 || quantity > item.initial)
            throw Error("The inventory response has an invalid stock level.");
    }
    return stock;
}

function normalizeSales(data, items, stock) {
    if (!data || !Array.isArray(data.items) || !Array.isArray(data.top)
        || ["revenue", "gross", "savings", "tax", "units", "average"].some(key => !Number.isInteger(data[key])))
        throw Error("The sales report response is invalid.");
    const rows = new Map(data.items.map(item => [item.id, item]));
    const reportItems = new Map(items.map(item => {
        const row = rows.get(item.id);
        if (!row || !Number.isInteger(row.qty) || !Number.isInteger(row.gross))
            throw Error("The sales report is missing item totals.");
        return [item.id, { qty: row.qty, gross: row.gross, stock: stock.get(item.id) }];
    }));
    return { ...data, items: reportItems };
}

async function refreshData() {
    if (loading) return false;
    loading = true;
    if (!loaded) {
        notify("Loading canteen data...");
        $("place").disabled = true;
        $("reset").disabled = true;
        for (const button of document.querySelectorAll("[data-sample]")) button.disabled = true;
    } else {
        draw();
    }
    try {
        const [menuData, inventoryData, orderData, reportData] = await Promise.all([
            Api.getMenu(),
            Api.getInventory(),
            Api.getOrders(),
            Api.getSalesReport()
        ]);
        const nextMenu = normalizeMenu(menuData);
        const nextById = new Map(nextMenu.map(item => [item.id, item]));
        const nextInventory = normalizeInventory(inventoryData, nextMenu);
        if (!Array.isArray(orderData)) throw Error("The orders response is invalid.");
        const nextSales = normalizeSales(reportData, nextMenu, nextInventory);
        menu = nextMenu;
        byId = nextById;
        inventory = nextInventory;
        state.bills = orderData;
        sales = nextSales;
        loaded = true;
        draw();
        return true;
    } catch (err) {
        notify("Unable to refresh canteen data. " + err.message, true);
        return false;
    } finally {
        loading = false;
        if (loaded) draw();
        else $("place").disabled = true;
    }
}

// 3. DOM RENDERING
// Recalculate the current bill and render the latest API data.
function draw() {
    if (!loaded) return;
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
        const stock = inventory.get(i.id);
        const qty = state.cart[i.id] || 0;
        const status = stock <= 3 ? '<span class="stock-status">' + (stock ? ' · Low stock' : ' · Sold out') + '</span>' : '';
        return '<article class="product"><img src="assets/' + i.id + '.jpg" alt="' + i.name + '"><div class="product-body"><div class="product-meta">'
            + i.category + '</div><h3>' + i.name + '</h3><div class="stock">' + stock + ' in stock'
            + status + (qty ? ' · ' + qty + ' in cart' : '') + '</div><div class="card-bottom"><span class="price">'
            + money(i.price) + '</span><button class="add" data-action="add" data-id="' + i.id + '" aria-label="Add '
            + i.name + '"' + (loading || busy || qty >= stock ? ' disabled' : '') + '>' + (!stock ? 'Sold out' : qty >= stock ? 'At limit' : '+ Add')
            + '</button></div></div></article>';
    }).join("") || '<p class="record">No menu items match your search.</p>';
}

// Render cart rows, quantity controls, coupon feedback and total amount.
function renderCart(bill, sales) {
    $("cart").innerHTML = bill.lines.length ? bill.lines.map(l => {
        const item = byId.get(l.id);
        const control = (act, label, symbol, cls) => '<button class="' + cls + '" data-action="'
            + act + '" data-id="' + l.id + '" aria-label="' + label + ' ' + item.name
            + (loading || busy ? '" disabled>' : '">') + symbol
            + '</button>';
        return '<div class="cart-row"><div><span class="cart-name">' + item.name + '</span><small>'
            + money(l.amount) + '</small></div><div class="quantity">' + control("minus", "Decrease", "−", "step")
            + '<input class="qty" type="number" min="1" step="1" max="' + inventory.get(l.id)
            + '" value="' + l.qty + '" data-qty="' + l.id + '" aria-label="' + item.name + ' quantity"'
            + (loading || busy ? ' disabled>' : '>')
            + control("add", "Increase", "+", "step") + control("remove", "Remove", "Remove", "remove")
            + '</div></div>';
    }).join("") : '<div class="empty"><div class="bag" aria-hidden="true"></div><strong>Your order is empty</strong>Add an item from the menu to start.</div>';
    $("coupon").value = state.code;
    $("coupon-message").textContent = state.code ? (bill.eligible ? "HCL10 applied · 10% off" : "Coupon not applicable (min ₹300.00 after combo savings).") : "";
    $("totals").innerHTML = breakdown(bill);
    $("place").disabled = !bill.lines.length || busy || loading;
}

// 4. STATE UPDATES
// Apply a cart or preference change to the in-memory state and redraw.
async function commit(change) {
    if (busy || loading) return false;
    if (!loaded) {
        notify("Canteen data is still loading. Please try again.", true);
        return false;
    }
    busy = true;
    draw();
    try {
        const next = { ...state, cart: { ...state.cart } };
        const message = change(next);
        state = next;
        notify(message);
        return true;
    } catch (err) {
        notify(err.message, true);
        return false;
    } finally {
        busy = false;
        draw();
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
        refreshData();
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
        if (wanted > inventory.get(id)) throw Error("Stock limit reached for " + name + ".");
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
// Validate the bill and ask the API to save the completed order.
$("place").addEventListener("click", async () => {
    if (busy || loading || !loaded) return;
    busy = true;
    draw();
    try {
        const bill = calculate(state.cart, state.code, state.comboEnabled);
        if (!bill.lines.length) throw Error("Add an item before placing an order.");
        checkStock(state.cart);
        const tender = Canteen.payment($("method").value, $("cash").value, bill.total);
        const savedOrder=await Api.createOrder({ ...bill, tender, at: new Date().toISOString() });
        state.cart = {};
        state.code = "";
        resetPayment();
        const refreshed = await refreshData();
        if (!refreshed) notify("Order placed, but the latest canteen data could not be refreshed.", true);
        else notify("Order placed · " + money(savedOrder.total) + ". Bill saved to Order history.");
    } catch (err) {
        notify("Unable to place order. " + err.message, true);
    } finally {
        busy = false;
        draw();
    }
});

// Format sequential receipt numbers with leading zeroes.
const token = id => "#" + String(id).padStart(3, "0");

// 8. COUNTER STATUS
// Update date, receipt token, offer availability and all secondary views.
function renderExtras(sales, bill) {
    $("today").textContent = new Date().toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
    $("token").textContent = token(state.bills.length + 1);
    $("clear-cart").disabled = !bill.lines.length || busy || loading;
    $("remove-coupon").disabled = !state.code || busy || loading;
    $("combo").checked = state.comboEnabled;
    $("combo").disabled = busy || loading;
    $("reset").disabled = busy || loading;
    for (const button of document.querySelectorAll("[data-sample]")) button.disabled = busy || loading;
    const capacity = Math.min(...["biryani", "tea"].map(id => inventory.get(id) - (state.cart[id] || 0)));
    $("add-combo").disabled = capacity < 1 || busy || loading;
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
    const low = menu.filter(i => inventory.get(i.id) <= 3).length;
    $("stock-alert").textContent = low ? low + (low === 1 ? " item needs" : " items need")
        + " attention." : "All stock levels are healthy.";
    $("inventory").innerHTML = menu.map(i => {
        const stock = inventory.get(i.id);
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
    const currentSales = sales;
    const rupees = n => (n / 100).toFixed(2);
    const rows = [["Item", "Quantity sold", "Gross sales INR", "Stock left"]];
    for (const i of menu) {
        const item = currentSales.items.get(i.id);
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
// Reject fractional, negative or unavailable quantities using live API stock.
function checkStock(cart) {
    for (const [id, qty] of Object.entries(cart)) {
        if (!Number.isInteger(qty) || qty < 1) throw Error("Enter a positive whole quantity.");
        if (qty > inventory.get(id)) throw Error("Stock limit reached for " + byId.get(id).name + ".");
    }
}

// Handle typed quantities using the dynamic cart container.
$("cart").addEventListener("change", e => {
    const id = e.target.dataset.qty;
    if (!id) return;
    const qty = e.target.valueAsNumber;
    commit(next => {
        if (!next.cart[id]) throw Error("This item is no longer in the cart.");
        checkStock({ [id]: qty });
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
    checkStock(cart);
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
            checkStock(cart);
            Object.assign(next, { cart, code: "HCL10", comboEnabled: false });
            return "Sample " + n + " loaded with automatic offers paused.";
        });
        if (saved) {
            resetPayment();
            $("menu-search").value = "";
            renderMenu(sales);
        }
    });
}

// Restore server demo data only after the user confirms deletion of saved orders.
$("reset").addEventListener("click", async () => {
    if (!confirm("Delete all Tiffin Counter bills and the cart, restore starting stock and pause automatic offers?")) return;
    if (busy || loading || !loaded) return;
    busy = true;
    draw();
    try {
        await Api.resetDemo();
        Object.assign(state, { cart: {}, code: "", comboEnabled: false });
        resetPayment();
        $("menu-search").value = "";
        $("history-search").value = "";
        const refreshed = await refreshData();
        if (refreshed) notify("Demo reset. Initial stock restored.");
        else notify("Demo reset, but the latest canteen data could not be refreshed.", true);
    } catch (err) {
        notify("Unable to reset demo data. " + err.message, true);
    } finally {
        busy = false;
        draw();
    }
});

// 18. SEARCH, PAYMENT AND EXPORT EVENTS
// Update the appropriate view or output when a control is used.
$("menu-search").addEventListener("input", () => { if (loaded) renderMenu(sales); });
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
refreshData();
