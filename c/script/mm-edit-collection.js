import bdoc from "./bdoc.js";
import config from "/config.js";
import bsession from "./bsession.js";
import MmElementCard from "./mm-element-card.js";
import MmCollections from "./mm-collections.js";
import MmCreateElementForm from "./mm-create-element-form.js";
import "./mm-prompt-modal.js";
import { confirmMessage, showMessage } from "./mm-message-modal.js";
import "./mm-loading.js";

export default class EditCollection extends HTMLElement {
    static session = new bsession(config.backEndUrl, config.sessionTag);

    constructor() {
        super();
        this.attachShadow({ mode: "open" });
    }

    #lastSelectedElement = null;

    handleError = async (response) => {
        console.log(response);
        let message = "An error occurred.";
        try {
            const body = await response.json();
            message =
                body.log?.[0]?.message ||
                body.error ||
                body.message ||
                body.Message ||
                body.title ||
                message;
        } catch (e) {}
        await showMessage({ title: "Request Error", message });
    };

    static fetchCollection = async (collectionId) => {
        const response = await EditCollection.session.fetch(
            `/api/collections/${encodeURIComponent(collectionId)}`
        );
        if (response.status !== 200) {
            return Promise.reject(response);
        }
        return (await response.json()).collection;
    };

    static deleteElement = async (elementId) => {
        const response = await EditCollection.session.fetch(
            `/api/descriptors/${elementId}`,
            {
                method: "DELETE",
            }
        );
        if (!response.ok) {
            return Promise.reject(response);
        }
        return response;
    };

    loadingElement;

