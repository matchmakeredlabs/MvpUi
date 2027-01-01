// Run with: node --experimental-vm-modules --test tests/password-requirements.test.cjs
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

async function policy() {
    const context = vm.createContext({});
    const module = new vm.SourceTextModule(readFileSync(
        path.join(__dirname, "../c/script/mm-password-requirements.js"), "utf8"
    ), { context });
    await module.link(() => new vm.SourceTextModule("export default {};", { context }));
    await module.evaluate();
    return module.namespace;
}

test("each displayed requirement responds independently as a password is typed and deleted", async () => {
    const { passwordRequirements } = await policy();
    const states = (password) => Array.from(passwordRequirements, (rule) => rule.test(password));
    assert.deepEqual(states(""), [false, false, false, false, false]);
    assert.deepEqual(states("a"), [false, false, true, false, false]);
    assert.deepEqual(states("aA"), [false, true, true, false, false]);
    assert.deepEqual(states("aA1"), [false, true, true, true, false]);
    assert.deepEqual(states("aA1!"), [false, true, true, true, true]);
    assert.deepEqual(states("aA1!abcd"), [true, true, true, true, true]);
    assert.deepEqual(states("aA1abcd"), [false, true, true, true, false]);
});

test("submission explains the missing requirement", async () => {
    const { getPasswordError } = await policy();
    for (const [password, message] of [
        ["Ab1!", "Password must be at least 8 characters long."],
        ["abcdef1!", "Password must contain at least one uppercase letter."],
        ["ABCDEF1!", "Password must contain at least one lowercase letter."],
        ["Abcdefg!", "Password must contain at least one digit."],
        ["Abcdefg1", "Password must contain at least one special character."],
    ]) assert.equal(getPasswordError(password), message);
    assert.equal(getPasswordError("Abcdef1!"), "");
});

test("boundary whitespace is an error, while interior whitespace follows backend rules", async () => {
    const { getPasswordError, passwordRequirements } = await policy();
    for (const whitespace of [" ", "\t", "\r", "\n", "\u0085", "\u00a0", "\u2028", "\u2029"]) {
        assert.equal(getPasswordError(whitespace + "Abcdef1!"), "Password may not begin or end with whitespace.");
        assert.equal(getPasswordError("Abcdef1!" + whitespace), "Password may not begin or end with whitespace.");
    }
    assert.equal(getPasswordError("Abcd ef1"), "");
    assert.equal(passwordRequirements.length, 5);
    assert.ok(passwordRequirements.every((rule) => !/whitespace|current|old/i.test(rule.label)));
});

test("Unicode letters, decimal digits, and UTF-16 characters follow the backend policy", async () => {
    const { getPasswordError, passwordRequirements } = await policy();
    assert.equal(getPasswordError("Ééabcde١!"), "");
    assert.equal(getPasswordError("Ééabcde١"), "Password must contain at least one special character.");
    assert.equal(getPasswordError("Ééabcde²"), "Password must contain at least one digit.");
    // The backend uses char.IsUpper on UTF-16 code units, not Unicode code points.
    assert.equal(passwordRequirements[1].test("\u{10400}"), false);
    assert.equal(passwordRequirements[4].test("\u{10400}"), true);
});
