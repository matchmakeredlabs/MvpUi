import "./mm-modal.js";

export default class MmPromptModal extends HTMLElement {
    #modal;
    #input;
    #selectInput;
    #noteInput;
    #error;
    #resolve;

    constructor() {
        super();
        this.attachShadow({ mode: "open" });
    }

    connectedCallback() {
        if (this.#modal) return;

        const styles = document.createElement("link");
        styles.rel = "stylesheet";
        styles.href = "/c/res/styles.css";

        this.#modal = document.createElement("mm-modal");
        this.#modal.onHide = () => this.#settle(null);
        this.shadowRoot.append(styles, this.#modal);
    }

    ask({
        title = "Enter a value",
        message = "",
        label = "Value",
        placeholder = "",
        initialValue = "",
        confirmText = "Save",
        cancelText = "Cancel",
        expectedValue = null,
        showNoteInput = false,
        showValueInput = true,
        defaultValue = "",
        selectOptions = null,
        selectLabel = "Select",
    } = {}) {
        this.#settle(null);
        this.#input = null;
        this.#selectInput = null;
        this.#noteInput = null;

        const form = document.createElement("form");
        form.style.display = "grid";
        form.style.gap = "0.75rem";

        const heading = document.createElement("h3");
        heading.textContent = title;
        heading.style.margin = "0";
        form.append(heading);

        if (message) {
            const copy = document.createElement("p");
            copy.textContent = message;
            copy.style.margin = "0";
            form.append(copy);
        }

        if (Array.isArray(selectOptions) && selectOptions.length > 0) {
            const selectLabelEle = document.createElement("label");
            selectLabelEle.style.display = "grid";
            selectLabelEle.style.gap = "0.25rem";
            selectLabelEle.textContent = selectLabel;

            this.#selectInput = document.createElement("select");
            this.#selectInput.style.fontFamily = "inherit";
            for (const option of selectOptions) {
                const opt =
                    typeof option === "string"
                        ? { value: option, label: option }
                        : option;
                const optionEle = document.createElement("option");
                optionEle.value = opt.value;
                optionEle.textContent = opt.label ?? opt.value;
                this.#selectInput.append(optionEle);
            }
            selectLabelEle.append(this.#selectInput);
            form.append(selectLabelEle);
        } else if (showValueInput) {
            const inputLabel = document.createElement("label");
            inputLabel.style.display = "grid";
            inputLabel.style.gap = "0.25rem";
            inputLabel.textContent = label;

            this.#input = document.createElement("input");
            this.#input.type = "text";
            this.#input.value = initialValue;
            this.#input.placeholder = placeholder;
            this.#input.autocomplete = "off";
            this.#input.required = true;
            inputLabel.append(this.#input);
            form.append(inputLabel);
        }

        if (showNoteInput) {
            const noteLabel = document.createElement("label");
            noteLabel.style.display = "grid";
            noteLabel.style.gap = "0.25rem";
            noteLabel.textContent = "Note (optional)";

            this.#noteInput = document.createElement("textarea");
            this.#noteInput.value = defaultValue;
            this.#noteInput.placeholder = "Add a note...";
            this.#noteInput.rows = 3;
            this.#noteInput.style.resize = "vertical";
            this.#noteInput.style.fontFamily = "inherit";
            noteLabel.append(this.#noteInput);
            form.append(noteLabel);
        }

        this.#error = document.createElement("div");
        this.#error.style.color = "#b42318";
        this.#error.style.minHeight = "1.25rem";
        this.#error.setAttribute("role", "alert");
        form.append(this.#error);

        const actions = document.createElement("div");
        actions.style.display = "flex";
        actions.style.justifyContent = "flex-end";
        actions.style.gap = "0.5rem";

        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.className = "modal-button small-button5";
        cancel.textContent = cancelText;
        cancel.addEventListener("click", () => this.#modal.hide());

        const submit = document.createElement("button");
        submit.type = "submit";
        submit.className = "modal-button small-button5";
        submit.textContent = confirmText;
        actions.append(cancel, submit);
        form.append(actions);

        form.addEventListener("submit", (event) => {
            event.preventDefault();
            const value = this.#selectInput
                ? this.#selectInput.value
                : this.#input
                  ? this.#input.value.trim()
                  : "";
            if (this.#selectInput) {
                if (!value) {
                    this.#error.textContent = "A selection is required.";
                    return;
                }
            } else if (showValueInput) {
                if (!value) {
                    this.#error.textContent = "A value is required.";
                    this.#input.focus();
                    return;
                }
                if (expectedValue !== null && value !== expectedValue) {
                    this.#error.textContent = `Type "${expectedValue}" to confirm.`;
                    this.#input.focus();
                    return;
                }
            }

            const result = showNoteInput
                ? {
                      name: value,
                      note: this.#noteInput
                          ? this.#noteInput.value.trim()
                          : "",
                  }
                : value;
            this.#settle(result);
            this.#modal.hide();
        });

        this.#modal.replaceChildren(form);
        const result = new Promise((resolve) => {
            this.#resolve = resolve;
        });

        this.#modal.show();
        requestAnimationFrame(() =>
            (this.#input || this.#selectInput || this.#noteInput)?.focus()
        );
        return result;
    }

    #settle(value) {
        if (!this.#resolve) return;
        const resolve = this.#resolve;
        this.#resolve = null;
        resolve(value);
    }
}

customElements.define("mm-prompt-modal", MmPromptModal);
