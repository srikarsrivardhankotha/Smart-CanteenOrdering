// Combo price in paise (Rs. 115)
const COMBO_PRICE = 11500;

// Calculate the final bill
function calculateBill(items, couponCode = "") {

    // Validate order items
    if (!Array.isArray(items) || items.length === 0) {
        throw new Error("Order must contain items");
    }

    // Calculate original subtotal
    let originalSubtotal = 0;
    const itemNames = new Set();

    for (const item of items) {

        if (
            typeof item.name !== "string" ||
            !Number.isSafeInteger(item.quantity) ||
            item.quantity <= 0 ||
            !Number.isSafeInteger(item.pricePaise) ||
            item.pricePaise < 0
        ) {
            throw new Error("Invalid item details");
        }

        if (itemNames.has(item.name)) {
            throw new Error("Combine duplicate items first");
        }

        itemNames.add(item.name);

        originalSubtotal += item.pricePaise * item.quantity;
    }

    // Find combo items
    const biryani = items.find(
        item => item.name === "Veg Biryani"
    );

    const tea = items.find(
        item => item.name === "Tea"
    );

    // Calculate number of available combos
    const comboCount = Math.min(
        biryani?.quantity || 0,
        tea?.quantity || 0
    );

    // Calculate combo price adjustment
    let comboSavings = 0;

    if (comboCount > 0) {
        comboSavings = comboCount * (
            biryani.pricePaise +
            tea.pricePaise -
            COMBO_PRICE
        );
    }

    // Subtotal after automatic combos
    const subtotal = originalSubtotal - comboSavings;

    if (!Number.isSafeInteger(subtotal)) {
        throw new Error("Bill amount is too large");
    }

    // Calculate coupon discount
    let discount = 0;

    if (couponCode === "HCL10" && subtotal >= 30000) {
        discount = Math.round(subtotal / 10);
    }

    // Calculate taxable amount
    const taxableAmount = subtotal - discount;

    // Calculate GST (5%)
    const gst = Math.round(taxableAmount / 20);

    // Calculate grand total
    const grandTotal = taxableAmount + gst;

    // Return billing details in paise
    return {
        originalSubtotal,
        comboCount,
        comboSavings,
        subtotal,
        discount,
        taxableAmount,
        gst,
        grandTotal
    };
}

// Export the function
module.exports = { calculateBill };