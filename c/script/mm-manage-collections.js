import bdoc from "./bdoc.js";
import config from "/config.js";
import bsession from "./bsession.js";
import MmCollections from "./mm-collections.js";
import "./mm-prompt-modal.js";
import { showMessage } from "./mm-message-modal.js";

export default class ManageCollections extends HTMLElement {
    static session = new bsession(config.backEndUrl, config.sessionTag);

    constructor() {
        super();
        this.attachShadow({ mode: "open" });
    }

    static fetchCollections = async () => {
        return await MmCollections.fetchCollections();
    };

    connectedCallback() {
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
                bdoc.attr("href", "/c/res/mm-manage-collections.css")
            ),
            bdoc.ele(
                "div",
                bdoc.attr("style", "padding-left:2em;"),

                bdoc.ele("h2", "Manage Collections")
            ),
            bdoc.ele(
                "mm-filter-table",
                bdoc.attr("filter-properties", "subject,publisher,_projectId,note"),
                bdoc.attr(
                    "filter-display-names",
                    JSON.stringify({
                        ["_projectId"]: "Project",
                    })
                ),
                bdoc.attr(
                    "sort-properties",
                    "name,subject,publisher,Project,% Described,note"
                ),
                bdoc.attr("display-properties", "subject,publisher,note")
            ),
            bdoc.ele("mm-prompt-modal"),
            bdoc.ele("mm-create-collection-modal"),
            bdoc.ele("mm-upload-collection-modal"),
            bdoc.script("mm-filter-table.js"),
            bdoc.script("mm-create-collection-modal.js"),
            bdoc.script("mm-upload-collection-modal.js")
        );
        this.#renderCollections();
    }

    #renderCollections = async () => {
        const collections = await ManageCollections.fetchCollections();

        const editableCollections = collections.filter(
            (collection) => collection["_canUpdate"]
        );

        Promise.all([
            customElements.whenDefined("mm-filter-table"),
            customElements.whenDefined("mm-create-collection-modal"),
            customElements.whenDefined("mm-upload-collection-modal"),
        ]).then(() => {
            const filterTable =
                this.shadowRoot.querySelector("mm-filter-table");

            const createCollectionModal = this.shadowRoot.querySelector(
                "mm-create-collection-modal"
            );
            const onCreationSuccess = (variables, response) => {
                const collection = response.descriptors[0];
                MmCollections.normalizeProjectId(collection);
                collection.percentDescribed = 0; // default to 0% described
                filterTable.loadData([collection, ...editableCollections]);
            };

            createCollectionModal.onSuccess = onCreationSuccess;

            const uploadCollectionModal = this.shadowRoot.querySelector(
                "mm-upload-collection-modal"
            );

            uploadCollectionModal.onSuccess = onCreationSuccess;

            bdoc.append(
                filterTable,
                bdoc.ele(
                    "div",
                    bdoc.attr("slot", "header"),
                    bdoc.class("button-group"),
                    bdoc.ele(
                        "button",
                        bdoc.class("header-button add-entity-button2"),
                        "✐ Create New Collection",
                        bdoc.eventListener("click", () => {
                            createCollectionModal.show();
                        })
                    ),
                    bdoc.ele(
                        "button",
                        bdoc.class("header-button add-entity-button"),
                        "+ Import Collection",
                        bdoc.eventListener("click", () => {
                            uploadCollectionModal.show();
                        })
                    )
                )
            );

            const promptModal = this.shadowRoot.querySelector(
                "mm-prompt-modal"
            );

            const onLockChanged = (collection) => (
                projectId,
                locked,
                projectLocked
            ) => {
                collection._projectId = projectId;
                collection._projectLocked = projectLocked;
                collection._locked = locked;
                collection._canUpdate =
                    !(locked || projectLocked) || MmCollections.isAdmin();
                const index = editableCollections.indexOf(collection);
                if (!collection._canUpdate && index > -1) {
                    editableCollections.splice(index, 1);
                } else if (collection._canUpdate && index === -1) {
                    editableCollections.push(collection);
                }
                filterTable.loadData(editableCollections);
            };

            const editNote = async (collection) => {
                try {
                    const note = await MmCollections.editCollectionNote(
                        collection,
                        promptModal
                    );
                    if (note === null) return;
                    filterTable.loadData(editableCollections);
                } catch (error) {
                    await showMessage({
                        title: "Note Error",
                        message:
                            error?.message ||
                            "Unable to update the collection note.",
                    });
                }
            };

            const filterTableCols = (displayProperties) => ({
                name: (collection) =>
                    bdoc.ele(
                        "a",
                        bdoc.attr(
                            "href",
                            `/c/EditCollection?id=${collection.id}`
                        ),
                        collection.name
                    ),
                ...displayProperties.reduce((acc, property) => {
                    acc[property] = (item) => {
                        let currentValue = item[property];
                        if (
                            currentValue === null ||
                            currentValue === "" ||
                            currentValue === undefined
                        ) {
                            currentValue = "Null";
                        }

                        if (property === "note") {
                            return MmCollections.renderNote(item, editNote);
                        }

                        if (
                            typeof currentValue === "string" &&
                            currentValue.length > 15 &&
                            !currentValue.includes(" ")
                        ) {
                            return currentValue.slice(0, 12) + "...";
                        }
                        return currentValue;
                    };
                    return acc;
                }, {}),
                // ["Creation Date"]: (collection) => collection.datePublished,

                Project: (collection) => collection._projectId || "Null",
                ["% Described"]: (collection) => {
                    const percent = collection.percentDescribed;
                    return `${percent}%`;
                },
                Lock: (collection) =>
                    bdoc.ele(
                        "td",
                        bdoc.attr("style", "white-space: nowrap;"),
                        ...MmCollections.renderLockCell(
                            collection,
                            promptModal,
                            onLockChanged(collection)
                        )
                    ),
            });

            filterTable.generateCols = filterTableCols;
            filterTable.customSorts = {
                name: (a, b) => (a.name < b.name ? -1 : 1),
                ["% Described"]: (a, b) => {
                    return a.percentDescribed - b.percentDescribed;
                },
                Project: (a, b) => (a._projectId < b._projectId ? -1 : 1),
                note: (a, b) => {
                    const aNote = a.note || "";
                    const bNote = b.note || "";
                    return aNote.localeCompare(bNote);
                },
            };

            for (const collection of editableCollections) {
                const leafWithKeyCount = collection._leafWithKeyCount;
                const leafCount = collection._leafCount;
                if (
                    leafWithKeyCount === null ||
                    leafCount === null ||
                    leafCount === 0
                ) {
                    // default to 0% described
                    collection.percentDescribed = 0;
                    continue;
                }

                if (leafCount < 0 || leafWithKeyCount < 0) {
                    const negativeCounts = [];
                    if (leafCount < 0) {
                        negativeCounts.push(`leafCount (${leafCount})`);
                    }
                    if (leafWithKeyCount < 0) {
                        negativeCounts.push(`leafWithKeyCount (${leafWithKeyCount})`);
                    }
                    const negativeDetails = negativeCounts.join(" and ");
                    alert(
                        `Error: Collection "${collection.name}" contains invalid negative values for ${negativeDetails}.`
                    );
                    collection.percentDescribed = 0;
                    continue;
                }
                collection.percentDescribed = Math.round(
                    (leafWithKeyCount / leafCount) * 100
                );
            }

            filterTable.loadData(editableCollections);
        });
    };
}
customElements.define("mm-manage-collections", ManageCollections);
