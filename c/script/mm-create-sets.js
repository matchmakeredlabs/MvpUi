import bdoc from "./bdoc.js";
import config from "/config.js";
import bsession from "./bsession.js";
import MmCollections from "./mm-collections.js";
import "./mm-prompt-modal.js";
import { showMessage } from "./mm-message-modal.js";

export default class MmCreateSets extends HTMLElement {
    static session = new bsession(config.backEndUrl, config.sessionTag);

    selectedCollectionIds = [];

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
                "link",
                bdoc.attr("rel", "stylesheet"),
                bdoc.attr("href", "/c/res/mm-create-sets.css")
            ),
            bdoc.ele(
                "div",
                bdoc.attr("style", "padding-left:2em;"),
                bdoc.class("create-sets-header"),

                bdoc.ele("h2", "Create Custom Set from Collection")
            ),
            bdoc.ele(
                "mm-filter-table",
                bdoc.attr("style", "height: 90%"),
                bdoc.attr("filter-properties", "subject,publisher,_projectId,note"),
                bdoc.attr(
                    "filter-display-names",
                    JSON.stringify({
                        ["_projectId"]: "Project",
                    })
                ),
                bdoc.attr("first-col-width", "16px"),
                bdoc.attr(
                    "sort-properties",
                    "Name,Subject,Publisher,Project,% Described,Note"
                ),
                bdoc.attr("display-properties", "subject,publisher,note")
            ),
            bdoc.ele("mm-prompt-modal"),
            bdoc.ele(
                "script",
                bdoc.attr("type", "module"),
                bdoc.attr("src", "/c/script/mm-filter-table.js")
            )
        );
        this.#renderCollections();
    }

    #disableCheckboxes = (clickedCheckbox, root) => {
        const checkboxes = root.querySelectorAll(".collection-checkbox");

        checkboxes.forEach((checkbox) => {
            if (checkbox !== clickedCheckbox) {
                checkbox.disabled = clickedCheckbox.checked;
            }
        });
    };

    #renderCollections = async () => {
        const collections = await MmCollections.fetchCollections();
        for (const collection of collections) {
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

        customElements.whenDefined("mm-filter-table").then(() => {
            const filterTable =
                this.shadowRoot.querySelector("mm-filter-table");

            filterTable.addCustomStylesheets(["/c/res/mm-create-sets.css"]);

            filterTable.customColStyles = {
                select:
                    "width: 16px; min-width: 16px; max-width: 16px; padding: 0; text-align: center; overflow: hidden; font-size: 0; box-sizing: border-box;",
            };

            const createSetButton = bdoc.ele(
                "button",
                bdoc.id("create-set-button"),
                bdoc.attr("disabled", "true"),
                "Create Custom Set →",
                bdoc.eventListener("click", () => {
                    if (this.selectedCollectionIds.length === 0) {
                        alert(
                            "Error: You must select a collection to create a custom set."
                        );
                        return;
                    }
                    const selectedCollectionId = this.selectedCollectionIds[0];
                    window.location.href = `./SelectSubset?id=${selectedCollectionId}`;
                })
            );

            filterTable.addCustomHeaderElements([createSetButton]);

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
                filterTable.loadData(collections);
            };

            const editNote = async (collection) => {
                try {
                    const note = await MmCollections.editCollectionNote(
                        collection,
                        promptModal
                    );
                    if (note === null) return;
                    filterTable.loadData(collections);
                } catch (error) {
                    await showMessage({
                        title: "Note Error",
                        message:
                            error?.message ||
                            "Unable to update the collection note.",
                    });
                }
            };

            filterTable.generateCols = (displayProperties) => ({
                select: (collection, root) =>
                    bdoc.ele(
                        "td",
                        bdoc.attr(
                            "style",
                            "width: 16px; min-width: 16px; max-width: 16px; text-align: center; padding: 0; box-sizing: border-box;"
                        ),
                        bdoc.ele(
                            "input",
                            bdoc.attr("type", "checkbox"),
                            bdoc.class("collection-checkbox"),
                            bdoc.attr("style", "cursor: pointer; padding: 0; margin: 0;"),

                            bdoc.eventListener("change", (e) => {
                                if (e.target.checked) {
                                    this.selectedCollectionIds = [
                                        collection.id,
                                    ];
                                    // this.selectedCollectionIds.push(
                                    //     collection.id
                                    // );
                                } else {
                                    this.selectedCollectionIds = [];
                                    // this.selectedCollectionIds.filter(
                                    //     (id) => id !== collection.id
                                    // );
                                }
                                createSetButton.disabled =
                                    this.selectedCollectionIds.length === 0;

                                this.#disableCheckboxes(e.target, root);
                            })
                        )
                    ),
                name: (collection) =>
                    bdoc.ele(
                        "a",
                        bdoc.attr("href", `Browse?id=${collection.id}`),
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
                            return MmCollections.renderNote(
                                item,
                                item._canUpdate !== false ? editNote : null
                            );
                        }

                        if (currentValue.length > 15 && !currentValue.includes(" ")) {
                            return currentValue.slice(0, 12) + "...";
                        }
                        return currentValue;
                    };
                    return acc;
                }, {}),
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

            const sortPotentiallyNull = (attr) => (a, b) => {
                const aValue = a[attr] || "Null";
                const bValue = b[attr] || "Null";
                if (aValue === bValue) {
                    return 0;
                }
                return aValue.localeCompare(bValue);
            };

            filterTable.customSorts = {
                Select: (a, b) => {
                    const aSelected = this.selectedCollectionIds.includes(a.id) ? 1 : 0;
                    const bSelected = this.selectedCollectionIds.includes(b.id) ? 1 : 0;
                    return bSelected - aSelected;
                },
                ["Name"]: sortPotentiallyNull("name"),
                ["Subject"]: sortPotentiallyNull("subject"),
                ["Publisher"]: sortPotentiallyNull("publisher"),
                Project: (a, b) => (a._projectId < b._projectId ? -1 : 1),
                ["% Described"]: (a, b) => {
                    return a.percentDescribed - b.percentDescribed;
                },
                ["Note"]: (a, b) => {
                    const aNote = a.note || "";
                    const bNote = b.note || "";
                    return aNote.localeCompare(bNote);
                },
            };

            filterTable.generateFilterOptions = (_displayElements, filters, selectedOptions, root) => {
                collections.forEach((collection) => {
                    filters.forEach((filter) => {
                        if (!(filter in collection)) {
                            const currentValue = "Null";
                            if (!(currentValue in selectedOptions[filter])) {
                                selectedOptions[filter][currentValue] = false;
                                bdoc.append(
                                    root.getElementById(`${filter}-dropdown`),
                                    bdoc.ele(
                                        "option",
                                        currentValue,
                                        bdoc.attr("value", currentValue)
                                    )
                                );
                            }
                        } else {
                            // Handle note field as a string, other fields as Sets
                            if (filter === "note") {
                                const currentValue = collection[filter];
                                if (
                                    currentValue === null ||
                                    currentValue === "" ||
                                    currentValue === undefined
                                ) {
                                    const nullValue = "Null";
                                    if (!(nullValue in selectedOptions[filter])) {
                                        selectedOptions[filter][nullValue] = false;
                                        bdoc.append(
                                            root.getElementById(`${filter}-dropdown`),
                                            bdoc.ele(
                                                "option",
                                                nullValue,
                                                bdoc.attr("value", nullValue)
                                            )
                                        );
                                    }
                                } else if (!(currentValue in selectedOptions[filter])) {
                                    selectedOptions[filter][currentValue] = false;
                                    bdoc.append(
                                        root.getElementById(`${filter}-dropdown`),
                                        bdoc.ele(
                                            "option",
                                            currentValue,
                                            bdoc.attr("value", currentValue)
                                        )
                                    );
                                }
                            } else {
                                const currentValue = collection[filter];
                                if (
                                    currentValue === null ||
                                    currentValue === "" ||
                                    currentValue === undefined
                                ) {
                                    const nullValue = "Null";
                                    if (!(nullValue in selectedOptions[filter])) {
                                        selectedOptions[filter][nullValue] = false;
                                        bdoc.append(
                                            root.getElementById(`${filter}-dropdown`),
                                            bdoc.ele(
                                                "option",
                                                nullValue,
                                                bdoc.attr("value", nullValue)
                                            )
                                        );
                                    }
                                } else if (!(currentValue in selectedOptions[filter])) {
                                    selectedOptions[filter][currentValue] = false;
                                    bdoc.append(
                                        root.getElementById(`${filter}-dropdown`),
                                        bdoc.ele(
                                            "option",
                                            currentValue,
                                            bdoc.attr("value", currentValue)
                                        )
                                    );
                                }
                            }
                        }
                    });
                });
            };

            filterTable.dataFilteredByFilterOptions = (filteredBySearch, filters) =>
                filteredBySearch
                    .filter((item) =>
                        Object.keys(filters).every((filter) =>
                            Object.keys(filters[filter]).some(
                                (selected) => filters[filter][selected]
                            )
                                ? Object.keys(filters[filter]).some((selected) =>
                                    filters[filter][selected]
                                        ? filter === "note"
                                            ? (item[filter] === selected) ||
                                              (selected === "Null" &&
                                                  (item[filter] === undefined ||
                                                      item[filter] === null ||
                                                      item[filter] === ""))
                                            : (item[filter] === selected) ||
                                              (selected === "Null" &&
                                                  (item[filter] === undefined ||
                                                      item[filter] === null ||
                                                      item[filter] === ""))
                                        : false
                                )
                                : true
                        )
                    );

            filterTable.loadData(collections);
        });
    };
}
customElements.define("mm-create-sets", MmCreateSets);
