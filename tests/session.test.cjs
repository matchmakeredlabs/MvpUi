// Run with: node --experimental-vm-modules --test tests/session.test.cjs
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { randomUUID, webcrypto } = require("node:crypto");
const { BroadcastChannel } = require("node:worker_threads");

const root = path.resolve(__dirname, "..");
const loginHtml = readFileSync(path.join(root, "c/Login.html"), "utf8");
const expiredToken = "un=testuser&x=20000101T000000Z";
const validToken = "un=testuser&x=20990101T000000Z";
const originalPage = "https://matchmaker.test/c/Collections?id=123#details";

async function browser({ url = originalPage, token, legacyToken, response, networkError, tabGroup = randomUUID() } = {}) {
    const redirects = [];
    const requests = [];
    const browserEvents = {};
    const storage = new Map(token ? [["bsession_mm", token]] : []);
    const persistedStorage = new Map(legacyToken ? [["bsession_mm", legacyToken]] : []);
    const elements = new Map();
    const created = [];
    function element() {
        return {
            hidden: false, textContent: "", value: "", style: {}, children: [], attributes: {}, events: {},
            focus() { this.focused = true; },
            addEventListener(name, handler) { this.events[name] = handler; },
            appendChild(child) { this.children.push(child); },
            setAttribute(name, value) { this.attributes[name] = value; },
            show() { this.hidden = false; },
            hide() { this.hidden = true; },
        };
    }
    for (const match of loginHtml.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)) {
        elements.set(match[1], Object.assign(element(), { hidden: /\bhidden\b/.test(match[0]) }));
    }
    elements.set("header-container", element());
    const location = new URL(url);
    location.replace = target => redirects.push(target);
    const context = vm.createContext({
        URL, URLSearchParams, alert() {},
        crypto: webcrypto, setTimeout, clearTimeout,
        BroadcastChannel: class extends BroadcastChannel {
            constructor(name) {
                super(tabGroup + ":" + name);
                this.unref();
            }
        },
        console: { log() {} },
        window: {
            location,
            addEventListener: (name, handler) => { browserEvents[name] = handler; },
            history: { replaceState: (_state, _unused, url) => { location.href = url; } },
        },
        localStorage: {
            getItem: key => persistedStorage.get(key) ?? null,
            setItem: (key, value) => persistedStorage.set(key, value),
            removeItem: key => persistedStorage.delete(key),
            clear: () => persistedStorage.clear(),
        },
        sessionStorage: {
            getItem: key => storage.get(key) ?? null,
            setItem: (key, value) => storage.set(key, value),
            removeItem: key => storage.delete(key),
        },
        FormData: class { constructor(form) { this.get = key => form.values[key]; } },
        document: {
            getElementById: id => elements.get(id) ?? null,
            createElement() { const node = element(); created.push(node); return node; },
            addEventListener() {},
        },
        async fetch(url, options) {
            requests.push({ url, options });
            if (networkError) throw networkError;
            return response;
        },
    });
    const sources = {
        "/c/script/api-errors.js": readFileSync(path.join(root, "c/script/api-errors.js"), "utf8"),
        "/config.js": 'export default { backEndUrl: "", sessionTag: "mm" };',
        "/c/script/mmx_auth.js": readFileSync(path.join(root, "c/script/mmx_auth.js"), "utf8"),
        "/c/script/bsession.js": readFileSync(path.join(root, "c/script/bsession.js"), "utf8"),
        "/c/script/mm-password-visibility.js": "export function enablePasswordVisibility() {}",
        "/c/script/mm-self-register-form.js": "",
        "/c/script/mm-forgot-password-form.js": "",
        "/c/script/mm-loading.js": "",
        "/c/Login": loginHtml.match(/<script type="module">([\s\S]*?)<\/script>/)[1] + "\nexport { submitLogin };",
    };
    const modules = new Map(Object.entries(sources).map(([id, source]) => [
        id, new vm.SourceTextModule(source, { context, identifier: id }),
    ]));
    async function load(id) {
        const module = modules.get(id);
        if (module.status === "unlinked") await module.link((specifier, parent) =>
            modules.get(new URL(specifier, "https://matchmaker.test" + parent.identifier).pathname));
        if (module.status === "linked") await module.evaluate();
        return module.namespace;
    }
    const auth = (await load("/c/script/mmx_auth.js")).default;
    const Session = (await load("/c/script/bsession.js")).default;
    const { createApiError } = await load("/c/script/api-errors.js");
    async function submit() {
        const { submitLogin } = await load("/c/Login");
        await submitLogin({ preventDefault() {}, target: { values: { username: "testuser", password: "password" } } });
    }
    return { auth, session: new Session("", "mm"), createApiError, load, submit, redirects, requests, storage, persistedStorage, elements, created, location, browserEvents };
}

