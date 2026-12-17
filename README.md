# Tiffin Counter

Extract all files. Serve this folder with VS Code Live Server, or run `python -m http.server 3000` from the folder and open http://localhost:3000. Reuse the same browser and address to retain stock and receipts. The HTML, Bootstrap stylesheet, scripts and images are bundled. The application stores records on this browser. Cash, UPI and card selections record how the customer paid.

## Five-minute demo

1. Open **Demo controls → Load sample 1**. The preset adds 2 Veg Biryani, 2 Masala Dosa and 4 Tea with HCL10. Offers start paused in sample mode, giving ₹378.00.
2. Turn on **Automatic offers**. Two pairs save ₹30.00. The coupon saves ₹37.00, GST is ₹16.65, and the grand total is ₹349.65. Enter ₹500.00 cash. Check ₹150.35 change and place the order.
3. Load sample 2. This adds 1 Masala Dosa and 3 Tea. The subtotal is ₹90.00, HCL10 is ineligible, and GST is ₹4.50. Choose UPI and place the ₹94.50 order.
4. In **Order history**, search by token, item or payment method. Open a receipt and print it or save it as a PDF using your browser.
5. Open **Inventory** to see 8 biryanis, 7 dosas and 13 teas left. **Sales report** shows 12 items, ₹490.00 gross, ₹67.00 savings, ₹21.15 GST and ₹444.15 revenue. Download the CSV for item totals and individual receipts.

To demonstrate the original assignment, leave offers paused for both sample orders. Revenue will be ₹472.50. On a fresh installation automatic offers are active. Adding a combo turns offers on and adds one of each item to the cart. **Reset demo** asks for confirmation before deleting this app’s local sales and restoring the starting stock.

## Project files

- `billing.js` contains the menu, billing rules, tender validation and report calculations in integer paise.
- `app.js` handles DOM updates, local storage, printing and export.
- `Smart-Canteen.pptx` contains eight editable slides with presenter notes. Fill in the team names on slide 1.

## Repeat the checks

Run `node tests/test_billing.cjs` for the calculation checks. For the browser checks, use Python with Playwright and Chromium installed, then run `python tests/test_browser.py`. Set `CHROMIUM_PATH` if using a custom Chromium executable. The browser test serves bundled assets through an isolated test origin, uses native browser storage, and leaves existing counter records untouched.

## Structured source-code edition

The custom source and test files are formatted with indentation, section headings
and explanatory comments. The original features, filenames, IDs, CSS selector
order and billing rules are retained.

- `index.html`: semantic page structure and dynamic view containers.
- `style.css`: grouped styles, responsive layouts, dark theme and printing.
- `billing.js`: menu data, billing, sales aggregation and payment validation.
- `app.js`: LocalStorage, DOM rendering, event handling and receipt/CSV export.
- `tests/test_billing.cjs`: Node.js assertions.
- `tests/test_browser.py`: browser integration checks.

The bundled third-party Bootstrap stylesheet, images and slide deck are unchanged.
