import bdoc from "./bdoc.js";

// Match AccountValidation.ValidatePassword, which checks UTF-16 characters.
export const passwordRequirements = [
    {
        label: "8+ characters",
        message: "Password must be at least 8 characters long.",
        test: (password) => password.length >= 8,
    },
    {
        label: "Uppercase letter",
        message: "Password must contain at least one uppercase letter.",
        test: (password) => password.split("").some((character) => /\p{Lu}/u.test(character)),
    },
    {
        label: "Lowercase letter",
        message: "Password must contain at least one lowercase letter.",
        test: (password) => password.split("").some((character) => /\p{Ll}/u.test(character)),
    },
    {
        label: "Number",
        message: "Password must contain at least one digit.",
        test: (password) => password.split("").some((character) => /\p{Nd}/u.test(character)),
    },
    {
        label: "Special character",
        message: "Password must contain at least one special character.",
        test: (password) => password.split("").some((character) => !/[\p{L}\p{Nd}]/u.test(character)),
    },
];

export function getPasswordError(password) {
    if (/^\p{White_Space}|\p{White_Space}$/u.test(password)) {
        return "Password may not begin or end with whitespace.";
    }
    return passwordRequirements.find((requirement) => !requirement.test(password))?.message ?? "";
}

export function enablePasswordRequirements(input) {
    if (input.dataset.passwordRequirementsEnabled === "true") return;
    input.dataset.passwordRequirementsEnabled = "true";

    const listId = `${input.id}-requirements`;
    const rows = passwordRequirements.map((requirement) => {
        const icon = bdoc.ele("span", bdoc.attr("aria-hidden", "true"));
        const status = bdoc.ele("span", bdoc.class("password-requirement-status"));
        const item = bdoc.ele("li", icon, requirement.label, status);
        return { requirement, icon, status, item };
    });
    const summary = bdoc.ele(
        "span",
        bdoc.class("password-requirements-count"),
        bdoc.attr("role", "status"),
        bdoc.attr("aria-live", "polite"),
        bdoc.attr("aria-atomic", "true")
    );
    input.closest("p").after(
        bdoc.ele(
            "div",
            bdoc.class("password-requirements"),
            bdoc.ele(
                "div",
                bdoc.class("password-requirements-header"),
                bdoc.ele("span", bdoc.class("password-requirements-title"), "Password requirements"),
                summary
            ),
            bdoc.ele("ul", bdoc.id(listId), bdoc.attr("role", "list"), ...rows.map((row) => row.item))
        )
    );
    input.setAttribute(
        "aria-describedby",
        [input.getAttribute("aria-describedby"), listId].filter(Boolean).join(" ")
    );

    const update = () => {
        let metCount = 0;
        rows.forEach(({ requirement, icon, status, item }) => {
            const met = requirement.test(input.value);
            metCount += Number(met);
            item.classList.toggle("met", met);
            icon.textContent = met ? "✓" : "○";
            status.textContent = met ? " (met)" : " (not met)";
        });
        const message = `${metCount} of ${rows.length} met`;
        if (summary.textContent !== message) summary.textContent = message;
    };
    input.addEventListener("input", update);
    input.addEventListener("change", update);
    input.form.addEventListener("reset", () => queueMicrotask(update));
    update();
}
