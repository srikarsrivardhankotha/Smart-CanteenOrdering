const {
    prepareOrder
} = require("./services/orderService");

// Temporary database test fixtures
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

// Customer order
const orderData = {
    items: [
        { itemId: "item1", quantity: 2 },
        { itemId: "item2", quantity: 2 },
        { itemId: "item3", quantity: 4 }
    ],
    couponCode: "HCL10",
    paymentMethod: "UPI"
};

// Test valid order
try {
    const order = prepareOrder(
        orderData,
        databaseItems
    );

    console.log("Order prepared successfully");
    console.log(order);

    console.log(
        "Grand Total: Rs.",
        (order.grandTotal / 100).toFixed(2)
    );

} catch (error) {
    console.log(error.code, error.message);
}

// Test insufficient stock
try {
    prepareOrder({
        items: [
            { itemId: "item1", quantity: 15 }
        ]
    }, databaseItems);

} catch (error) {
    console.log(error.code, error.message);
}