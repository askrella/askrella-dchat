import assert from "node:assert/strict";
import { test } from "node:test";
import {
	cleanAuthorName,
	createSecret,
	isSecret,
	isValidRoomName,
	MAX_ROOM_NAME_LENGTH,
	parseHash,
	tidyPassphrase,
	toHash,
	toRoomName
} from "./link.ts";

test("a cut off key is not taken for a key", () => {
	const secret = createSecret();
	assert.ok(isSecret(secret));
	assert.ok(!isSecret(secret.slice(0, -1)));
	assert.ok(!isSecret(`${secret}.`));
	assert.ok(!isSecret(""));
});

test("a link says whether the room has a passphrase", () => {
	const secret = createSecret();
	assert.deepEqual(parseHash(toHash(secret)), { mark: "", check: undefined, secret });
	assert.deepEqual(parseHash(toHash(secret, "-_")), { mark: "p-_.", check: "-_", secret });
	// A key that happens to start like the mark is still a key.
	assert.equal(parseHash(`pab${secret.slice(3)}`).secret, `pab${secret.slice(3)}`);
});

test("a cut off link to a room with a passphrase does not open one without", () => {
	const hash = toHash(createSecret(), "ab");
	for (let length = 0; length < hash.length; length++) {
		assert.ok(!isSecret(parseHash(hash.slice(0, length)).secret), `${length} characters`);
	}
});

test("a passphrase is the same on every keyboard", () => {
	assert.equal(tidyPassphrase("  Gru\u0308ner\u00a0 Tee "), "Gr\u00fcner Tee");
	assert.notEqual(tidyPassphrase("Tee"), tidyPassphrase("tee"));
});

test("room names are safe in a URL path", () => {
	assert.equal(toRoomName("  Team Lunch / Q3?#  "), "Team-Lunch-Q3");
	assert.equal(toRoomName("Büro"), "Büro");
	assert.equal(toRoomName(".."), "");
});

test("invalid room names with control characters or excessive length are rejected", () => {
	assert.ok(isValidRoomName("Friday-dinner"));
	assert.ok(isValidRoomName("Büro"));
	assert.ok(!isValidRoomName(""));
	assert.ok(!isValidRoomName("Friday-dinner\0"));
	assert.ok(!isValidRoomName("line\nbreak"));
	assert.ok(!isValidRoomName("a".repeat(MAX_ROOM_NAME_LENGTH + 1)));
});

test("cleanAuthorName preserves visible names including Persian ZWNJ and rejects invisible-only input", () => {
	assert.equal(cleanAuthorName("  Ada  "), "Ada");
	assert.equal(cleanAuthorName("علی\u200cرضا"), "علی\u200cرضا");
	assert.equal(cleanAuthorName("\u202eaniM"), "aniM");
	for (const invisible of ["", "   ", "\u3164", "\u2800", "\u200e", "\u200c", "\u200d", "\u00ad"]) {
		assert.equal(cleanAuthorName(invisible), "", JSON.stringify(invisible));
	}
});
