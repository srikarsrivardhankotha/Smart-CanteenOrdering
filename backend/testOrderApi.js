const express = require("express");

const createOrderRoutes = require("./routes/orderRoutes");
const errorHandler = require("./middleware/errorHandler");
const { prepareOrder } = require("./services/orderService");

// Temporary test data
const databaseItems = [
    {
        _id: "item1",
        name: "Veg Biryani",
        pricePaise: 12000,
        stock: 10,
        isDeleted: false
    },
    {
        _id: "item2",
        name: "Masala Dosa",
        pricePaise: 6000,
        stock: 10,
        isDeleted: false
    },
    {
        _id: "item3",
        name: "Tea",
        pricePaise: 1000,
        stock: 20,
        isDeleted: false
    }
];

// Mock service for API testing only
const testService = {

    async listOrders() {
        return [];
    },

    async createOrder(data) {
        return prepareOrder(data, databaseItems);
    },

    async cancelOrder() {
        const error = new Error(
            "Cancellation requires database integration"
        );

        error.status = 501;
        error.code = "NOT_IMPLEMENTED";

        throw error;
    }
};

// Create test server
const app = express();

app.use(express.json());

app.use(
    "/api/v1/orders",
    createOrderRoutes(testService)
);

app.use(errorHandler);

app.listen(5001, () => {
    console.log(
        "Order API test server running on port 5001"
    );
});