function apiResponse(status, refreshedToken, body = {}) {
    return {
        status, ok: status >= 200 && status < 300,
        headers: { get: name => name === "Authentication-Info" && refreshedToken ? "Bearer-Update = " + refreshedToken : null },
        json: async () => body,
    };
}

test("unauthorized API responses clear the session and redirect once without a separate error alert", async () => {
    const app = await browser({ token: validToken, response: apiResponse(401) });
    const responses = await Promise.all([app.session.fetch("/api/groups"), app.session.fetch("/api/users")]);
    assert.equal(app.storage.has("bsession_mm"), false);
    assert.equal(app.redirects.length, 1);
    const destination = new URL(app.redirects[0], originalPage);
    assert.equal(destination.pathname, "/c/Login");
    assert.equal(destination.searchParams.get("reason"), "session-expired");
    assert.equal(destination.searchParams.get("returnTo"), originalPage);
    for (const response of responses) {
        assert.equal((await app.createApiError(response)).presented, true);
    }
});

test("opening a protected page with an expired session opens the timeout view", async () => {
    const app = await browser({ token: expiredToken });
    app.auth.requireAuthentication();
    assert.equal(app.storage.has("bsession_mm"), false);
    const loginUrl = new URL(app.redirects[0], originalPage);
    const login = await browser({ url: loginUrl.href, response: apiResponse(200, validToken) });
    await login.load("/c/Login");
    assert.equal(login.elements.get("session_notice").hidden, false);
    assert.equal(login.elements.get("username").focused, true);
    assert.equal(login.location.searchParams.has("reason"), false);
    const reopened = await browser({ url: login.location.href });
    await reopened.load("/c/Login");
    assert.equal(reopened.elements.get("session_notice").hidden, true);
    await login.submit();
    assert.equal(login.storage.get("bsession_mm"), validToken);
    assert.deepEqual(login.redirects, [originalPage]);
});

test("a fresh tab opens ordinary login even if an older version persisted an expired token", async () => {
    const app = await browser({ legacyToken: expiredToken });
    app.auth.requireAuthentication();
    assert.equal(app.persistedStorage.has("bsession_mm"), false);
    assert.deepEqual(app.redirects, ["/c/Login"]);
});

test("a fresh tab inherits a live session and uses it for its first API request", async () => {
    const tabGroup = randomUUID();
    const active = await browser({ token: validToken, tabGroup });
    const fresh = await browser({ tabGroup, response: apiResponse(200) });
    try {
        fresh.auth.requireAuthentication();
        await fresh.session.fetch("/api/groups");
        assert.equal(fresh.requests[0].options.headers.Authorization, "Bearer " + validToken);
        assert.equal(fresh.storage.get("bsession_mm"), validToken);
        assert.equal(fresh.auth.getUserid(), "testuser");
        assert.equal(fresh.persistedStorage.has("bsession_mm"), false);
        assert.deepEqual(fresh.redirects, []);
    } finally {
        active.auth.sessionChannel.close();
        fresh.auth.sessionChannel.close();
    }

    const reopened = await browser({ tabGroup });
    reopened.auth.requireAuthentication();
    assert.deepEqual(reopened.redirects, ["/c/Login"]);
});

test("an expired tab cannot pass its session to a fresh tab", async () => {
    const tabGroup = randomUUID();
    const expired = await browser({ token: expiredToken, tabGroup });
    const fresh = await browser({ tabGroup });
    try {
        fresh.auth.requireAuthentication();
        assert.deepEqual(fresh.redirects, ["/c/Login"]);
    } finally {
        expired.auth.sessionChannel.close();
        fresh.auth.sessionChannel.close();
    }
});

