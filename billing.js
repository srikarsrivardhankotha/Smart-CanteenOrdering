"use strict";

// Billing module: no DOM dependencies, so calculations can be unit tested.
const Canteen = (() => {

    // 1. MENU DATA
    // All prices are integer paise (12000 = ₹120.00); initial is starting stock.
    const menu = [
        { id: "biryani", name: "Veg Biryani", category: "RICE", price: 12000, initial: 10 },
        { id: "dosa", name: "Masala Dosa", category: "TIFFIN", price: 6000, initial: 10 },
        { id: "tea", name: "Tea", category: "BEVERAGE", price: 1000, initial: 20 }
    ];

    // Index products by ID for fast lookup.
    const byId = new Map(menu.map(item => [item.id, item]));

    // Convert integer paise to a two-decimal rupee display string.
    const money = paise => "₹" + (paise / 100).toFixed(2);

    // 2. BILL CALCULATION
    // Validate the cart, apply combo savings and coupon, then calculate GST.
    function calculate(cart, code, comboEnabled = true) {

        // Convert cart quantities into validated line items.
        const lines = Object.entries(cart).map(([id, qty]) => {
            const item = byId.get(id);
            if (!item || !Number.isInteger(qty) || qty < 1 || qty > item.initial)
                throw new Error("Choose a valid quantity within available stock.");
            return { id, qty, amount: item.price * qty };
        });

        // Sum the undiscounted item prices.
        const subtotal = lines.reduce((sum, line) => sum + line.amount, 0);

        // One biryani and one tea form a pair; each pair saves ₹15.
        const pairs = comboEnabled ? Math.min(cart.biryani || 0, cart.tea || 0) : 0;
        const combo = pairs * 1500;

        // HCL10 requires at least ₹300 after combo savings.
        const eligible = subtotal - combo >= 30000;
        const discount = code === "HCL10" && eligible ? Math.round((subtotal - combo) / 10) : 0;

        // Calculate 5% GST on the discounted subtotal and round to paise.
        const taxable = subtotal - combo - discount;
        const gst = Math.round(taxable * 0.05);
        return { lines, subtotal, pairs, combo, eligible, code, discount, taxable, gst, total: taxable + gst };
    }

    // 3. INVENTORY AND SALES AGGREGATION
    // Derive quantity sold, stock, revenue, savings, tax and average from saved bills.
    function report(bills) {
        const items = new Map(menu.map(i => [i.id, { qty: 0, gross: 0, stock: i.initial }]));
        const revenue = bills.reduce((sum, bill) => {
            for (const line of bill.lines) {
                const row = items.get(line.id);
                row.qty += line.qty;
                row.gross += line.amount;
                row.stock -= line.qty;
            }
            return sum + bill.total;
        }, 0);

        // Identify every product tied for highest nonzero gross sales.
        const highest = Math.max(...Array.from(items.values(), i => i.gross));
        const top = menu.filter(i => highest > 0 && items.get(i.id).gross === highest).map(i => i.name);
        const gross = bills.reduce((sum, b) => sum + b.subtotal, 0);
        const savings = bills.reduce((sum, b) => sum + b.combo + b.discount, 0);
        const tax = bills.reduce((sum, b) => sum + b.gst, 0);
        const units = Array.from(items.values()).reduce((sum, item) => sum + item.qty, 0);
        const average = bills.length ? Math.round(revenue / bills.length) : 0;
        return { items, revenue, top, gross, savings, tax, units, average };
    }

    // 4. PAYMENT VALIDATION
    // Record UPI/card without cash values; validate the received amount for cash.
    function payment(method, raw, total) {
        if (!["Cash", "UPI", "Card"].includes(method)) throw Error("Choose a payment method.");
        if (method !== "Cash") return { method, received: null, change: null };
        const amount = raw.trim();
        if (!amount) return { method, received: total, change: 0 };
        if (!/^\d+(?:\.\d{1,2})?$/.test(amount)) throw Error("Enter cash with up to two decimal places.");

        // Convert the typed rupee amount exactly to integer paise.
        const [rupees, fraction = ""] = amount.split(".");
        const received = Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
        if (!Number.isSafeInteger(received)) throw Error("Cash amount is too large.");
        if (received < total) throw Error("Insufficient cash. " + money(total - received) + " more is needed.");
        return { method, received, change: received - total };
    }

    // 5. PUBLIC API
    // Expose reusable functions to app.js and the Node billing tests.
    return { menu, byId, money, calculate, report, payment };
})();

// Enable CommonJS import when running tests in Node.js.
if (typeof module !== "undefined") module.exports = Canteen;
