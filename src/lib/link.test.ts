import assert from "node:assert/strict";
import { test } from "node:test";
import { createSecret, isSecret, toRoomName } from "./link.ts";

test("a cut off key is not taken for a key", () => {
	const secret = createSecret();
	assert.ok(isSecret(secret));
	assert.ok(!isSecret(secret.slice(0, -1)));
	assert.ok(!isSecret(`${secret}.`));
	assert.ok(!isSecret(""));
});

test("room names are safe in a URL path", () => {
	assert.equal(toRoomName("  Team Lunch / Q3?#  "), "Team-Lunch-Q3");
	assert.equal(toRoomName("Büro"), "Büro");
	assert.equal(toRoomName(".."), "");
});
