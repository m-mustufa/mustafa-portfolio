(function (root) {
    "use strict";

    function whole(value, max) {
        var n = Math.floor(Number(value));
        if (!Number.isFinite(n) || n < 0) return 0;
        return Math.min(n, max);
    }

    // Cabinet Decision No. 173 of 2026.
    function calculate(input) {
        var months = Math.max(1, whole(input.months, 12));
        var implementationTotal = input.implementation
            ? Math.min(5000 + 5000 * whole(input.continued, 11), 50000)
            : 0;
        var invoiceTotal = Math.min(whole(input.invoices, 1e9) * 100, 5000) * months;
        var creditTotal = Math.min(whole(input.creditNotes, 1e9) * 100, 5000) * months;
        var noticeTotal = Math.min(whole(input.noticeDays, 31) * 250, 5000) * months;
        return {
            implementationTotal: implementationTotal,
            invoiceTotal: invoiceTotal,
            creditTotal: creditTotal,
            noticeTotal: noticeTotal,
            total: implementationTotal + invoiceTotal + creditTotal + noticeTotal
        };
    }

    if (typeof module !== "undefined" && module.exports) module.exports = { calculate: calculate };
    if (!root || !root.document) return;

    var form = root.document.querySelector("[data-penalty-form]");
    if (!form) return;
    var tracked = false;

    function render(event) {
        var data = form.elements;
        var result = calculate({
            implementation: data.implementation.value === "yes",
            continued: data.continued.value,
            invoices: data.invoices.value,
            creditNotes: data.creditNotes.value,
            noticeDays: data.noticeDays.value,
            months: data.months.value
        });
        Object.keys(result).forEach(function (key) {
            root.document.querySelector('[data-result="' + key + '"]').textContent = "AED " + result[key].toLocaleString("en-US");
        });
        var analytics = root.siteAnalytics;
        if (!tracked && event && event.isTrusted && analytics && typeof analytics.track === "function") {
            tracked = true;
            analytics.track("tool_used", { tool_name: "uae_einvoicing_penalty_calculator", tool_action: "calculate" });
        }
    }

    form.addEventListener("input", render);
    form.addEventListener("submit", function (event) { event.preventDefault(); });
    render();
})(typeof window !== "undefined" ? window : null);
