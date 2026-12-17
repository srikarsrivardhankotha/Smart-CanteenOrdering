const express = require("express");
const path = require("path");
const { randomUUID } = require("crypto");

const Canteen = require("../billing.js");

const { prepareOrder } = require(
    "./services/orderService"
);

const createOrderRoutes = require(
    "./routes/orderRoutes"
);

const errorHandler = require(
    "./middleware/errorHandler"
);

const app = express();
const ROOT = path.resolve(__dirname, "..");

app.use(express.json());

// Temporary order storage for integration testing
let orders = [];

// Convert a backend order for the existing report function
function legacyBill(order) {
    return {
        lines: order.items.map(item => ({
            id: item.itemId,
            qty: item.quantity,
            amount: item.pricePaise * item.quantity
        })),

        subtotal: order.originalSubtotal,
        pairs: order.comboCount,
        combo: order.comboSavings,
        code: order.couponCode,
        discount: order.discount,
        taxable: order.taxableAmount,
        gst: order.gst,
        total: order.grandTotal,
        tender: order.tender,
        at: order.createdAt
    };
}

// Generate current test report
function currentReport() {
    return Canteen.report(orders.map(legacyBill));
}

// Prepare menu data with current stock
function getMenu() {
    const report = currentReport();

    return Canteen.menu.map(item => ({
        ...item,
        _id: item.id,
        pricePaise: item.price,
        stock: report.items.get(item.id).stock,
        isDeleted: false
    }));
}

// Order service for local integration testing
const integrationService = {

    async listOrders() {
        return orders;
    },

    async createOrder(data) {

        // Use Srikar's actual order and billing logic
        const bill = prepareOrder(data, getMenu());

        let tender;

        try {
            let cash = "";

            if (
                data.paymentMethod === "Cash" &&
                data.cashReceivedPaise != null
            ) {
                if (
                    !Number.isSafeInteger(
                        data.cashReceivedPaise
                    ) ||
                    data.cashReceivedPaise < 0
                ) {
                    throw new Error("Invalid cash amount");
                }

                cash = (
                    data.cashReceivedPaise / 100
                ).toFixed(2);
            }

            tender = Canteen.payment(
                bill.paymentMethod,
                cash,
                bill.grandTotal
            );

        } catch (error) {
            error.status = 400;
            error.code = "VALIDATION_ERROR";
            throw error;
        }

        const order = {
            _id: randomUUID(),
            ...bill,
            tender,
            createdAt: new Date().toISOString(),
            status: "Completed"
        };

        orders.push(order);

        return order;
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

// Serve frontend files
app.get("/", (req, res) => {
    res.sendFile(path.join(ROOT, "index.html"));
});

for (const file of [
    "index.html",
    "style.css",
    "app.js",
    "api.js",
    "billing.js"
]) {
    app.get("/" + file, (req, res) => {
        res.sendFile(path.join(ROOT, file));
    });
}

app.use(
    "/assets",
    express.static(path.join(ROOT, "assets"))
);

// Menu and inventory API
app.get("/api/v1/items", (req, res) => {
    res.json({
        success: true,
        data: getMenu()
    });
});

// Connect the order controller and routes
app.use(
    "/api/v1/orders",
    createOrderRoutes(integrationService)
);

// Temporary sales report
app.get("/api/v1/reports/sales", (req, res) => {

    const report = currentReport();

    res.json({
        success: true,
        data: {
            ...report,
            items: Canteen.menu.map(item => ({
                id: item.id,
                ...report.items.get(item.id)
            }))
        }
    });
});

// Reset temporary test data only
app.post("/api/v1/demo/reset", (req, res) => {
    orders = [];
    res.status(204).end();
});

app.use(errorHandler);

// Start local integration server
app.listen(5001, "127.0.0.1", () => {
    console.log(
        "Integration server: http://localhost:5001"
    );
});