import bdoc from "./bdoc.js";
import bsession from "./bsession.js";
import MmCreateElementForm from "./mm-create-element-form.js";
import MmProjects from "./mm-projects.js";
import config from "/config.js";

export default class MmUploadCollectionForm extends HTMLElement {
    static session = new bsession(config.backEndUrl, config.sessionTag);

    #parentElement;

    #formGroupsContainer;

    #isSubmitting = false;

    #projectLoadId = 0;

    attributeChangedCallback(name, oldValue, newValue) {
        if (name === "parent-element") {
            this.#parentElement = JSON.parse(newValue);
            this.#renderFormGroups();
        }
    }

    constructor() {
        super();
        this.attachShadow({ mode: "open" });
    }

    static elementTypes = [
        { value: "lr", label: "Learning Resource" },
        { value: "cs", label: "Competency Statement" },
        { value: "c", label: "Curriculum" },
        { value: "o", label: "Other" },
    ];

    static details = [
        {
            label: "URL",
            id: "url",
        },
        {
            label: "Subject",
            id: "subject",
        },
        {
            label: "Identifier",
            id: "identifier",
        },
        {
            label: "Educational Level",
            id: "educationalLevel",
        },
        {
            label: "Creator",
            id: "creator",
        },
        {
            label: "Date Published",
            id: "datePublished",
        },
        {
            label: "Repository Date",
            id: "sdDatePublished",
        },
    ];

    onSettled = () => {};

    #submitUploadCollection = async (event) => {
        event.preventDefault();

        if (this.#isSubmitting) {
            return;
        }

        if (!event.target.checkValidity()) {
            event.target.reportValidity();
            return;
        }

        this.#isSubmitting = true;

        const formData = new FormData(event.target);

        const projectId = formData.get("project");
        const file = formData.get("file");
        const fileType = file.name.split(".").pop().toLowerCase();
        const fileTypeToMIMEType = {
            json: "application/json",
            csv: "text/csv",
        };

        const variables = {
            projectId,
            file,
            fileType,
        };

        try {
            const response = await MmCreateElementForm.createElement(
                file,
                projectId,
                fileTypeToMIMEType[fileType]
            );

            await this.onSettled(variables, response);
        } finally {
            this.#isSubmitting = false;
        }
    };

    getInnerForm = () => {
        return this.shadowRoot.querySelector("form");
    };

    submit = () => {
        this.getInnerForm().dispatchEvent(
            new Event("submit", { cancelable: true })
        );
    };

    reset = () => {
        this.getInnerForm().reset();
        this.shadowRoot.getElementById("file-name").textContent =
            "File format must be JSON or CSV";
    };

    loadProjects = async () => {
        const loadId = ++this.#projectLoadId;
        const projectSelect = this.shadowRoot.getElementById("project");
        const placeholder = bdoc.ele(
            "option",
            bdoc.attr("value", ""),
            bdoc.attr("disabled", "true"),
            bdoc.attr("selected", "true"),
            "Loading projects..."
        );
        projectSelect.replaceChildren(placeholder);

        try {
            const projects = (await MmProjects.fetchProjects()).filter(
                (project) => project._canWriteDescriptors
            );
            if (loadId !== this.#projectLoadId) return;

            placeholder.textContent = projects.length
                ? "Select a project"
                : "No projects available for import";
            projects.forEach((project) => {
                bdoc.append(
                    projectSelect,
                    bdoc.ele(
                        "option",
                        bdoc.attr("value", project.id),
                        project.name || project.id
                    )
                );
            });
        } catch (error) {
            if (loadId !== this.#projectLoadId) return;
            placeholder.textContent =
                "Unable to load projects. Reopen to retry.";
        }
    };

    #renderFormGroups = () => {
        this.#formGroupsContainer.innerHTML = "";

        bdoc.append(
            this.#formGroupsContainer,
            bdoc.ele(
                "div",
                bdoc.class("file-upload-container"),
                bdoc.ele(
                    "label",
                    bdoc.attr("for", "file"),
                    bdoc.class("file-button"),
                    bdoc.id("file-button"),
                    "Choose File"
                ),
                bdoc.ele(
                    "p",
                    bdoc.attr("id", "file-name"),
                    "File format must be JSON or CSV"
                ),

                bdoc.attr("style", "flex: 2"),
                bdoc.ele(
                    "input",
                    bdoc.attr("type", "file"),
                    bdoc.attr("id", "file"),
                    bdoc.attr("name", "file"),
                    bdoc.attr("accept", ".json,.csv"),
                    bdoc.attr("required", "true"),
                    bdoc.eventListener("change", ({ target }) => {
                        const file = target.files[0];
                        const fileNameDisplay =
                            this.shadowRoot.getElementById("file-name");
                        fileNameDisplay.textContent =
                            "File format must be JSON or CSV";
                        if (!file) return;

                        const fileType = file.name.split(".").pop().toLowerCase();
                        if (fileType !== "json" && fileType !== "csv") {
                            alert("Please select a JSON or CSV file.");
                            target.value = "";
                            return;
                        }
                        fileNameDisplay.textContent = file.name;
                    })
                )
            ),
            bdoc.ele(
                "div",
                bdoc.class("form-group"),
                bdoc.ele(
                    "label",
                    bdoc.attr("for", "project"),
                    "Project",
                    bdoc.ele("span", bdoc.class("mmc_form_required"), " *")
                ),
                bdoc.attr("style", "flex: 1"),
                bdoc.ele(
                    "select",
                    bdoc.attr("id", "project"),
                    bdoc.attr("name", "project"),
                    bdoc.attr("required", "true")
                )
            )
        );

        this.loadProjects();
    };

    connectedCallback() {
        this.#formGroupsContainer = bdoc.ele(
            "div",
            bdoc.class("form-groups-container"),
            bdoc.attr("style", "margin-bottom: 15px")
        );

        bdoc.append(
            this.shadowRoot,
            bdoc.ele(
                "link",
                bdoc.attr("rel", "stylesheet"),
                bdoc.attr("href", "/c/res/styles.css")
            ),
            bdoc.ele(
                "link",
                bdoc.attr("rel", "stylesheet"),
                bdoc.attr("href", "/c/res/mm-form.css")
            ),
            bdoc.ele(
                "form",
                bdoc.class("form"),
                bdoc.eventListener("submit", this.#submitUploadCollection),
                bdoc.id("upload-collection-form"),
                this.#formGroupsContainer,
                bdoc.ele("slot", bdoc.attr("name", "form-footer"))
            )
        );

        this.#renderFormGroups();
    }
}

customElements.define("mm-upload-collection-form", MmUploadCollectionForm);
