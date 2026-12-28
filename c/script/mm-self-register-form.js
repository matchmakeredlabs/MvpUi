import { apiFetch, getApiErrorMessage } from "./api-errors.js";
import bdoc from "./bdoc.js";
import config from "/config.js";
import { enablePasswordVisibility } from "./mm-password-visibility.js";
import { enablePasswordRequirements, getPasswordError } from "./mm-password-requirements.js";
import "./mm-loading.js";

class MmSelfRegisterForm extends HTMLElement {
    constructor() {
        super();
        this.attachShadow({ mode: "open" });
    }

    connectedCallback() {
        bdoc.append(
            this.shadowRoot,
            bdoc.ele(
                "link",
                bdoc.attr("rel", "stylesheet"),
                bdoc.attr("href", "/c/res/styles.css")
            ),
            bdoc.ele(
                "form",
                bdoc.class("mmc_form auth-card auth-form"),
                bdoc.eventListener("submit", (event) => this.#register(event)),
                bdoc.ele("h2", "Create Account"),
                bdoc.ele(
                    "div",
                    bdoc.attr("id", "register_msg"),
                    bdoc.class("message"),
                    bdoc.attr("aria-live", "polite"),
                    bdoc.attr("style", "visibility: hidden;")
                ),
                this.#field("full-name", "Full Name:", "text", "name"),
                this.#field("email", "Email:", "email", "email"),
                this.#field(
                    "new-password",
                    "Password:",
                    "password",
                    "new-password"
                ),
                this.#field(
                    "confirm-password",
                    "Confirm Password:",
                    "password",
                    "new-password"
                ),

                bdoc.ele(
                    "p",
                    bdoc.class("auth-toggle"),
                    "By creating an account, you agree to our ",
                    // Add the published URLs as href attributes when available.
                    bdoc.ele("a", 
                        bdoc.attr("href", "https://docs.google.com/document/d/1XvVpTEW9hDCC5SrFmiG_TugeyvY8yZQQ"),
                        "license"),
                    " and ",
                    bdoc.ele("a", 
                        bdoc.attr("href", "https://docs.google.com/document/d/1eL1NERuOxU3_SJGWWOiZ-ryZZE2hL15T"),
                        "terms of service")
                ),
                bdoc.ele(
                    "p",
                    bdoc.class("auth-form-actions"),
                    bdoc.ele(
                        "button",
                        bdoc.attr("type", "submit"),
                        bdoc.attr("id", "register-submit"),
                        bdoc.attr("style", "cursor: pointer;"),
                        "Create account"
                    ),
                    bdoc.ele(
                        "mm-loading",
                        bdoc.attr("id", "register-loading"),
                        bdoc.attr("message", "Creating account..."),
                        bdoc.attr("hidden", ""),
                        bdoc.attr("style", "margin-left: 0.75rem;")
                    )
                ),
                bdoc.ele(
                    "p",
                    bdoc.class("auth-toggle"),
                    "Already have an account? ",
                    bdoc.ele(
                        "button",
                        bdoc.attr("type", "button"),
                        bdoc.class("link-button"),
                        bdoc.eventListener("click", () =>
                            this.dispatchEvent(
                                new CustomEvent("show-login", {
                                    bubbles: true,
                                    composed: true,
                                })
                            )
                        ),
                        "Sign in"
                    )
                )
            )
        );

        enablePasswordVisibility(this.shadowRoot);
        enablePasswordRequirements(this.shadowRoot.getElementById("new-password"));
    }

    #field(id, label, type, autocomplete) {
        return bdoc.ele(
            "p",
            bdoc.class("auth-field"),
            bdoc.ele(
                "label",
                bdoc.attr("for", id),
                label
            ),
            " ",
            bdoc.ele(
                "input",
                bdoc.attr("type", type),
                bdoc.attr("name", id),
                bdoc.attr("id", id),
                bdoc.attr("autocomplete", autocomplete),
                bdoc.attr("required", "true")
            )
        );
    }

    async #register(event) {
        event.preventDefault();

        const form = event.target;
        const formData = new FormData(form);
        const fullName =
            formData.get("full-name")?.toString().trim() ?? "";
        const email = formData.get("email")?.toString().trim() ?? "";
        const password = formData.get("new-password")?.toString() ?? "";
        const confirmPassword =
            formData.get("confirm-password")?.toString() ?? "";

        const passwordError = getPasswordError(password);
        if (passwordError) {
            this.#setMessage(passwordError, true);
            return;
        }

        if (password !== confirmPassword) {
            this.#setMessage("Passwords do not match.", true);
            return;
        }

        this.#setBusy(true);
        try {
            const response = await apiFetch(
                `${config.backEndUrl}/api/account-registrations`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        email,
                        password,
                        fullName,
                    }),
                }
            );

            if (!response.ok) {
                this.#setMessage(await this.#errorMessage(response), true);
                return;
            }

            form.reset();
            this.#setMessage(
                "Confirmation email sent. Check your spam for the email. Confirm your account before signing in."
            );
            this.dispatchEvent(
                new CustomEvent("registered", {
                    bubbles: true,
                    composed: true,
                    detail: { email, confirmationRequired: true },
                })
            );
        } catch (error) {
            this.#setMessage(await getApiErrorMessage(error, "Could not reach the server."), true);
        } finally {
            this.#setBusy(false);
        }
    }

    #setBusy(isBusy) {
        this.shadowRoot.getElementById("register-submit").disabled = isBusy;
        const loading = this.shadowRoot.getElementById("register-loading");
        if (isBusy) {
            loading.show();
        } else {
            loading.hide();
        }
    }

    #setMessage(message, isError = false) {
        const messageNode = this.shadowRoot.getElementById("register_msg");
        messageNode.textContent = message;
        messageNode.classList.toggle("error", isError);
        messageNode.style.color = isError ? "darkred" : "#5D9732";
        messageNode.style.visibility = "visible";
    }

    async #errorMessage(response) { return getApiErrorMessage(response, "Registration failed."); }
}

customElements.define("mm-self-register-form", MmSelfRegisterForm);
