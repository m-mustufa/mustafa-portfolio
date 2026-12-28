const assert = require("assert");
const { calculate } = require("../assets/js/uae-einvoicing-penalty-calculator.js");
const { groupFor, daysLeft, status } = require("../assets/js/uae-einvoicing-deadline-checker.js");

const base = { implementation: false, continued: 0, invoices: 0, creditNotes: 0, noticeDays: 0, months: 1 };
assert.strictEqual(calculate(base).total, 0);
assert.strictEqual(calculate({ ...base, implementation: true }).total, 5000);
assert.strictEqual(calculate({ ...base, implementation: true, continued: 2 }).total, 15000);
assert.strictEqual(calculate({ ...base, implementation: true, continued: 11 }).total, 50000);
assert.strictEqual(calculate({ ...base, invoices: 10 }).invoiceTotal, 1000);
assert.strictEqual(calculate({ ...base, invoices: 80, creditNotes: 80 }).total, 10000);
assert.strictEqual(calculate({ ...base, noticeDays: 4 }).noticeTotal, 1000);
assert.strictEqual(calculate({ ...base, noticeDays: 31, months: 3 }).noticeTotal, 15000);
assert.strictEqual(calculate({ ...base, invoices: -5, months: "x" }).total, 0);

assert.strictEqual(groupFor("business", "large").live, "2027-01-01");
assert.strictEqual(groupFor("business", "small").asp, "2027-03-31");
assert.strictEqual(groupFor("government", "large").live, "2027-10-01");
assert.strictEqual(daysLeft("2027-01-01", new Date("2026-12-25T10:00:00Z")), 7);
assert.strictEqual(daysLeft("2027-01-01", new Date("2026-12-31T21:00:00Z")), 0);
assert.strictEqual(status(-1), "Date has passed");
console.log("UAE e-invoicing tool tests passed.");
