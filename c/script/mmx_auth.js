import config from "/config.js";

// Authentication and Authorization
export default class mmxAuth {
    static sessionKey = "bsession_" + config.sessionTag;
    static logoutKey = this.sessionKey + "_logout";
    static sessionChannel = typeof BroadcastChannel === "function"
        ? new BroadcastChannel(this.sessionKey)
        : null;
    static pendingSession = null;
    static {
        // Remove credentials saved by older versions without restoring them into a new tab.
        localStorage.removeItem(this.sessionKey);
        window.addEventListener("storage", (event) => {
            if (event.key !== this.logoutKey || !event.newValue) return;
            this.pendingSession?.finish(null);
            if (!sessionStorage.getItem(this.sessionKey)) return;
            sessionStorage.removeItem(this.sessionKey);
            this.redirectToLogin();
        });
        this.sessionChannel?.addEventListener("message", ({ data }) => {
            if (this.redirectingToLogin || !data?.requestId) return;

            if (data.type === "request-session") {
                const token = sessionStorage.getItem(this.sessionKey);
                if (this.isAuthenticated(token) && (!data.user || this.getUserid(token) === data.user)) {
                    this.sessionChannel.postMessage({ type: "session", requestId: data.requestId, token });
                }
            } else if (data.type === "session" && data.requestId === this.pendingSession?.id &&
                typeof data.token === "string" && this.isAuthenticated(data.token)) {
                this.pendingSession.finish(data.token);
            }
        });
    }
    static loginUrl = "/c/Login";
    static redirectingToLogin = false;
    static privileges = {
        ReadGroup: 0x0010,
        ReadProject: 0x0040,
        ReadCustomer: 0x0100,
        WriteCustomer: 0x0200,
    };

    static dateParse(str) {
        str = "".concat(
            str.substring(0, 4),
            "-",
            str.substring(4, 6),
            "-",
            str.substring(6, 11),
            ":",
            str.substring(11, 13),
            ":",
            str.substring(13)
        );
        return Date.parse(str);
    }

    static isAuthenticated(token = sessionStorage.getItem(mmxAuth.sessionKey)) {
        if (!token) return false;

        // Having found the token, parse it and check its expiration
        const tokenParts = new URLSearchParams(token);
        const expiration = tokenParts.get("x");
        if (expiration && mmxAuth.dateParse(expiration) > Date.now())
            return true;

        return false;
    }

    static getUserid(token = sessionStorage.getItem(mmxAuth.sessionKey)) {
        if (!token) return false;

        // Having found the cookie, parse it and return the userid
        const tokenParts = new URLSearchParams(token);
        return tokenParts.get("un") || tokenParts.get("uid");
    }

    static async restoreSession() {
        const token = sessionStorage.getItem(this.sessionKey);
        if (this.isAuthenticated(token) || !this.sessionChannel || this.redirectingToLogin) return;
        if (this.pendingSession) return this.pendingSession.promise;

        const id = crypto.getRandomValues(new Uint32Array(4)).join("-");
        const user = token ? this.getUserid(token) : null;
        let timer;
        const promise = new Promise(resolve => {
            this.pendingSession = {
                id,
                finish: (sharedToken) => {
                    if (sharedToken && user && this.getUserid(sharedToken) !== user) return;
                    clearTimeout(timer);
                    this.pendingSession = null;
                    if (sharedToken && sessionStorage.getItem(this.sessionKey) === token) {
                        sessionStorage.setItem(this.sessionKey, sharedToken);
                    }
                    resolve();
                },
            };
        });
        this.pendingSession.promise = promise;
        timer = setTimeout(() => this.pendingSession.finish(null), 500);
        this.sessionChannel.postMessage({ type: "request-session", requestId: id, user });
        return promise;
    }

    static isLoginPage(pathname) {
        return /^\/c\/login(?:\.html)?\/?$/i.test(pathname);
    }

    static redirectToLogin(reason) {
        if (mmxAuth.isLoginPage(window.location.pathname) || mmxAuth.redirectingToLogin) return;
        mmxAuth.redirectingToLogin = true;

        let destination = mmxAuth.loginUrl;
        if (reason) {
            const query = new URLSearchParams({ reason, returnTo: window.location.href });
            destination += "?" + query.toString();
        }
        window.location.replace(destination);
    }

