import assert from "node:assert/strict";
import { test } from "node:test";
import { decryptMessage, encryptMessage, openIdentity, openRoom, stretchPassphrase, type Room } from "./crypto.ts";
import { MAX_PAYLOAD_LENGTH } from "./limits.ts";
import { createSecret, fromBase64, parseHash, toBase64 } from "./link.ts";

const secret = createSecret();
const room = await openRoom("team", secret);
const ada = await openIdentity(createSecret());

/** Decrypts, lets the callback change the plain bytes and encrypts again: what a room member could do. */
async function tamperAsMember(payload: string, change: (plain: Uint8Array) => void, target: Room = room) {
	const packed = fromBase64(payload);
	const options = (id: string) => ({
		name: "AES-GCM",
		iv: packed.slice(0, 12),
		additionalData: new TextEncoder().encode(`dchat v2 ${id}`)
	});
	const plain = new Uint8Array(await crypto.subtle.decrypt(options(room.id), room.key, packed.slice(12)));
	change(plain);
	const encrypted = new Uint8Array(await crypto.subtle.encrypt(options(target.id), target.key, plain));
	return toBase64(new Uint8Array([...packed.slice(0, 12), ...encrypted]));
}

test("a message survives the round trip for everyone with the same link", async () => {
	const sameRoom = await openRoom("team", secret);
	const payload = await encryptMessage(room, ada, "Ada", "Grüße 👋");
	const message = await decryptMessage(sameRoom, payload);

	assert.equal(sameRoom.id, room.id);
	assert.equal(message?.text, "Grüße 👋");
	assert.equal(message.author, "Ada");
	assert.equal(message.sender, ada.sender);
	assert.ok(message.id.startsWith(`${ada.sender}:`));
});

test("another secret or room name gives another room and cannot read it", async () => {
	const payload = await encryptMessage(room, ada, "Ada", "hi");
	for (const other of [await openRoom("team", createSecret()), await openRoom("other", secret)]) {
		assert.notEqual(other.id, room.id);
		assert.equal(await decryptMessage(other, payload), null);
	}
});

test("a room with a passphrase needs the link and the passphrase", async () => {
	const open = async (name: string, key: string, passphrase: string) =>
		openRoom(name, key, await stretchPassphrase(name, key, passphrase));
	const locked = await open("team", secret, "vier zufällige Wörter");
	const payload = await encryptMessage(locked, ada, "Ada", "hi");

	assert.ok(locked.locked && !room.locked);
	assert.equal(parseHash(locked.hash).secret, secret);
	const same = await open("team", secret, " vier zufa\u0308llige  Wörter ");
	assert.deepEqual([same.id, same.hash], [locked.id, locked.hash]);
	assert.equal((await decryptMessage(same, payload))?.text, "hi");

	const others = {
		"no passphrase": room,
		"wrong passphrase": await open("team", secret, "vier zufällige Worte"),
		"wrong key": await open("team", createSecret(), "vier zufällige Wörter")
	};
	for (const [name, other] of Object.entries(others)) {
		assert.notEqual(other.id, locked.id, name);
		assert.equal(await decryptMessage(other, payload), null, name);
	}
});

test("links and rooms from before passphrases stay the same", async () => {
	const { id, hash } = await openRoom("Friday-dinner", "k9P2mV8xQ4rT7wN1bL6cF3hJ0yD5sA8eZ2uG9vX4mR1");
	assert.equal(id, "96b0b83b2404c1f0b48a457d680da2cfc8c050c5c2a689da72c5b3821b191c36");
	assert.equal(hash, "k9P2mV8xQ4rT7wN1bL6cF3hJ0yD5sA8eZ2uG9vX4mR1");
});

test("the relay cannot change a message", async () => {
	const payload = await encryptMessage(room, ada, "Ada", "hi");
	const packed = fromBase64(payload);
	for (const position of [0, 12, packed.length - 1]) {
		const changed = packed.slice();
		changed[position]! ^= 1;
		assert.equal(await decryptMessage(room, toBase64(changed)), null);
	}
	assert.equal(await decryptMessage(room, "not base64!"), null);
	assert.equal(await decryptMessage(room, ""), null);
});

