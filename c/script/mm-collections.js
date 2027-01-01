import { readJsonResponse } from "./api-errors.js";
import bdoc from "./bdoc.js";
import config from "/config.js";
import bsession from "./bsession.js";
import MmProjects from "./mm-projects.js";
import { confirmMessage, showMessage } from "./mm-message-modal.js";
import "./mm-tooltip.js";
import "./mm-prompt-modal.js";

export default class MmCollections extends HTMLElement {
    static session = new bsession(config.backEndUrl, config.sessionTag);

    constructor() {
        super();
        this.attachShadow({ mode: "open" });
    }

    static fetchCollections = async () => {
        const response = await MmCollections.session.fetch("/api/collections");
        const collections = (await readJsonResponse(response)).collections || [];
        return MmCollections.normalizeProjectIds(collections);
    };

    static getProjectValues = (item) => {
        const projectFields = [
            "_projectId",
            "projectId",
            "project",
            "_orgId",
            "orgId",
            "organizationId",
            "organization",
        ];
        const values = [];

        for (const field of projectFields) {
            const value = item?.[field];
            const fieldValues =
                value instanceof Set
                    ? Array.from(value)
                    : Array.isArray(value)
                      ? value
                      : [value];

            for (const fieldValue of fieldValues) {
                if (
                    fieldValue !== null &&
                    fieldValue !== "" &&
                    fieldValue !== undefined &&
                    !values.includes(fieldValue)
                ) {
                    values.push(fieldValue);
                }
            }
        }

        return values;
    };

    static getProjectId = (item) => MmCollections.getProjectValues(item)[0] || "";

    static normalizeProjectId = (item) => {
        if (!item) return item;

        item._projectId = MmCollections.getProjectId(item);
        return item;
    };

    static normalizeProjectIds = (items) => {
        items.forEach(MmCollections.normalizeProjectId);
        return items;
    };

    static normalizeProjectIdSet = (item) => {
        if (!item) return item;

        const values = MmCollections.getProjectValues(item);
        if (values.length > 0) {
            item._projectId = new Set(values);
        }
        return item;
    };

    static renderNoteTooltip = (item, titleElement, onEdit = null) => {
        const note = item.note;
        const hasNote = note !== null && note !== "" && note !== undefined;

        const trigger = bdoc.ele(
            "span",
            bdoc.attr("slot", "tooltip-button"),
            bdoc.attr(
                "style",
                "display: inline-flex; align-items: center; gap: 0.3em;"
            ),
            titleElement
        );

        if (onEdit) {
            bdoc.append(
                trigger,
                bdoc.ele(
                    "button",
                    bdoc.attr("type", "button"),
                    bdoc.attr("title", "Edit note"),
                    bdoc.attr(
                        "style",
                        "cursor: pointer; padding: 0; width: 1.1em; height: 1.1em; background: none; border: 1px solid currentColor; border-radius: 50%; font-size: 0.85em; line-height: 1; display: inline-flex; align-items: center; justify-content: center;"
                    ),
                    "ℹ",
                    bdoc.eventListener("click", (event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        onEdit(item);
                    })
                )
            );
        }

        return bdoc.ele(
            "mm-tooltip",
            bdoc.attr("style", "display: inline-block;"),
            trigger,
            bdoc.ele(
                "span",
                bdoc.attr("slot", "tooltip-content"),
                hasNote ? String(note) : "No note"
            )
        );
    };