    static getCachedAclBitFlags() {
        const token = sessionStorage.getItem(mmxAuth.sessionKey);
        if (!token) return {};

        let cachedPerms = decodeURIComponent(token);
        const originIndex = cachedPerms.indexOf("&o=");
        if (originIndex >= 0) {
            cachedPerms = cachedPerms.substring(0, originIndex);
        }

        const perms = {};
        for (const line of cachedPerms.split(";")) {
            if (!line || line.substring(0, 4) === "acl=") continue;

            const [scope, permsBitFlag] = line.split(":");
            if (!scope || !permsBitFlag) continue;

            const parsed = parseInt(permsBitFlag, 16);
            if (!Number.isNaN(parsed)) {
                perms[scope] = parsed;
            }
        }

        return perms;
    }

    static hasAnyPrivilege(...privileges) {
        const acl = mmxAuth.getCachedAclBitFlags();
        for (const [scope, flags] of Object.entries(acl)) {
            if (scope === "admin") return true;
            if (privileges.some((privilege) => (flags & privilege) !== 0)) {
                return true;
            }
        }

        return false;
    }

    static requireAuthentication() {
        const token = sessionStorage.getItem(mmxAuth.sessionKey);
        if (!mmxAuth.isAuthenticated(token)) {
            sessionStorage.removeItem(mmxAuth.sessionKey);
            mmxAuth.redirectToLogin(token ? "session-expired" : undefined);
            return;
        }

        const header = document.getElementById("header-container");
        if (!header || document.getElementById("account-menu")) return;

        const menu = document.createElement("div");
        menu.id = "account-menu";
        menu.className = "account-menu";

        const menuButton = document.createElement("button");
        menuButton.id = "account-menu-button";
        menuButton.className = "small-button small-button5 account-menu-button";
        menuButton.type = "button";
        menuButton.textContent = mmxAuth.getUserid() || "Account";
        menuButton.setAttribute("aria-haspopup", "true");
        menuButton.setAttribute("aria-expanded", "false");

        const menuArrow = document.createElement("span");
        menuArrow.className = "account-menu-arrow";
        menuArrow.setAttribute("aria-hidden", "true");
        menuButton.appendChild(menuArrow);

        const menuItems = document.createElement("div");
        menuItems.className = "account-menu-items";
        menuItems.setAttribute("role", "menu");

        const addLink = (text, href) => {
            const link = document.createElement("a");
            link.href = href;
            link.textContent = text;
            link.setAttribute("role", "menuitem");
            menuItems.appendChild(link);
        };

        addLink("Account Settings", "/c/AccountSettings");
        if (
            mmxAuth.hasAnyPrivilege(
                mmxAuth.privileges.ReadCustomer,
                mmxAuth.privileges.WriteCustomer
            )
        ) {
            addLink("Organizations", "/c/Customers");
        }
        if (
            mmxAuth.hasAnyPrivilege(
                mmxAuth.privileges.ReadProject,
                mmxAuth.privileges.WriteCustomer
            )
        ) {
            addLink("Projects", "/c/Projects");
        }
        if (mmxAuth.hasAnyPrivilege(mmxAuth.privileges.ReadGroup)) {
            addLink("Groups", "/c/Groups");
        }

        const logoutButton = document.createElement("button");
        logoutButton.type = "button";
        logoutButton.style.color = "red"
        logoutButton.style.fontWeight = "bold"
        logoutButton.textContent = "Log Out";
        logoutButton.setAttribute("role", "menuitem");
        logoutButton.addEventListener("click", function () {
            mmxAuth.pendingSession?.finish(null);
            sessionStorage.removeItem(mmxAuth.sessionKey);
            localStorage.clear();
            // Preserve sign-out across open tabs without sharing their credentials.
            localStorage.setItem(mmxAuth.logoutKey, "true");
            localStorage.removeItem(mmxAuth.logoutKey);
            mmxAuth.redirectToLogin();
        });
        menuItems.appendChild(logoutButton);

        const closeMenu = () => {
            menu.classList.remove("open");
            menuButton.setAttribute("aria-expanded", "false");
        };

        menuButton.addEventListener("click", function (event) {
            event.stopPropagation();
            const isOpen = menu.classList.toggle("open");
            menuButton.setAttribute("aria-expanded", isOpen ? "true" : "false");
        });

        document.addEventListener("click", closeMenu);
        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape") closeMenu();
        });

        menu.appendChild(menuButton);
        menu.appendChild(menuItems);
        header.appendChild(menu);
    }
}

// Protected pages and their components must see the shared token before their first API call.
if (!mmxAuth.isLoginPage(window.location.pathname)) {
    await mmxAuth.restoreSession();
}
