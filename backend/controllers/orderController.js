// Create order controller
function createOrderController(orderService) {

    // Retrieve all orders
    async function getOrders(req, res, next) {
        try {
            const orders = await orderService.listOrders();

            res.status(200).json({
                success: true,
                data: orders
            });

        } catch (error) {
            next(error);
        }
    }

    // Create a new order
    async function createOrder(req, res, next) {
        try {
            const idempotencyKey = req.get("Idempotency-Key");

            const order = await orderService.createOrder(
                req.body,
                idempotencyKey
            );

            res.status(201).json({
                success: true,
                data: order
            });

        } catch (error) {
            next(error);
        }
    }

    // Cancel an existing order
    async function cancelOrder(req, res, next) {
        try {
            const order = await orderService.cancelOrder(
                req.params.id
            );

            res.status(200).json({
                success: true,
                data: order
            });

        } catch (error) {
            next(error);
        }
    }

    return {
        getOrders,
        createOrder,
        cancelOrder
    };
}

module.exports = createOrderController;