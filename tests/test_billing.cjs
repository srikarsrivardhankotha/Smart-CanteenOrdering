// 1. Import Node assertions and the billing module.
const assert = require("node:assert/strict");
const {calculate, report, payment} = require("../billing.js");

// 2. Sample orders: compare offers enabled and disabled.
const first = {biryani: 2, dosa: 2, tea: 4};
const second = {dosa: 1, tea: 3};

// Check totals, revenue, sold quantities and remaining stock.
for (const [offers, firstTotal, revenue] of [[false, 37800, 47250], [true, 34965, 44415]]) {
    const bills = [calculate(first, "HCL10", offers), calculate(second, "HCL10", offers)];
    assert.equal(bills[0].total, firstTotal);
    assert.equal(bills[1].total, 9450);
    const sales = report(bills);
    assert.equal(sales.revenue, revenue);
    assert.equal(sales.gross, 49000);
    assert.equal(sales.units, 12);
    assert.deepEqual(sales.top, ["Veg Biryani"]);
    assert.deepEqual(Array.from(sales.items.values(), r => r.stock), [8, 7, 13]);
}

// 3. Coupon threshold and quantity validation.
assert.equal(calculate({dosa: 5}, "HCL10").discount, 3000);
assert.equal(calculate({biryani: 2, tea: 6}, "HCL10").discount, 0);
for (const qty of [0, -1, 1.5, 11]) assert.throws(() => calculate({biryani: qty}, ""));

// 4. Cash change, exact cash, card records and invalid tender amounts.
assert.equal(payment("Cash", "500.00", 34965).change, 15035);
assert.equal(payment("Cash", "", 34965).received, 34965);
assert.equal(payment("Card", "", 34965).received, null);
for (const raw of ["349.64", "-1", "350.005", "abc"]) assert.throws(() => payment("Cash", raw, 34965));

// 5. Print confirmation after all assertions pass.
console.log("Billing, payment, inventory and sample order tests passed.");