test("an existing tab can recover an updated session for the same account", async () => {
    const tabGroup = randomUUID();
    const active = await browser({ token: validToken, tabGroup });
    const stale = await browser({ token: expiredToken, tabGroup });
    try {
        stale.auth.requireAuthentication();
        assert.equal(stale.storage.get("bsession_mm"), validToken);
        assert.deepEqual(stale.redirects, []);
    } finally {
        active.auth.sessionChannel.close();
        stale.auth.sessionChannel.close();
    }
});

test("logging out in another tab clears this tab's token and opens ordinary login", async () => {
    const app = await browser({ token: validToken });
    app.auth.requireAuthentication();
    assert.deepEqual(app.redirects, []);
    app.browserEvents.storage({ key: "bsession_mm_logout", newValue: "true" });
    assert.equal(app.storage.has("bsession_mm"), false);
    assert.deepEqual(app.redirects, ["/c/Login"]);
});

test("connection failures preserve the session and expose a useful error", async () => {
    const cause = new TypeError("Failed to fetch");
    const app = await browser({ token: validToken, networkError: cause });
    await assert.rejects(app.session.fetch("/api/groups"), error => error.code === "NetworkError" && error.cause === cause);
    assert.equal(app.storage.get("bsession_mm"), validToken);
    assert.deepEqual(app.redirects, []);
});

test("when an expired token's response is hidden by CORS, sign-in still follows", async () => {
    const app = await browser({ token: expiredToken, networkError: new TypeError("Failed to fetch") });
    await assert.rejects(app.session.fetch("/api/groups"), error => error.code === "NetworkError" && error.presented);
    assert.equal(app.storage.has("bsession_mm"), false);
    assert.equal(new URL(app.redirects[0], originalPage).searchParams.get("reason"), "session-expired");
});

test("wrong passwords show the backend credential message without redirecting", async () => {
    const app = await browser({ url: "https://matchmaker.test/c/Login", response: apiResponse(401, null, {
        message: "Username and/or password is invalid.", requestId: "login-request"
    }) });
    await app.submit();
    assert.equal(app.elements.get("form_msg").textContent,
        "Username and/or password is invalid.");
    assert.equal(app.elements.get("login_submit").disabled, false);
    assert.deepEqual(app.redirects, []);
});

test("a connection failure while signing in shows a connection error", async () => {
    const app = await browser({ url: "https://matchmaker.test/c/Login", networkError: new TypeError("Failed to fetch") });
    await app.submit();
    assert.match(app.elements.get("form_msg").textContent, /Check your connection/);
    assert.equal(app.elements.get("login_loading").hidden, true);
    assert.deepEqual(app.redirects, []);
});

test("successful sign-in still refreshes the token and opens the home page", async () => {
    const app = await browser({ url: "https://matchmaker.test/c/Login", response: apiResponse(200, validToken) });
    await app.submit();
    assert.equal(app.elements.get("session_notice").hidden, true);
    assert.equal(app.storage.get("bsession_mm"), validToken);
    assert.equal(app.persistedStorage.has("bsession_mm"), false);
    assert.deepEqual(app.redirects, ["/c/index"]);
});

test("successful sign-in ignores external and looping return destinations", async () => {
    for (const returnTo of ["https://other.test/", "/c/Login.html"]) {
        const url = "https://matchmaker.test/c/Login?reason=session-expired&returnTo=" + encodeURIComponent(returnTo);
        const app = await browser({ url, response: apiResponse(200, validToken) });
        await app.submit();
        assert.deepEqual(app.redirects, ["/c/index"]);
    }
});

test("sign-in displays the server message without a reference instead of a generic status label", async () => {
    const app = await browser({ url: "https://matchmaker.test/c/Login", response: apiResponse(503, null, {
        message: "Sign-in is unavailable while maintenance finishes.", requestId: "signin-request"
    }) });
    await app.submit();
    assert.equal(app.elements.get("form_msg").textContent,
        "Sign-in is unavailable while maintenance finishes.");
    assert.equal(app.elements.get("login_submit").disabled, false);
});
