// Import billing calculation
const { calculateBill } = require("./billingService");

// Prepare an application error
function createError(message, code, status) {
    const error = new Error(message);
    error.code = code;
    error.status = status;
    return error;
}

// Prepare and validate an order
function prepareOrder(orderData, databaseItems) {

    const {
        items,
        couponCode = "",
        paymentMethod = "Cash"
    } = orderData;

    // Validate cart
    if (!Array.isArray(items) || items.length === 0) {
        throw createError(
            "Cart cannot be empty",
            "VALIDATION_ERROR",
            400
        );
    }

    // Validate payment method
    if (!["Cash", "UPI", "Card"].includes(paymentMethod)) {
        throw createError(
            "Invalid payment method",
            "VALIDATION_ERROR",
            400
        );
    }

    // Validate coupon
    if (!["", "HCL10"].includes(couponCode)) {
        throw createError(
            "Invalid coupon code",
            "VALIDATION_ERROR",
            400
        );
    }

    // Combine repeated item quantities
    const quantities = new Map();

    for (const item of items) {

        if (
            typeof item.itemId !== "string" ||
            !item.itemId.trim() ||
            !Number.isSafeInteger(item.quantity) ||
            item.quantity <= 0
        ) {
            throw createError(
                "Invalid item details or quantity",
                "VALIDATION_ERROR",
                400
            );
        }

        const totalQuantity =
            (quantities.get(item.itemId) || 0) +
            item.quantity;

        if (!Number.isSafeInteger(totalQuantity)) {
            throw createError(
                "Quantity is too large",
                "VALIDATION_ERROR",
                400
            );
        }

        quantities.set(item.itemId, totalQuantity);
    }

    // Prepare order items
    const orderItems = [];

    for (const [itemId, quantity] of quantities) {

        // Find item using its database ID
        const product = databaseItems.find(
            item => String(item._id) === itemId
                && !item.isDeleted
        );

        // Check whether item exists
        if (!product) {
            throw createError(
                "Item not found",
                "NOT_FOUND",
                404
            );
        }

        // Check available stock
        if (product.stock < quantity) {
            throw createError(
                `Insufficient stock for ${product.name}`,
                "OUT_OF_STOCK",
                409
            );
        }

        // Preserve item details and current price
        orderItems.push({
            itemId,
            name: product.name,
            quantity,
            pricePaise: product.pricePaise
        });
    }

    // Calculate billing details
    const bill = calculateBill(orderItems, couponCode);

    // Return prepared order
    return {
        items: orderItems,
        couponCode,
        paymentMethod,
        ...bill
    };
}

// Export order preparation function
module.exports = { prepareOrder };