    static updateCollectionNote = async (collectionId, note) => {
        const response = await MmCollections.session.fetch(
            `/api/collections/${encodeURIComponent(collectionId)}`
        );
        if (!response.ok) return Promise.reject(response);
        const collection = (await response.json()).collection || [];
        const root =
            collection.find((descriptor) => descriptor.id === collectionId) ||
            collection[0];
        if (!root) {
            return Promise.reject(new Error("Collection not found."));
        }

        const updateResponse = await MmCollections.session.fetch(
            "/api/descriptors",
            {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ...root, note }),
            }
        );
        if (!updateResponse.ok) return Promise.reject(updateResponse);
        return updateResponse;
    };

    static editCollectionNote = async (collection, promptModal) => {
        const result = await promptModal.ask({
            title: "Edit Note",
            message: `Add or update the note for "${collection.name}".`,
            showValueInput: false,
            showNoteInput: true,
            defaultValue: collection.note || "",
            confirmText: "Save",
            cancelText: "Cancel",
        });
        if (result === null) return null;

        const note = result.note || "";
        await MmCollections.updateCollectionNote(collection.id, note);
        collection.note = note;
        return note;
    };

    static duplicateCollection = async (collectionId) => {
        const response = await MmCollections.session.fetch(
            `/api/collections/${encodeURIComponent(collectionId)}/duplicate`,
            { method: "POST" }
        );
        if (!response.ok) return Promise.reject(response);
        return await response.json();
    };

    static isAdmin = () => {
        const acl = MmCollections.session.getCachedAcl();
        return !!acl && "admin" in acl;
    };

    static isLocked = (item) =>
        item?._projectLocked === true || item?._locked === true;

    static isProjectLocked = (item) => item?._projectLocked === true;

    // Projects the user can write descriptors into, excluding locked projects.
    // Used as unlock targets. Only admins can unlock, so non-admins get an
    // empty list here.
    static getUnlockedWritableProjects = async () => {
        if (!MmCollections.isAdmin()) return [];
        const projects = await MmProjects.fetchProjects().catch(() => []);
        return (projects || []).filter((project) => project.locked !== true);
    };

    // Fetches a collection and PUTs the given properties onto its root
    // descriptor. The backend propagates collection-level properties.
    static updateRootDescriptor = async (collectionId, properties) => {
        const response = await MmCollections.session.fetch(
            `/api/collections/${encodeURIComponent(collectionId)}`
        );
        if (!response.ok) return Promise.reject(response);
        const descriptors = (await response.json()).collection || [];
        const root =
            descriptors.find((descriptor) => descriptor.id === collectionId) ||
            descriptors[0];
        if (!root) {
            return Promise.reject(new Error("Collection not found."));
        }

        const updateResponse = await MmCollections.session.fetch(
            "/api/descriptors",
            {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ...root, ...properties }),
            }
        );
        if (!updateResponse.ok) return Promise.reject(updateResponse);
        return updateResponse;
    };

    // Sets or clears the collection-level "_locked" flag.
    static setCollectionLockedFlag = async (collectionId, locked) => {
        return await MmCollections.updateRootDescriptor(collectionId, {
            _locked: locked,
        });
    };

    // Transfers a collection to another project by updating _projectId on its
    // root descriptor. The backend propagates the change to all descriptors.
    static transferCollectionToProject = async (collectionId, projectId) => {
        return await MmCollections.updateRootDescriptor(collectionId, {
            _projectId: projectId,
        });
    };

    // Locks or unlocks a collection. Locking sets the collection-level
    // "_locked" flag. Unlocking clears the flag; when the collection is locked
    // because its project is locked, it is instead transferred to a writable
    // project (admin only). Returns { projectId, locked, projectLocked } on
    // success, null on cancel.
    static setCollectionLocked = async (collection, locked, promptModal) => {
        try {
            if (!locked && MmCollections.isProjectLocked(collection)) {
                const targets =
                    await MmCollections.getUnlockedWritableProjects();
                if (targets.length === 0) {
                    await showMessage({
                        title: "No Target Project",
                        message:
                            "There are no unlocked projects available to receive this collection.",
                    });
                    return null;
                }
                const result = await promptModal.ask({
                    title: "Unlock Collection",
                    message: `Transfer "${collection.name}" to a project where it can be edited.`,
                    selectLabel: "Project",
                    selectOptions: targets.map((project) => ({
                        value: project.id,
                        label: project.name || project.id,
                    })),
                    confirmText: "Unlock",
                    cancelText: "Cancel",
                });
                if (!result) return null;

                await MmCollections.transferCollectionToProject(
                    collection.id,
                    result
                );
                return {
                    projectId: result,
                    locked: collection._locked === true,
                    projectLocked: false,
                };
            }

            const confirmed = await confirmMessage({
                title: locked ? "Lock Collection" : "Unlock Collection",
                message: locked
                    ? `Lock "${collection.name}". It will become read-only for everyone except admins.`
                    : `Unlock "${collection.name}". It will be editable again.`,
                confirmText: locked ? "Lock" : "Unlock",
            });
            if (!confirmed) return null;

            await MmCollections.setCollectionLockedFlag(collection.id, locked);
            return {
                projectId: MmCollections.getProjectId(collection),
                locked,
                projectLocked: MmCollections.isProjectLocked(collection),
            };
        } catch (error) {
            let message = "Unable to update the collection's project.";
            try {
                const body = await error?.json?.();
                message =
                    body?.log?.[0]?.message ||
                    body?.error ||
                    body?.message ||
                    error?.message ||
                    message;
            } catch {}
            await showMessage({ title: "Lock Error", message });
            return null;
        }
    };

    // Renders the lock status / lock-unlock control for a collection row.
    // onChanged(projectId, locked, projectLocked) is called after a successful
    // change so the caller can update its local data and re-render.
    static renderLockCell = (item, promptModal, onChanged) => {
        const locked = MmCollections.isLocked(item);

        if (locked) {
            const cells = [bdoc.ele("span", "🔒 Locked")];
            if (MmCollections.isAdmin()) {
                cells.push(
                    bdoc.ele(
                        "button",
                        "Unlock",
                        bdoc.attr(
                            "style",
                            "cursor: pointer; margin-left: 0.5em;"
                        ),
                        bdoc.eventListener("click", async () => {
                            const result = await MmCollections.setCollectionLocked(
                                item,
                                false,
                                promptModal
                            );
                            if (result)
                                onChanged(
                                    result.projectId,
                                    result.locked,
                                    result.projectLocked
                                );
                        })
                    )
                );
            }
            return cells;
        }

        if (!item._canUpdate) return [];

        return [
            bdoc.ele(
                "button",
                "Lock",
                bdoc.attr("style", "cursor: pointer;"),
                bdoc.eventListener("click", async () => {
                    const result = await MmCollections.setCollectionLocked(
                        item,
                        true,
                        promptModal
                    );
                    if (result)
                        onChanged(
                            result.projectId,
                            result.locked,
                            result.projectLocked
                        );
                })
            ),
        ];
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
                bdoc.attr("href", "/c/res/mm-collections.css")
            ),
            bdoc.ele("h2", "Collections"),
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
                    "Name,Subject,Publisher,Project,Described,Lock"
                ),
                bdoc.attr("display-properties", "subject,publisher")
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
                // default to 0described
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

            const attrOrNull = (attr) => (collection) => {
                let currentValue = collection[attr];
                if (
                    currentValue === null ||
                    currentValue === "" ||
                    currentValue === undefined
                ) {
                    currentValue = "Null";
                }
                return currentValue;
            };

            filterTable.generateCols = (displayProperties) => ({
                ["Name"]: (collection) =>
                    MmCollections.renderNoteTooltip(
                        collection,
                        bdoc.ele(
                            "a",
                            bdoc.attr("href", "/c/Browse?id=" + collection.id),
                            collection.name
                        )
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
                ["Project"]: (collection) => collection._projectId || "Null",
                ["Described"]: (collection) => {
                    const percent = collection.percentDescribed;
                    return bdoc.ele(
                        "td",
                        bdoc.attr("style", "text-align: center;"),
                        `${percent}%`
                    );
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
                ["Name"]: sortPotentiallyNull("name"),
                ["Subject"]: sortPotentiallyNull("subject"),
                ["Publisher"]: sortPotentiallyNull("publisher"),
                ["Project"]: (a, b) => (a._projectId < b._projectId ? -1 : 1),
                ["Described"]: (a, b) => {
                    return a.percentDescribed - b.percentDescribed;
                },
                ["Lock"]: (a, b) =>
                    Number(MmCollections.isLocked(a)) -
                    Number(MmCollections.isLocked(b)),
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
customElements.define("mm-collections", MmCollections);
