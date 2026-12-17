"use strict";

const API_BASE_URL = "";

async function request(path, options = {}) {
    const response = await fetch(API_BASE_URL + path, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            ...options.headers
        }
    });

    if (!response.ok) {
        throw new Error("API request failed: " + response.status + " " + response.statusText);
    }

    if (response.status === 204) return null;
    return response.json();
}

const Api = {
    async getMenu() {
        return request("/api/menu");
    },
    async createOrder(order) {
        return request("/api/orders", {
            method: "POST",
            body: JSON.stringify(order)
        });
    },
    async getOrders() {
        return request("/api/orders");
    },
    async getInventory() {
        return request("/api/inventory");
    },
    async getSalesReport() {
        return request("/api/reports/sales");
    },
    async resetDemo() {
        return request("/api/demo/reset", { method: "POST" });
    }
};
