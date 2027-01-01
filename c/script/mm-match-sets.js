import bdoc from "./bdoc.js";
import config from "/config.js";
import bsession from "./bsession.js";
import MmViewCustomSets from "./mm-view-custom-sets.js";
import MmCollections from "./mm-collections.js";
import "./mm-loading.js";
import "./mm-prompt-modal.js";
import { showMessage } from "./mm-message-modal.js";

class MmMatchSets extends HTMLElement {
    static session = new bsession(config.backEndUrl, config.sessionTag);

    #customSetsData = {};
    #collections = [];

    #sets = {
        anchored: {
            ["custom-set"]: [],
            ["collections"]: [],
        },
        responding: {
            ["custom-set"]: [],
            ["collections"]: [],
        },
    };
    constructor() {
        super();
        this.attachShadow({ mode: "open" });
    }

    loadingElement;

    connectedCallback() {
        this.loadingElement = bdoc.ele(
            "mm-loading",
            bdoc.attr("message", "Loading match sets..."),
            bdoc.attr("style", "display: flex; margin: 2em auto;")
        );

        const customSetsContainer = bdoc.ele(
            "div",
            bdoc.class("dropdown-table-container"),
            bdoc.id("custom-sets-filter-table-container")
            // bdoc.ele(
            //     "mm-filter-table",
            //     bdoc.id("custom-sets-table"),
            //     bdoc.attr("filter-properties", "subject,creator"),
            //     bdoc.attr("sort-properties", "subject,creator"),
            //     bdoc.attr("display-properties", "subject,creator")
            // )
        );

        const collectionsContainer = bdoc.ele(
            "div",
            bdoc.class("dropdown-table-container"),
            bdoc.id("collections-filter-table-container")
            // bdoc.ele(
            //     "mm-filter-table",
            //     bdoc.id("collections-table"),
            //     bdoc.attr("filter-properties", "subject,publisher"),
            //     bdoc.attr("sort-properties", "subject,publisher"),
            //     bdoc.attr("display-properties", "subject,publisher")
            // )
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
                bdoc.attr("href", "/c/res/mm-match-sets.css")
            ),
            bdoc.ele(
                "div",
                bdoc.class("match-sets-header"),
                bdoc.ele(
                    "h2",
                    "Match Sets",
                    bdoc.attr("style", "width: 365px")
                ),
                bdoc.ele(
                    "div",
                    bdoc.class("header-button-group"),
                    bdoc.ele(
                        "button",
                        bdoc.class("header-button reset"),
                        "Clear",
                        bdoc.eventListener("click", () => {
                            localStorage.removeItem(
                                "currentGenerateMatchesWorkflow"
                            );
                            for (const setCategory in this.#sets) {
                                for (const setType in this.#sets[setCategory]) {
                                    for (const set of this.#sets[setCategory][
                                        setType
                                    ]) {
                                        const identifierType =
                                            setType === "custom-set"
                                                ? "name"
                                                : "id";
                                        this.#removeSet(
                                            set[identifierType],
                                            setCategory,
                                            setType
                                        );
                                    }
                                }
                            }
                            customElements
                                .whenDefined("mm-filter-table")
                                .then(async () => {
                                    const tables =
                                        this.shadowRoot.querySelectorAll(
                                            "mm-filter-table"
                                        );

                                    for (const table of tables) {
                                        const tableRoot =
                                            await table.getInnerTableRoot();

                                        const inputs =
                                            tableRoot.querySelectorAll("input");
                                        for (const input of inputs) {
                                            input.checked = false;
                                        }
                                    }
                                });
                        })
                    ),
                    bdoc.ele(
                        "button",
                        bdoc.class("header-button match-profile"),
                        "Match Profile"
                    ),
                    bdoc.ele(
                        "button",
                        bdoc.class("header-button generate-matches"),
                        "Generate Matches →",
                        bdoc.eventListener(
                            "click",
                            this.#onClickGenerateMatches
                        )
                    )
                )
            ),

            bdoc.ele(
                "div",
                bdoc.class("both-chosen-sets-container"),
                bdoc.ele(
                    "div",
                    bdoc.class("chosen-sets-container"),
                    bdoc.ele("h3", "Anchored"),
                    bdoc.ele(
                        "div",
                        bdoc.class("chosen-sets anchored"),
                        bdoc.id("anchored-sets"),
                        bdoc.ele(
                            "h4",
                            bdoc.id("anchored-sets-start-text"),
                            'Click "Anchored" to add sets'
                        )
                    )
                ),
                bdoc.ele(
                    "div",
                    bdoc.class("chosen-sets-container"),
                    bdoc.ele("h3", "Responding"),
                    bdoc.ele(
                        "div",
                        bdoc.class("chosen-sets responding"),
                        bdoc.id("responding-sets"),
                        bdoc.ele(
                            "h4",
                            bdoc.id("responding-sets-start-text"),
                            'Click "Responding" to add sets'
                        )
                    )
                )
            ),

            this.loadingElement,

            bdoc.ele(
                "div",
                bdoc.class("dropdown-container"),
                bdoc.attr("style", "display: none;"),
                bdoc.id("custom-sets-container"),
                bdoc.ele(
                    "div",
                    bdoc.class("dropdown-button-container"),
                    bdoc.ele(
                        "button",
                        bdoc.class("dropdown-button"),
                        bdoc.ele(
                            "span",
                            bdoc.class("chevron"),
                            bdoc.id("custom-sets-chevron")
                        ),
                        bdoc.ele("h2", "Custom Sets")
                    ),
                    bdoc.eventListener("click", () => {
                        customSetsContainer.classList.toggle("show");
                        this.shadowRoot
                            .getElementById("custom-sets-container")
                            .classList.toggle("show");
                        this.shadowRoot
                            .getElementById("custom-sets-chevron")
                            .classList.toggle("down");
                    })
                ),
                customSetsContainer
            ),

            bdoc.ele(
                "div",
                bdoc.class("dropdown-container"),
                bdoc.attr("style", "display: none;"),
                bdoc.id("collections-container"),
                bdoc.ele(
                    "div",
                    bdoc.class("dropdown-button-container"),
                    bdoc.ele(
                        "button",
                        bdoc.class("dropdown-button"),
                        bdoc.ele(
                            "span",
                            bdoc.class("chevron"),
                            bdoc.id("collections-chevron")
                        ),
                        bdoc.ele("h2", "Collections")
                    ),
                    bdoc.eventListener("click", () => {
                        collectionsContainer.classList.toggle("show");
                        this.shadowRoot
                            .getElementById("collections-container")
                            .classList.toggle("show");
                        this.shadowRoot
                            .getElementById("collections-chevron")
                            .classList.toggle("down");
                    })
                ),
                collectionsContainer
            ),

            bdoc.ele(
                "script",
                bdoc.attr("type", "module"),
                bdoc.attr("src", "/c/script/mm-filter-table.js")
            ),
            bdoc.ele(
                "script",
                bdoc.attr("type", "module"),
                bdoc.attr("src", "/c/script/mm-match-profile-modal.js")
            ),
            bdoc.ele("mm-prompt-modal")
        );

        this.#fetchData();
    }

    #onClickGenerateMatches = () => {
        for (const setCategory in this.#sets) {
            if (
                !Object.keys(this.#sets[setCategory]).some(
                    (setType) => this.#sets[setCategory][setType].length > 0
                )
            ) {
                alert(
                    "Need both anchored and responding sets to generate matches"
                );
                return;
            }
        }
        this.#storeSets();
        window.location.href = "/c/GenerateMatches";
    };

    #storeSets = () => {
        const setIds = {
            anchored: {
                collections: this.#sets.anchored.collections.map(
                    (collection) => collection.id
                ),
                ["custom-set"]: this.#sets.anchored["custom-set"].map(
                    (customSet) => customSet.name
                ),
            },
            responding: {
                collections: this.#sets.responding.collections.map(
                    (collection) => collection.id
                ),
                ["custom-set"]: this.#sets.responding["custom-set"].map(
                    (customSet) => customSet.name
                ),
            },
        };
        localStorage.setItem(
            "currentGenerateMatchesWorkflow",
            JSON.stringify(setIds)
        );
    };

    #removeSet = (setIdentifier, setCategory, setType) => {
        const container = this.shadowRoot.getElementById(`${setCategory}-sets`);
        container.removeChild(
            this.shadowRoot.getElementById(
                `${setCategory}-set-${setIdentifier}`
            )
        );

        const identifierType = setType === "custom-set" ? "name" : "id";

        const otherSetType =
            setType === "custom-set" ? "collections" : "custom-set";

        this.#sets[setCategory][setType] = this.#sets[setCategory][
            setType
        ].filter((set) => set[identifierType] !== setIdentifier);

        if (
            this.#sets[setCategory][setType].length === 0 &&
            this.#sets[setCategory][otherSetType].length === 0
        ) {
            this.shadowRoot.getElementById(
                `${setCategory}-sets-start-text`
            ).style.display = "block";
        }
    };

    #fetchData = async () => {
        this.#collections = await MmCollections.fetchCollections();

        this.#customSetsData = await MmViewCustomSets.resolveCustomSets(
            await MmViewCustomSets.fetchCustomSets()
        );

        let summarizedCustomSets, displayCustomSets;
        if (this.#customSetsData) {
            [summarizedCustomSets, displayCustomSets] =
                MmViewCustomSets.generateSummarizedAndDisplayCustomSets(
                    this.#customSetsData
                );
        }

        this.loadingElement.hide();

        this.shadowRoot
            .querySelectorAll(".dropdown-container")
            .forEach((container) => {
                container.style.display = "";
            });

        const addSetElement = (set, setCategory, setType, tableRoot) => {
            const container = this.shadowRoot.getElementById(
                `${setCategory}-sets`
            );

            const identifierType = setType === "custom-set" ? "name" : "id";
            const setElement = bdoc.ele(
                "div",
                bdoc.class("chosen-set"),
                bdoc.id(`${setCategory}-set-${set[identifierType]}`),
                set.name
            );
            const closeButton = bdoc.ele(
                "span",
                bdoc.class("close"),
                bdoc.eventListener("click", () => {
                    this.#removeSet(set[identifierType], setCategory, setType);

                    this.#storeSets();
                    tableRoot.getElementById(
                        `${setCategory}-${setType}-${set[identifierType]}-checkbox`
                    ).checked = false;
                })
            );

            closeButton.innerHTML = "&times;";

            bdoc.append(setElement, closeButton);
            bdoc.append(container, setElement);
        };

        const addSet = (set, setCategory, setType, tableRoot) => {
            const identifierType = setType === "custom-set" ? "name" : "id";
            const otherCategory =
                setCategory === "anchored" ? "responding" : "anchored";
            const otherSetType =
                setType === "custom-set" ? "collections" : "custom-set";

            if (
                this.#sets[setCategory][setType].length === 0 &&
                this.#sets[setCategory][otherSetType].length === 0
            ) {
                this.shadowRoot.getElementById(
                    `${setCategory}-sets-start-text`
                ).style.display = "none";
            }

            this.#sets[setCategory][setType].push(set);

            if (this.#sets[setCategory][otherSetType].length > 0) {
            }

            if (
                this.#sets[otherCategory][setType].some(
                    (otherSet) =>
                        otherSet[identifierType] === set[identifierType]
                )
            ) {
                tableRoot.getElementById(
                    `${otherCategory}-${setType}-${set[identifierType]}-checkbox`
                ).checked = false;
                this.#removeSet(set[identifierType], otherCategory, setType);
            }

            addSetElement(set, setCategory, setType, tableRoot);
        };

        const generateCheckbox = (set, setCategory, setType, tableRoot) => {
            const identifierType = setType === "custom-set" ? "name" : "id";

            return bdoc.ele(
                "td",
                bdoc.attr("style", "text-align: center"),
                bdoc.ele(
                    "input",
                    bdoc.attr("type", "checkbox"),
                    bdoc.attr("style", "cursor: pointer"),
                    bdoc.id(
                        `${setCategory}-${setType}-${set[identifierType]}-checkbox`
                    ),
                    bdoc.eventListener("change", ({ target }) => {
                        if (target.checked) {
                            addSet(set, setCategory, setType, tableRoot);
                            this.#storeSets();
                        } else {
                            this.#removeSet(
                                set[identifierType],
                                setCategory,
                                setType
                            );
                            this.#storeSets();
                        }
                    })
                )
            );
        };

        const loadSavedSets = (setType, tableRoot, checkboxOnly) => {
            const savedSetIds = JSON.parse(
                localStorage.getItem("currentGenerateMatchesWorkflow")
            );
            if (savedSetIds) {
                for (const setCategory in savedSetIds) {
                    for (const setIdentifier of savedSetIds[setCategory][
                        setType
                    ]) {
                        const set =
                            setType === "custom-set"
                                ? displayCustomSets[setIdentifier]
                                : this.#collections.find(
                                      (collection) =>
                                          collection.id === setIdentifier
                                  );

                        const checkbox = tableRoot.getElementById(
                            `${setCategory}-${setType}-${setIdentifier}-checkbox`
                        );
                        // checkbox may not be present due to filters
                        if (checkbox) {
                            checkbox.checked = true;
                        }

                        if (!checkboxOnly) {
                            addSet(set, setCategory, setType, tableRoot);
                        }
                    }
                }
            }
        };

        const promptModal = this.shadowRoot.querySelector("mm-prompt-modal");

        const collectionsFilterTableContainer = this.shadowRoot.getElementById(
            "collections-filter-table-container"
        );

        customElements.whenDefined("mm-filter-table").then(() => {
            if (this.#collections) {
                const collectionsTable = bdoc.ele(
                    "mm-filter-table",
                    bdoc.id("collections-table"),
                    bdoc.attr("filter-properties", "subject,publisher,_projectId,note"),
                    bdoc.attr(
                        "filter-display-names",
                        JSON.stringify({
                            ["_projectId"]: "Project",
                        })
                    ),
                    bdoc.attr(
                        "sort-properties",
                        "Anchored,Responding,name,subject,publisher,Project,Described"
                    ),
                    bdoc.attr("display-properties", "subject,publisher")
                );

                bdoc.append(collectionsFilterTableContainer, collectionsTable);

                const onCollectionLockChanged = (collection) => (
                    projectId,
                    locked,
                    projectLocked
                ) => {
                    collection._projectId = projectId;
                    collection._projectLocked = projectLocked;
                    collection._locked = locked;
                    collection._canUpdate =
                        !(locked || projectLocked) || MmCollections.isAdmin();
                    collectionsTable.loadData(this.#collections);
                };

                // to change table height to prevent scrolling
                collectionsTable.addCustomStylesheets(
                    "/c/res/mm-match-sets.css"
                );

                for (const collection of this.#collections) {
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

                collectionsTable.generateCols = (displayProperties) => ({
                    ["Anchored"]: (collection, root) =>
                        generateCheckbox(
                            collection,
                            "anchored",
                            "collections",
                            root
                        ),
                    ["Responding"]: (collection, root) =>
                        generateCheckbox(
                            collection,
                            "responding",
                            "collections",
                            root
                        ),
                    name: (collection) =>
                        MmCollections.renderNoteTooltip(
                            collection,
                            bdoc.ele(
                                "a",
                                bdoc.attr("href", `Browse?id=${collection.id}`),
                                collection.name
                            )
                        ),
                    ...displayProperties.reduce((acc, property) => {
                        acc[property] = (collection) => {
                            let currentValue = collection[property];
                            if (
                                currentValue === null ||
                                currentValue === "" ||
                                currentValue === undefined
                            ) {
                                currentValue = "Null";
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
                    ["Project"]: (collection) => {
                        const project = collection._projectId || "Null";

                        if (project.length > 15 && !project.includes(" ")) {
                            return project.slice(0, 12) + "...";
                        }
                        return project; },
                    ["Described"]: (collection) =>
                        bdoc.ele(
                            "td",
                            `${collection.percentDescribed}%`
                        ),
                    Lock: (collection) =>
                        bdoc.ele(
                            "td",
                            bdoc.attr("style", "white-space: nowrap;"),
                            ...MmCollections.renderLockCell(
                                collection,
                                promptModal,
                                onCollectionLockChanged(collection)
                            )
                        ),
                });

                collectionsTable.customColStyles = {
                    ["Described"]: "width: 1%",
                    ["Responding"]: "width: 40px; text-align: center; padding: 0;",
                    ["Anchored"]: "width: 40px; text-align: center; padding: 0;",
                };

                collectionsTable.generateFilterOptions = (_displayElements, filters, selectedOptions, root) => {
                    this.#collections.forEach((collection) => {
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

                collectionsTable.dataFilteredByFilterOptions = (filteredBySearch, filters) =>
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

                collectionsTable.customSorts = {
                    ["Anchored"]: (a, b) => {
                        return this.#sets.anchored.collections.find(
                            (collection) => collection.id === a.id
                        )
                            ? 1
                            : -1;
                    },
                    ["Responding"]: (a, b) => {
                        return this.#sets.responding.collections.find(
                            (collection) => collection.id === a.id
                        )
                            ? 1
                            : -1;
                    },
                    name: (a, b) => {
                        return a.name > b.name ? 1 : -1;
                    },
                    subject: (a, b) => {
                        if (!a.subject) {
                            return 1;
                        }
                        if (!b.subject) {
                            return -1;
                        }
                        return a.subject > b.subject ? 1 : -1;
                    },
                    publisher: (a, b) => {
                        if (!a.publisher) {
                            return 1;
                        }
                        if (!b.publisher) {
                            return -1;
                        }
                        return a.publisher > b.publisher ? 1 : -1;
                    },
                    ["Described"]: (a, b) => {
                        return a.percentDescribed - b.percentDescribed;
                    },
                    ["Project"]: (a, b) => {
                        return a._projectId < b._projectId ? -1 : 1;
                    },
                };

                collectionsTable.loadData(this.#collections);

                // ensures that saved sets are loaded after table is loaded
                setTimeout(async () => {
                    const innerTableRoot =
                        await collectionsTable.getInnerTableRoot();

                    const innerTable = await collectionsTable.getInnerTable();

                    loadSavedSets("collections", innerTableRoot);

                    innerTable.onRendered = () => {
                        loadSavedSets("collections", innerTableRoot, true);
                    };
                }, 0);
            } else {
                bdoc.append(
                    collectionsFilterTableContainer,
                    bdoc.ele(
                        "div",
                        bdoc.attr("style", "margin-left: 1em"),
                        bdoc.ele("p", "No collections."),
                        bdoc.ele(
                            "a",
                            bdoc.attr("href", "/c/ManageCollections"),
                            "Make or import a collection to start matching collections."
                        )
                    )
                );
            }

            const customSetsFilterTableContainer =
                this.shadowRoot.getElementById(
                    "custom-sets-filter-table-container"
                );

            if (
                this.#customSetsData &&
                Object.keys(this.#customSetsData).length > 0
            ) {
                const customSetsTable = bdoc.ele(
                    "mm-filter-table",
                    bdoc.id("custom-sets-table"),
                    bdoc.attr("filter-properties", "subject,publisher,_projectId,note"),
                    bdoc.attr(
                        "filter-display-names",
                        JSON.stringify({
                            ["_projectId"]: "Project",
                        })
                    ),
                    bdoc.attr(
                        "sort-properties",
                        "Anchored,Responding,name,Created,subject,publisher,Project,Described"
                    ),
                    bdoc.attr("display-properties", "subject,publisher")
                );
                bdoc.append(customSetsFilterTableContainer, customSetsTable);

                const editCustomSetNote = async (customSet) => {
                    try {
                        const note = await MmViewCustomSets.editCustomSetNote(
                            customSet,
                            promptModal
                        );
                        if (note === null) return;
                        const summarized = summarizedCustomSets.find(
                            (s) => s.name === customSet.name
                        );
                        if (summarized) summarized.note = note;
                        customSetsTable.loadData(
                            Object.values(displayCustomSets)
                        );
                    } catch (error) {
                        await showMessage({
                            title: "Note Error",
                            message:
                                error?.message ||
                                "Unable to update the custom set note.",
                        });
                    }
                };

                customSetsTable.addCustomStylesheets(
                    "/c/res/mm-match-sets.css"
                );

                customSetsTable.generateFilterOptions =
                    MmViewCustomSets.generateFilterOptionsCallback(
                        summarizedCustomSets
                    );
                customSetsTable.dataFilteredBySearchKeywords =
                    MmViewCustomSets.generateDataFilteredBySearchKeywordsCallback(
                        summarizedCustomSets
                    );
                customSetsTable.dataFilteredByFilterOptions =
                    MmViewCustomSets.generateDataFilteredByFilterOptionsCallback(
                        displayCustomSets
                    );

                customSetsTable.customColStyles = {
                    ["Described"]: "width: 1%",
                    ["Responding"]: "width: 40px; text-align: center; padding: 0;",
                    ["Anchored"]: "width: 40px; text-align: center; padding: 0;",
                };

                customSetsTable.generateCols = (displayProperties) => ({
                    ["Anchored"]: (customSet, root) =>
                        generateCheckbox(
                            customSet,
                            "anchored",
                            "custom-set",
                            root
                        ),
                    ["Responding"]: (customSet, root) =>
                        generateCheckbox(
                            customSet,
                            "responding",
                            "custom-set",
                            root
                        ),
                    name: (customSet) =>
                        MmCollections.renderNoteTooltip(
                            customSet,
                            bdoc.ele(
                                "a",
                                bdoc.attr(
                                    "href",
                                    `ViewCustomSet?key=${customSet.name}`
                                ),
                                customSet.name
                            ),
                            editCustomSetNote
                        ),
                    Created: (customSet) =>
                        MmViewCustomSets.formatTimestamp(customSet.created),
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
                    Project: (customSet) => {
                        const project = customSet._projectId || "Null";
                        if (project.length > 15 && !project.includes(" ")) {
                            return project.slice(0, 12) + "...";
                        }
                        return project;
                    },
                    ["Described"]: (customSet) =>
                        bdoc.ele(
                            "td",
                            `${customSet.percentDescribed}%`
                        ),
                    Lock: (customSet) =>
                        bdoc.ele(
                            "td",
                            bdoc.attr("style", "white-space: nowrap;"),
                            MmCollections.isLocked(customSet)
                                ? "🔒 Locked"
                                : ""
                        ),
                });

                customSetsTable.customSorts = {
                    ["Anchored"]: (a, b) => {
                        return this.#sets.anchored["custom-set"].find(
                            (customSet) => customSet.name === a.name
                        )
                            ? 1
                            : -1;
                    },
                    ["Responding"]: (a, b) => {
                        return this.#sets.responding["custom-set"].find(
                            (customSet) => customSet.name === a.name
                        )
                            ? 1
                            : -1;
                    },
                    name: (a, b) => {
                        return a.name > b.name ? 1 : -1;
                    },
                    Created: (a, b) => {
                        if (!a.created) return 1;
                        if (!b.created) return -1;
                        if (a.created < b.created) return -1;
                        if (a.created > b.created) return 1;
                        return 0;
                    },
                    subject: (a, b) => {
                        if (!a.subject) {
                            return 1;
                        }
                        if (!b.subject) {
                            return -1;
                        }
                        return a.subject > b.subject ? 1 : -1;
                    },
                    publisher: (a, b) => {
                        if (!a.publisher) {
                            return 1;
                        }
                        if (!b.publisher) {
                            return -1;
                        }
                        return a.publisher > b.publisher ? 1 : -1;
                    },
                    Project: (a, b) => {
                        return a._projectId < b._projectId ? -1 : 1;
                    },
                    ["Described"]: (a, b) => {
                        return a.percentDescribed - b.percentDescribed;
                    },
                };

                customSetsTable.loadData(Object.values(displayCustomSets));

                setTimeout(async () => {
                    const innerTableRoot =
                        await customSetsTable.getInnerTableRoot();
                    const innerTable = await customSetsTable.getInnerTable();

                    loadSavedSets("custom-set", innerTableRoot);

                    innerTable.onRendered = () => {
                        loadSavedSets("custom-set", innerTableRoot, true);
                    };
                }, 0);
            } else {
                bdoc.append(
                    customSetsFilterTableContainer,
                    bdoc.ele(
                        "div",
                        bdoc.attr("style", "margin-left: 1em"),
                        bdoc.ele("p", "No custom sets."),
                        bdoc.ele(
                            "a",
                            bdoc.attr("href", "/c/CreateSets"),
                            "Make a custom set to start matching custom sets."
                        )
                    )
                );
            }
        });

        customElements.whenDefined("mm-match-profile-modal").then(() => {
            const matchProfileButton =
                this.shadowRoot.querySelector(".match-profile");
            const matchProfileModal = bdoc.ele("mm-match-profile-modal");

            bdoc.append(this.shadowRoot, matchProfileModal);
            matchProfileButton.addEventListener("click", () => {
                matchProfileModal.show();
            });
        });
    };
}

customElements.define("mm-match-sets", MmMatchSets);
