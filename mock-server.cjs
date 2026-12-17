"use strict";

// Local-only mock API and static host for development; data resets on restart.
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const Canteen = require("./billing.js");

const PORT = 5000;
const HOST = "127.0.0.1";
const MAX_BODY_BYTES = 64 * 1024;
let orders = [];

const staticFiles = new Map([
    ["/", ["index.html", "text/html; charset=utf-8"]],
    ["/index.html", ["index.html", "text/html; charset=utf-8"]],
    ["/style.css", ["style.css", "text/css; charset=utf-8"]],
    ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
    ["/api.js", ["api.js", "text/javascript; charset=utf-8"]],
    ["/billing.js", ["billing.js", "text/javascript; charset=utf-8"]],
    ["/assets/bootstrap.min.css", ["assets/bootstrap.min.css", "text/css; charset=utf-8"]],
    ["/assets/biryani.jpg", ["assets/biryani.jpg", "image/jpeg"]],
    ["/assets/dosa.jpg", ["assets/dosa.jpg", "image/jpeg"]],
    ["/assets/tea.jpg", ["assets/tea.jpg", "image/jpeg"]]
]);

function sendJson(res, status, value) {
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(value));
}

function reportData() {
    const report = Canteen.report(orders);
    return {
        ...report,
        items: Canteen.menu.map(item => ({
            id: item.id,
            ...report.items.get(item.id)
        }))
    };
}

function inventoryData() {
    const report = Canteen.report(orders);
    return Canteen.menu.map(item => ({
        id: item.id,
        stock: report.items.get(item.id).stock
    }));
}

function readJson(req) {
    return new Promise((resolve, reject) => {
        let body = "";
        let size = 0;
        let tooLarge = false;

        req.on("data", chunk => {
            size += chunk.length;
            if (size > MAX_BODY_BYTES) {
                tooLarge = true;
                return;
            }
            body += chunk;
        });
        req.on("end", () => {
            if (tooLarge) {
                const error = new Error("Request body is too large.");
                error.statusCode = 413;
                reject(error);
                return;
            }
            try {
                resolve(JSON.parse(body));
            } catch {
                const error = new Error("Request body must be valid JSON.");
                error.statusCode = 400;
                reject(error);
            }
        });
        req.on("error", reject);
    });
}

function validateOrder(order) {
    if (!order || !Array.isArray(order.lines) || !order.lines.length)
        throw new Error("An order must contain at least one line.");
    if (!["", "HCL10"].includes(order.code) || !order.tender || typeof order.at !== "string")
        throw new Error("The order details are invalid.");

    const cart = {};
    for (const line of order.lines) {
        if (!line || Object.prototype.hasOwnProperty.call(cart, line.id))
            throw new Error("The order lines are invalid.");
        cart[line.id] = line.qty;
    }

    const available = Canteen.report(orders).items;
    for (const [id, quantity] of Object.entries(cart)) {
        const stock = available.get(id);
        if (!stock || quantity > stock.stock)
            throw new Error("Insufficient stock for " + (Canteen.byId.get(id)?.name || id) + ".");
    }

    const calculated = Canteen.calculate(cart, order.code, order.pairs > 0);
    const amounts = ["subtotal", "pairs", "combo", "discount", "taxable", "gst", "total"];
    if (amounts.some(key => order[key] !== calculated[key])
        || order.lines.length !== calculated.lines.length
        || calculated.lines.some((line, index) => {
            const submitted = order.lines[index];
            return submitted.id !== line.id || submitted.qty !== line.qty || submitted.amount !== line.amount;
        }))
        throw new Error("The submitted bill totals are invalid.");

    const tender = order.tender;
    if (tender.method === "Cash") {
        if (!Number.isSafeInteger(tender.received)) throw new Error("The cash tender is invalid.");
        const verified = Canteen.payment("Cash", (tender.received / 100).toFixed(2), calculated.total);
        if (tender.change !== verified.change) throw new Error("The cash change is invalid.");
    } else {
        const verified = Canteen.payment(tender.method, "", calculated.total);
        if (tender.received !== verified.received || tender.change !== verified.change)
            throw new Error("The payment details are invalid.");
    }

    if (Number.isNaN(Date.parse(order.at))) throw new Error("The order date is invalid.");
    return { ...calculated, tender, at: order.at };
}

async function handleApi(req, res, pathname) {
    if (pathname === "/api/menu" && req.method === "GET") {
        sendJson(res, 200, Canteen.menu);
        return;
    }
    if (pathname === "/api/inventory" && req.method === "GET") {
        sendJson(res, 200, inventoryData());
        return;
    }
    if (pathname === "/api/orders" && req.method === "GET") {
        sendJson(res, 200, orders);
        return;
    }
    if (pathname === "/api/reports/sales" && req.method === "GET") {
        sendJson(res, 200, reportData());
        return;
    }
    if (pathname === "/api/orders" && req.method === "POST") {
        const savedOrder = validateOrder(await readJson(req));
        orders.push(savedOrder);
        sendJson(res, 201, savedOrder);
        return;
    }
    if (pathname === "/api/demo/reset" && req.method === "POST") {
        orders = [];
        res.writeHead(204);
        res.end();
        return;
    }

    const allowedMethods = {
        "/api/menu": "GET, OPTIONS",
        "/api/inventory": "GET, OPTIONS",
        "/api/orders": "GET, POST, OPTIONS",
        "/api/reports/sales": "GET, OPTIONS",
        "/api/demo/reset": "POST, OPTIONS"
    };
    if (allowedMethods[pathname]) {
        res.setHeader("Allow", allowedMethods[pathname]);
        sendJson(res, 405, { error: "Method not allowed." });
        return;
    }
    sendJson(res, 404, { error: "API endpoint not found." });
}

function serveStatic(req, res, pathname) {
    const entry = staticFiles.get(pathname);
    if (!entry || !["GET", "HEAD"].includes(req.method)) {
        sendJson(res, entry ? 405 : 404, { error: entry ? "Method not allowed." : "Not found." });
        return;
    }

    const [relativePath, contentType] = entry;
    fs.readFile(path.join(__dirname, relativePath), (error, contents) => {
        if (error) {
            sendJson(res, 404, { error: "Static file not found." });
            return;
        }
        res.writeHead(200, { "Content-Type": contentType });
        res.end(req.method === "HEAD" ? undefined : contents);
    });
}

const server = http.createServer(async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Max-Age", "600");

    if (req.method === "OPTIONS") {
        res.writeHead(204);
        res.end();
        return;
    }

    let pathname;
    try {
        pathname = new URL(req.url, "http://" + HOST).pathname;
        if (pathname.startsWith("/api/")) {
            await handleApi(req, res, pathname);
            return;
        }
        serveStatic(req, res, pathname);
    } catch (error) {
        if (res.headersSent) {
            res.end();
            return;
        }
        sendJson(res, error.statusCode || 400, { error: error.message });
    }
});

server.listen(PORT, HOST, () => {
    console.log("Tiffin Counter mock server: http://" + HOST + ":" + PORT);
});
