const express = require("express");

const createOrderController = require(
    "../controllers/orderController"
);

function createOrderRoutes(orderService) {

    const router = express.Router();

    const controller = createOrderController(orderService);

    // Get all orders
    router.get("/", controller.getOrders);

    // Create a new order
    router.post("/", controller.createOrder);

    // Cancel an order
    router.patch("/:id/cancel", controller.cancelOrder);

    return router;
}

module.exports = createOrderRoutes;