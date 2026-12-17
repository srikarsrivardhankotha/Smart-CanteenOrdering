"use strict";

const API_BASE_URL = "/api/v1";

// Common API request function
async function request(path, options = {}) {

    const response = await fetch(API_BASE_URL + path, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            ...options.headers
        }
    });

    if (response.status === 204) return null;

    const result = await response.json();

    if (!response.ok || result.success === false) {
        throw new Error(
            result.error?.message ||
            "API request failed: " + response.status
        );
    }

    return result.data;
}

// Convert backend order into existing frontend format
function normalizeOrder(order) {

    return {
        id: order._id,

        lines: order.items.map(item => ({
            id: item.itemId,
            qty: item.quantity,
            amount: item.pricePaise * item.quantity
        })),

        code: order.couponCode,
        subtotal: order.originalSubtotal,
        pairs: order.comboCount,
        combo: order.comboSavings,
        eligible: order.subtotal >= 30000,
        discount: order.discount,
        taxable: order.taxableAmount,
        gst: order.gst,
        total: order.grandTotal,

        tender: order.tender,
        at: order.createdAt,
        status: order.status
    };
}

// Frontend API functions
const Api = {

    async getMenu() {
        return request("/items");
    },

    async getInventory() {
        const items = await request("/items");

        return items.map(item => ({
            id: item.id,
            stock: item.stock
        }));
    },

    async createOrder(bill) {

        const orderData = {
            items: bill.lines.map(line => ({
                itemId: line.id,
                quantity: line.qty
            })),

            couponCode: bill.code || "",
            paymentMethod: bill.tender.method,
            cashReceivedPaise: bill.tender.received
        };

        const order = await request("/orders", {
            method: "POST",
            body: JSON.stringify(orderData)
        });

        return normalizeOrder(order);
    },

    async getOrders() {
        const orders = await request("/orders");

        return orders.map(normalizeOrder);
    },

    async getSalesReport() {
        return request("/reports/sales");
    },

    // Local integration testing only
    async resetDemo() {
        return request("/demo/reset", {
            method: "POST"
        });
    }
};