test("a room member cannot write as someone else", async () => {
	const payload = await encryptMessage(room, ada, "Ada", "hi");
	const bodyLength = new DataView((await decryptedBytes(payload)).buffer).getUint32(0);
	const publicKeyAt = 4 + bodyLength;
	const signatureAt = publicKeyAt + 32 + 1952;

	assert.ok(await decryptMessage(room, await tamperAsMember(payload, () => {})), "unchanged stays valid");
	const targets = {
		text: 4 + 10,
		"Ed25519 key": publicKeyAt,
		"ML-DSA key": publicKeyAt + 32,
		"Ed25519 signature": signatureAt,
		"ML-DSA signature": signatureAt + 64
	};
	for (const [name, position] of Object.entries(targets)) {
		const forged = await tamperAsMember(payload, plain => void (plain[position]! ^= 1));
		assert.equal(await decryptMessage(room, forged), null, name);
	}
});

test("a room member cannot get around the limits of the form", async () => {
	assert.equal(await decryptMessage(room, await encryptMessage(room, ada, "A".repeat(41), "hi")), null);
	assert.equal(await decryptMessage(room, await encryptMessage(room, ada, "Ada", "x".repeat(8001))), null);
	const longest = await encryptMessage(room, ada, "Ada", "漢".repeat(8000));
	assert.ok(longest.length <= MAX_PAYLOAD_LENGTH);
	assert.ok(await decryptMessage(room, longest));

	const payload = await encryptMessage(room, ada, "Ada", "hi");
	const hidden = await tamperAsMember(payload, plain => void (plain[plain.length - 1] = 1));
	assert.equal(await decryptMessage(room, hidden), null, "data hidden in the padding");
});

test("a signed message cannot be carried into another room", async () => {
	const other = await openRoom("other", createSecret());
	const payload = await encryptMessage(room, ada, "Ada", "yes, do it");
	assert.equal(await decryptMessage(other, await tamperAsMember(payload, () => {}, other)), null);
});

test("messages of similar length have the same size", async () => {
	const sizes = ["", "ok", "x".repeat(400)].map(async text => (await encryptMessage(room, ada, "Ada", text)).length);
	assert.equal(new Set(await Promise.all(sizes)).size, 1);
});

test("room names with NUL or control characters are rejected", async () => {
	await assert.rejects(() => openRoom("Friday-dinner\0", secret));
	await assert.rejects(() => openRoom("team\nname", secret));
	await assert.rejects(() => openRoom("", secret));
});

test("author names strip directional overrides and invisible blanks and cannot be empty", async () => {
	const reversed = await decryptMessage(room, await encryptMessage(room, ada, "\u202eaniM", "hi"));
	assert.equal(reversed?.author, "aniM");

	const blankSuffixed = await decryptMessage(room, await encryptMessage(room, ada, "Mina\u2800\u200b", "hi"));
	assert.equal(blankSuffixed?.author, "Mina");

	// Persian ZWNJ stays visible in real names, while standalone ZWNJ/ZWJ/fillers are rejected.
	const persian = await decryptMessage(room, await encryptMessage(room, ada, "علی\u200cرضا", "hi"));
	assert.equal(persian?.author, "علی\u200cرضا");

	const onlyInvisible = await decryptMessage(room, await encryptMessage(room, ada, " \u2800\u202e\u200b ", "hi"));
	assert.equal(onlyInvisible, null);
	for (const blank of ["\u00ad", "\u034f", "\u200c", "\u200d", "\u3164", "\ufe0f"]) {
		assert.equal(await decryptMessage(room, await encryptMessage(room, ada, blank, "hi")), null);
	}
});

async function decryptedBytes(payload: string) {
	let copy = new Uint8Array();
	await tamperAsMember(payload, plain => void (copy = plain.slice()));
	return copy;
}