    connectedCallback() {
        this.loadingElement = bdoc.ele(
            "mm-loading",
            bdoc.attr("message", "Loading collection...")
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
                bdoc.attr("href", "/c/res/mm-edit-collection.css")
            ),
            bdoc.ele(
                "main",
                bdoc.class("mm_columns"),
                bdoc.ele(
                    "div",
                    bdoc.ele(
                        "article",
                        bdoc.id("mmx_browse_tree"),

                        bdoc.ele(
                            "div",
                            bdoc.class("expand-public-buttons"),
                            bdoc.ele(
                                "h2",
                                bdoc.ele(
                                    "a",
                                    bdoc.attr(
                                        "href",
                                        `/c/Browse?id=${encodeURIComponent(
                                            new URLSearchParams(
                                                window.location.search
                                            ).get("id") || ""
                                        )}`
                                    ),
                                    "Edit Collection"
                                )
                            ),
                            bdoc.ele(
                                "div",
                                bdoc.class("public-checkbox-container")
                            )
                        ),
                        this.loadingElement
                    )
                ),
                bdoc.ele(
                    "div",
                    bdoc.id("descriptor-container"),
                    bdoc.ele("mm-element-card", bdoc.id("descriptor-card"))
                )
            ),
            bdoc.ele("mm-prompt-modal"),
            bdoc.ele("mm-loading", bdoc.attr("overlay"), bdoc.attr("hidden")),
            bdoc.script("mm-collection.js"),
            bdoc.script("mm-element-card.js")
        );
        this.#renderCollection();
    }

    #renderCollection = async () => {
        const collectionId = new URLSearchParams(window.location.search).get(
            "id"
        );

        if (!collectionId) {
            window.location.href = "/c/ManageCollections";
            return;
        }

        let loadedCollection;
        try {
            loadedCollection = await EditCollection.fetchCollection(
                collectionId
            );
        } catch (response) {
            this.loadingElement.hide();
            if (response.status === 404) {
                await showMessage({
                    title: "Collection Not Found",
                    message: "The requested collection could not be found.",
                });
            } else {
                await this.handleError(response);
            }
            window.location.href = "/c/ManageCollections";
            return;
        }

        this.loadingElement.hide();

        const browseTree = this.shadowRoot.querySelector("#mmx_browse_tree");

        const descriptors = Array.isArray(loadedCollection)
            ? loadedCollection
            : loadedCollection
              ? [loadedCollection]
              : [];

        const topLevelEle =
            descriptors.find(
                (descriptor) => descriptor.id === collectionId
            ) ||
            descriptors.find((descriptor) => descriptor._intId === 0) ||
            descriptors[0];

        if (!topLevelEle) {
            this.loadingElement.hide();
            await showMessage({
                title: "Collection Not Found",
                message: "The requested collection could not be found.",
            });
            window.location.href = "/c/ManageCollections";
            return;
        }

        bdoc.append(
            this.shadowRoot.querySelector(".public-checkbox-container"),
            bdoc.ele(
                "input",
                bdoc.attr("type", "checkbox"),
                bdoc.class("custom-checkbox"),
                bdoc.id("public-checkbox"),
                topLevelEle._public ? bdoc.attr("checked") : "",
                bdoc.eventListener("change", async (e) => {
                    const isPublic = e.target.checked;
                    const loading = this.shadowRoot.querySelector(
                        "mm-loading[overlay]"
                    );
                    loading.show("Updating collection...");
                    try {
                        await MmElementCard.updateElement({
                            ...topLevelEle,
                            _public: isPublic,
                        });
                    } catch (response) {
                        e.target.checked = !isPublic;
                        loading.hide();
                        await this.handleError(response);
                    } finally {
                        loading.hide();
                    }
                })
            ),
            bdoc.ele("span", "Public")
        );

        const topLevelButtons = bdoc.ele(
            "div",
            bdoc.class("top-level-buttons")
        );

        const headerContainer = bdoc.ele(
            "div",
            bdoc.class("top-level-container"),
            bdoc.ele(
                "div",
                bdoc.class("top-level-header"),
                bdoc.ele("h2", topLevelEle.name, topLevelButtons),
                topLevelButtons
            )
        );

        bdoc.append(browseTree, headerContainer);
        const collectionEle = bdoc.ele("mm-collection");
        collectionEle.numOnPage = 0;

        bdoc.append(browseTree, collectionEle);
        Promise.all([
            customElements.whenDefined("mm-collection"),
            customElements.whenDefined("mm-element-card"),
        ]).then(() => {
            const select = (descriptorEle, elementObj) => {
                const descriptorCard =
                    this.shadowRoot.getElementById("descriptor-card");

                descriptorCard.onSuccess = (
                    descriptor,
                    response,
                    propagate
                ) => {
                    if (descriptor.id === topLevelEle.id) {
                        headerContainer.querySelector("h2").innerText =
                            descriptor.name;
                    }
                    collectionEle.updateDescriptor(descriptor, propagate);
                };
                bdoc.append(
                    descriptorCard,
                    bdoc.attr("editable"),
                    bdoc.attr("value", JSON.stringify(elementObj))
                );
            };
            const getNextChildUrl = (element) => {
                const otherChildren = element._intHasPart.map(
                    (_intId) => collectionEle.descriptors[_intId]
                );
                let highestChildUrlEnding = 1;
                for (const child of otherChildren) {
                    if (child && child.url) {
                        const urlEnding = parseInt(child.url.split("/").pop());

                        if (
                            !isNaN(urlEnding) &&
                            urlEnding >= highestChildUrlEnding
                        ) {
                            highestChildUrlEnding = urlEnding + 1;
                        }
                    }
                }

                return `${element.url}${
                    element.url.endsWith("/") ? "" : "/"
                }${highestChildUrlEnding}`;
            };

            const generateCustomDescriptorElement = (element, isRoot) => {
                const addElementButton = bdoc.ele(
                    "button",
                    "+",
                    bdoc.attr(
                        "style",
                        "cursor: pointer; background-image: none; width: auto; height: auto; background-color: #E8E8E8; border: 1px solid gray; border-radius: 2px;  "
                    ),
                    bdoc.eventListener("click", async () => {
                        const loading = this.shadowRoot.querySelector(
                            "mm-loading[overlay]"
                        );
                        loading.show("Adding element...");
                        try {
                            const response =
                                await MmCreateElementForm.createElement({
                                    name: "New element",
                                    url: getNextChildUrl(element),
                                    eleType: element.eleType || "o",
                                    isPartOf: element.url,
                                    mainEntityId:
                                        element.mainEntityId || topLevelEle.id,
                                });
                            if (!response.ok) {
                                await this.handleError(response);
                                return;
                            }
                            const body = await response.json();
                            const descriptor = body.descriptors?.[0];
                            if (descriptor) {
                                collectionEle.addNewDescriptor(descriptor);
                                collectionEle.startEditingName(
                                    descriptor._intId
                                );
                            }
                        } catch (error) {
                            await showMessage({
                                title: "Add Element Error",
                                message:
                                    error?.message ||
                                    "Unable to add the element.",
                            });
                        } finally {
                            loading.hide();
                        }
                    })
                );
                const removeElementButton = bdoc.ele(
                    "button",
                    "⨉",
                    bdoc.attr(
                        "style",
                        "background-color: #D32F2F; color: white; cursor: pointer; border: none; border-radius: 2px; background-image: none; width: auto; height: auto; "
                    ),
                    bdoc.eventListener("click", async () => {
                        const isLeaf = element._intHasPart.length === 0;
                        let canDelete;
                        const promptModal = this.shadowRoot.querySelector(
                            "mm-prompt-modal"
                        );
                        if (isRoot) {
                            canDelete =
                                (await promptModal.ask({
                                    title: "Delete Collection",
                                    message:
                                        "This deletes every element in the collection and cannot be undone.",
                                    label: 'Type "collectionDelete" to confirm',
                                    placeholder: "collectionDelete",
                                    confirmText: "Delete collection",
                                    expectedValue: "collectionDelete",
                                })) !== null;
                        } else if (isLeaf) {
                            canDelete = await confirmMessage({
                                title: "Delete Element",
                                message:
                                    "Are you sure you want to delete this element?",
                                confirmText: "Delete element",
                            });
                        } else {
                            canDelete =
                                (await promptModal.ask({
                                    title: "Delete Element",
                                    message:
                                        "This deletes the element and all of its children.",
                                    label: 'Type "yes" to confirm',
                                    placeholder: "yes",
                                    confirmText: "Delete element",
                                    expectedValue: "yes",
                                })) !== null;
                        }
                        if (!canDelete) return;

                        console.log(element);

                        const loading = this.shadowRoot.querySelector(
                            "mm-loading[overlay]"
                        );
                        loading.show(
                            isRoot
                                ? "Deleting collection..."
                                : "Deleting element..."
                        );
                        try {
                            await EditCollection.deleteElement(element.id);
                            if (isRoot) {
                                window.location.href = "/c/ManageCollections";
                                return;
                            }
                            collectionEle.deleteDescriptor(element);
                        } catch (response) {
                            loading.hide();
                            await this.handleError(response);
                        } finally {
                            loading.hide();
                        }
                    })
                );
                return bdoc.ele(
                    "div",
                    bdoc.id(`add-remove-buttons-${element.id}`),
                    bdoc.attr(
                        "style",
                        "display: inline-flex; gap: 0.5em; margin-left: 0.5em;"
                    ),
                    addElementButton,
                    removeElementButton
                );
            };
            if (
                topLevelEle._canUpdate &&
                !MmCollections.isLocked(topLevelEle)
            ) {
                const promptModal = this.shadowRoot.querySelector(
                    "mm-prompt-modal"
                );
                bdoc.append(
                    topLevelButtons,
                    bdoc.ele(
                        "button",
                        "Lock",
                        bdoc.attr(
                            "style",
                            "background-color: #4a90e2; color: white; cursor: pointer; border: none; border-radius: 2px; background-image: none; width: auto; height: auto; padding: 0 6px;"
                        ),
                        bdoc.eventListener("click", async () => {
                            const result =
                                await MmCollections.setCollectionLocked(
                                    topLevelEle,
                                    true,
                                    promptModal
                                );
                            if (result) window.location.reload();
                        })
                    )
                );
            }

            if (MmCollections.isLocked(topLevelEle) && MmCollections.isAdmin()) {
                const promptModal = this.shadowRoot.querySelector(
                    "mm-prompt-modal"
                );
                bdoc.append(
                    topLevelButtons,
                    bdoc.ele(
                        "button",
                        "Unlock",
                        bdoc.attr(
                            "style",
                            "background-color: #4a90e2; color: white; cursor: pointer; border: none; border-radius: 2px; background-image: none; width: auto; height: auto; padding: 0 6px;"
                        ),
                        bdoc.eventListener("click", async () => {
                            const result =
                                await MmCollections.setCollectionLocked(
                                    topLevelEle,
                                    false,
                                    promptModal
                                );
                            if (result) window.location.reload();
                        })
                    )
                );
            }

            if (topLevelEle._canUpdate) {
                bdoc.append(
                    topLevelButtons,
                    bdoc.ele(
                        "button",
                        "Duplicate",
                        bdoc.attr(
                            "style",
                            "background-color: #4a90e2; color: white; cursor: pointer; border: none; border-radius: 2px; background-image: none; width: auto; height: auto; padding: 0 6px;"
                        ),
                        bdoc.eventListener("click", async () => {
                            if (
                                !confirm(
                                    `Duplicate collection "${topLevelEle.name}"?`
                                )
                            ) {
                                return;
                            }
                            const loading = this.shadowRoot.querySelector(
                                "mm-loading[overlay]"
                            );
                            loading.show("Duplicating collection...");
                            try {
                                const result =
                                    await MmCollections.duplicateCollection(
                                        topLevelEle.id
                                    );
                                window.location.href = `/c/EditCollection?id=${result.collectionId}`;
                            } catch (response) {
                                loading.hide();
                                await this.handleError(response);
                            } finally {
                                loading.hide();
                            }
                        })
                    )
                );
            }

            bdoc.append(
                topLevelButtons,
                generateCustomDescriptorElement(topLevelEle, true)
            );

            headerContainer
                .querySelector("h2")
                .addEventListener("click", () => {
                    collectionEle.clearSelections();

                    select(null, topLevelEle);
                });

            collectionEle.customDescriptorEleOptions = {
                generateCustomDescriptorElement,
                renderInline: false,
                nameAsTitle: true,
                editableName: true,
                canEditName: (descriptor) =>
                    descriptor._canUpdate !== false &&
                    !MmCollections.isLocked(topLevelEle),
                onNameCommit: async (descriptor, newName) => {
                    try {
                        await MmElementCard.updateElement({
                            ...descriptor,
                            name: newName,
                        });
                        collectionEle.updateDescriptor({
                            ...descriptor,
                            name: newName,
                        });
                        return true;
                    } catch (response) {
                        await this.handleError(response);
                        return false;
                    }
                },
            };

            collectionEle.select = select;

            bdoc.ele("div");

            bdoc.append(headerContainer, collectionEle.expandContractButtons);

            collectionEle.loadDescriptors(descriptors);
        });
    };
}
customElements.define("mm-edit-collection", EditCollection);
