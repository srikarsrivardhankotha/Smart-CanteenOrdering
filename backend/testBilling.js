const {
    calculateBill
} = require("./services/billingService");

const items = [
    {
        name: "Veg Biryani",
        pricePaise: 12000,
        quantity: 2
    },
    {
        name: "Masala Dosa",
        pricePaise: 6000,
        quantity: 2
    },
    {
        name: "Tea",
        pricePaise: 1000,
        quantity: 4
    }
];

const result = calculateBill(items, "HCL10");

console.log("Billing Result:");
console.log(result);

console.log(
    "Grand Total: Rs.",
    (result.grandTotal / 100).toFixed(2)
);