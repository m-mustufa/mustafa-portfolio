(function (root) {
    "use strict";

    var GROUPS = {
        large: { label: "AED 50 million or more", asp: "2026-10-30", live: "2027-01-01" },
        small: { label: "Below AED 50 million", asp: "2027-03-31", live: "2027-07-01" },
        government: { label: "Government entity", asp: "2027-03-31", live: "2027-10-01" }
    };

    function groupFor(entity, revenue) {
        if (entity === "government") return GROUPS.government;
        return revenue === "small" ? GROUPS.small : GROUPS.large;
    }

    // Whole days from "now" to the date, both read as UAE (UTC+4) calendar days.
    function daysLeft(isoDate, now) {
        var today = new Date(now.getTime() + 4 * 3600000).toISOString().slice(0, 10);
        return Math.round((Date.parse(isoDate) - Date.parse(today)) / 86400000);
    }

    function status(days) {
        if (days > 1) return days + " days left";
        if (days === 1) return "1 day left";
        if (days === 0) return "Due today";
        return "Date has passed";
    }

    function format(isoDate) {
        return new Date(isoDate + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
    }

    if (typeof module !== "undefined" && module.exports) module.exports = { groupFor: groupFor, daysLeft: daysLeft, status: status };
    if (!root || !root.document) return;

    var form = root.document.querySelector("[data-deadline-form]");
    if (!form) return;
    var tracked = false;

    function set(key, text) {
        root.document.querySelector('[data-result="' + key + '"]').textContent = text;
    }

    function render(event) {
        var entity = form.elements.entity.value;
        var group = groupFor(entity, form.elements.revenue.value);
        var now = new Date();
        form.elements.revenue.disabled = entity === "government";
        root.document.querySelector("[data-deadline-group]").textContent = group.label;
        set("asp", format(group.asp));
        set("aspStatus", status(daysLeft(group.asp, now)));
        set("live", format(group.live));
        set("liveStatus", status(daysLeft(group.live, now)));
        var analytics = root.siteAnalytics;
        if (!tracked && event && event.isTrusted && analytics && typeof analytics.track === "function") {
            tracked = true;
            analytics.track("tool_used", { tool_name: "uae_einvoicing_deadline_checker", tool_action: "calculate" });
        }
    }

    form.addEventListener("change", render);
    form.addEventListener("submit", function (event) { event.preventDefault(); });
    render();
})(typeof window !== "undefined" ? window : null);
