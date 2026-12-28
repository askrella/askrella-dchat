import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { after, test } from "node:test";
import { encryptMessage, openIdentity, openRoom, type Room } from "./crypto.ts";
import { createSecret, fromBase64, toBase64 } from "./link.ts";

// Minimal browser environment stubs so rooms.ts, relay.ts, and history.ts run end-to-end under node --test.
const storage = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
	configurable: true,
	value: {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: (key: string, value: string) => storage.set(key, value),
		removeItem: (key: string) => storage.delete(key),
		clear: () => storage.clear()
	}
});

const windowListeners = new Map<string, Set<(...args: unknown[]) => void>>();
const addListener = (type: string, listener: (...args: unknown[]) => void) => {
	windowListeners.set(type, (windowListeners.get(type) ?? new Set()).add(listener));
};
const removeListener = (type: string, listener: (...args: unknown[]) => void) => {
	windowListeners.get(type)?.delete(listener);
};
Object.defineProperty(globalThis, "window", {
	configurable: true,
	value: { addEventListener: addListener, removeEventListener: removeListener }
});
Object.defineProperty(globalThis, "addEventListener", { configurable: true, value: addListener });
Object.defineProperty(globalThis, "removeEventListener", { configurable: true, value: removeListener });
Object.defineProperty(globalThis, "document", {
	configurable: true,
	value: { hidden: false, addEventListener: addListener, removeEventListener: removeListener }
});
Object.defineProperty(globalThis, "isSecureContext", { configurable: true, value: true });

// Minimal spec-aligned IndexedDB shim preserving ascending key order (including [roomId, hash] compound keys).
type KeyRange = { lower: unknown[]; upper: unknown[] };
Object.defineProperty(globalThis, "IDBKeyRange", {
	configurable: true,
	value: { bound: (lower: unknown[], upper: unknown[]): KeyRange => ({ lower, upper }) }
});

const compareKeys = (a: unknown, b: unknown): number => {
	if (Array.isArray(a) && Array.isArray(b)) {
		for (let i = 0; i < Math.min(a.length, b.length); i++) {
			const diff = compareKeys(a[i], b[i]);
			if (diff !== 0) return diff;
		}
		return a.length - b.length;
	}
	if (Array.isArray(a) !== Array.isArray(b)) return Array.isArray(a) ? 1 : -1;
	return String(a).localeCompare(String(b));
};

const inRange = (key: unknown, range: KeyRange) =>
	compareKeys(key, range.lower) >= 0 && compareKeys(key, range.upper) <= 0;

const idbStores = new Map<
	string,
	{ keyPath?: string | string[]; rows: Map<string, { key: unknown; value: unknown }> }
>();
const encodeKey = (key: unknown) => JSON.stringify(key);
const keyOf = (keyPath: string | string[] | undefined, value: Record<string, unknown>, explicit?: unknown) =>
	explicit !== undefined
		? explicit
		: Array.isArray(keyPath)
			? keyPath.map(part => value[part])
			: keyPath
				? value[keyPath]
				: undefined;

const idbDatabase = {
	objectStoreNames: { contains: (name: string) => idbStores.has(name) },
	createObjectStore(name: string, options?: { keyPath?: string | string[] }) {
		idbStores.set(name, { keyPath: options?.keyPath, rows: new Map() });
	},
	transaction(_names: string[], _mode: string) {
		const tx: {
			oncomplete?: () => void;
			onabort?: () => void;
			error?: unknown;
			objectStore: (name: string) => unknown;
		} = {
			objectStore(name: string) {
				const store = idbStores.get(name)!;
				const makeReq = <T>(result: T) => {
					const req: { result: T; onsuccess?: () => void } = { result };
					queueMicrotask(() => req.onsuccess?.());
					return req;
				};
				return {
					get: (key: unknown) => makeReq(store.rows.get(encodeKey(key))?.value),
					getAll: (range?: KeyRange) => {
						const entries = [...store.rows.values()]
							.filter(({ key }) => !range || inRange(key, range))
							.sort((a, b) => compareKeys(a.key, b.key))
							.map(({ value }) => structuredClone(value));
						return makeReq(entries);
					},
					put: (value: Record<string, unknown>, explicitKey?: unknown) => {
						const key = keyOf(store.keyPath, value, explicitKey);
						store.rows.set(encodeKey(key), { key, value: structuredClone(value) });
						return makeReq(key);
					},
					delete: (target: unknown) => {
						if (target && typeof target === "object" && "lower" in target && "upper" in target) {
							for (const [encoded, { key }] of store.rows) {
								if (inRange(key, target as KeyRange)) store.rows.delete(encoded);
							}
						} else {
							store.rows.delete(encodeKey(target));
						}
						return makeReq(undefined);
					}
				};
			}
		};
		// Let microtask-based onsuccess callbacks inside the transaction finish before firing oncomplete.
		setTimeout(() => tx.oncomplete?.(), 0);
		return tx;
	}
};

Object.defineProperty(globalThis, "indexedDB", {
	configurable: true,
	value: {
		open() {
			const req: { result: typeof idbDatabase; onupgradeneeded?: () => void; onsuccess?: () => void } = {
				result: idbDatabase
			};
			queueMicrotask(() => {
				req.onupgradeneeded?.();
				req.onsuccess?.();
			});
			return req;
		}
	}
});

// Controllable WebSocket stub so tests can inject relay frames and inspect outbound messages.
const originalSetInterval = globalThis.setInterval;
const intervals: ReturnType<typeof setInterval>[] = [];
Object.defineProperty(globalThis, "setInterval", {
	configurable: true,
	value: (...args: Parameters<typeof setInterval>) => {
		const timer = originalSetInterval(...args);
		timer.unref();
		intervals.push(timer);
		return timer;
	}
});

class FakeWebSocket {
	static OPEN = 1;
	static CLOSED = 3;
	static latest?: FakeWebSocket;
	url: string;
	readyState = FakeWebSocket.OPEN;
	bufferedAmount = 0;
	sent: unknown[][] = [];
	onmessage?: (event: { data: string }) => void;
	onclose?: () => void;
	constructor(url: string) {
		this.url = url;
		FakeWebSocket.latest = this;
	}
	send(data: string) {
		this.sent.push(JSON.parse(data) as unknown[]);
	}
	close() {
		this.readyState = FakeWebSocket.CLOSED;
	}
	receive(frame: unknown[]) {
		this.onmessage?.({ data: JSON.stringify(frame) });
	}
}

const realWebSocket = globalThis.WebSocket;
process.env.VITE_RELAY = "wss://relay.test";
Object.defineProperty(globalThis, "WebSocket", { configurable: true, value: FakeWebSocket });

const roomsModule = await import("./rooms.ts");
const historyModule = await import("./history.ts");
const lastRoomModule = await import("./lastRoom.ts");
const relayModule = await import("./relay.ts");

after(() => {
	// Stop timers created by the fake WebSocket and restore globals.
	intervals.forEach(clearInterval);
	FakeWebSocket.latest?.close();
	Object.defineProperty(globalThis, "setInterval", { configurable: true, value: originalSetInterval });
	Object.defineProperty(globalThis, "WebSocket", { configurable: true, value: realWebSocket });
});

const wait = (ms = 40) => new Promise(resolve => setTimeout(resolve, ms));

const payloadHash = (payload: string) => createHash("sha256").update(payload).digest("hex");

/** Re-encrypts an existing signed message under a fresh AES-GCM IV and returns [higherHash, lowerHash] deterministically. */
async function twoCiphertextsSameId(room: Room, payload: string): Promise<[string, string]> {
	const packed = fromBase64(payload);
	const aad = new TextEncoder().encode(`dchat v2 ${room.id}`);
	const plain = new Uint8Array(
		await crypto.subtle.decrypt(
			{ name: "AES-GCM", iv: packed.slice(0, 12), additionalData: aad },
			room.key,
			packed.slice(12)
		)
	);
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const encrypted = new Uint8Array(
		await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, room.key, plain)
	);
	const other = toBase64(new Uint8Array([...iv, ...encrypted]));
	return payloadHash(payload) > payloadHash(other) ? [payload, other] : [other, payload];
}

test("enterRoom does not persist unknown unlocked rooms on GET and verifies passphrase check on locked rooms", async () => {
	const secret = createSecret();
	// Unknown unlocked link: must NOT save to localStorage or open immediately.
	assert.equal(await roomsModule.enterRoom("Unconfirmed", secret), undefined);
	assert.equal(storage.get("dchat:rooms"), undefined);

	// Explicit creation saves the room, and enterRoom opens it.
	roomsModule.createRoom("Unconfirmed", secret);
	const openId = await roomsModule.enterRoom("Unconfirmed", secret);
	assert.ok(openId);

	// Locked room decoy check: unlock decoy passphrase, then try opening genuine link with a different check.
	const lockedSecret = createSecret();
	const decoyHash = await roomsModule.createLockedRoom("Secret-Room", lockedSecret, "decoy passphrase words");
	const genuineRoom = await openRoom("Secret-Room", lockedSecret, createSecret());
	assert.notEqual(genuineRoom.hash, decoyHash);
	assert.equal(await roomsModule.enterRoom("Secret-Room", genuineRoom.hash), undefined);
	assert.ok(await roomsModule.enterRoom("Secret-Room", decoyHash));

	await roomsModule.forgetRoom(openId);
	const decoyId = (await roomsModule.enterRoom("Secret-Room", decoyHash))!;
	await roomsModule.forgetRoom(decoyId);
});

test("forgetRoom clears drafts, last-room, and IndexedDB even with queued frames", async () => {
	const secret = createSecret();
	roomsModule.createRoom("Cleanup-Room", secret);
	const roomId = (await roomsModule.enterRoom("Cleanup-Room", secret))!;

	lastRoomModule.saveLastRoom(roomId);
	roomsModule.setDraft(roomId, "private unsent draft");
	assert.equal(roomsModule.getDraft(roomId), "private unsent draft");

	const room = await openRoom("Cleanup-Room", secret);
	const identity = await openIdentity(createSecret());
	const payload = await encryptMessage(room, identity, "Ada", "hello");
	FakeWebSocket.latest!.receive(["hello", "store-cleanup"]);
	await wait();
	FakeWebSocket.latest!.receive(["messages", roomId, 1, [payload]]);

	// Forget immediately while the inbound message frame is still queued/processing.
	await roomsModule.forgetRoom(roomId);
	await wait();

	assert.equal(roomsModule.getDraft(roomId), "");
	assert.equal(lastRoomModule.loadLastRoom(), null);
	assert.deepEqual(await historyModule.loadMessages(roomId), []);
	assert.equal(await historyModule.loadPosition(roomId), undefined);
});

test("client relay ignores repeated hello frames, invalid cursors, and unvalidated payloads", async () => {
	const secret = createSecret();
	roomsModule.createRoom("Hardened-Relay", secret);
	const roomId = (await roomsModule.enterRoom("Hardened-Relay", secret))!;
	const ws = FakeWebSocket.latest!;
	ws.sent.length = 0;

	// Second hello on the same already-greeted socket must be ignored (no repeated joins).
	ws.receive(["hello", "store-2"]);
	ws.receive(["hello", "store-3"]);
	await wait();
	assert.equal(ws.sent.filter(([type]) => type === "join").length, 0);

	// Invalid cursor (non-safe-integer) and non-base64 / undecryptable payloads must NOT persist to IndexedDB.
	ws.receive(["messages", roomId, 1.5, ["!not-base64!"]]);
	ws.receive(["messages", roomId, 1e20, ["aGk="]]);
	ws.receive(["messages", roomId, 1, ["!not-base64!", "aGk="]]);
	await wait();

	assert.deepEqual(await historyModule.loadMessages(roomId), []);
	const pos = await historyModule.loadPosition(roomId);
	assert.ok(pos === undefined || (Number.isSafeInteger(pos.last) && pos.last >= 0));

	await roomsModule.forgetRoom(roomId);
});

test("duplicate message.id payloads are rejected and arrival order is preserved on IndexedDB reload", async () => {
	const secret = createSecret();
	roomsModule.createRoom("Integrity-Room", secret);
	const roomId = (await roomsModule.enterRoom("Integrity-Room", secret))!;
	const room = await openRoom("Integrity-Room", secret);
	const ada = await openIdentity(createSecret());
	const bob = await openIdentity(createSecret());

	const [first, duplicateWithLowerHash] = await twoCiphertextsSameId(
		room,
		await encryptMessage(room, ada, "Ada", "first")
	);
	const second = await encryptMessage(room, bob, "Bob", "second");

	FakeWebSocket.latest!.receive(["messages", roomId, 1, [first]]);
	await wait();
	FakeWebSocket.latest!.receive(["messages", roomId, 2, [duplicateWithLowerHash, second]]);
	await wait();

	const stored = await historyModule.loadMessages(roomId);
	// Only the first payload for Ada's message id and Bob's second message are stored, in arrival order.
	assert.deepEqual(
		stored.map(item => item.payload),
		[first, second]
	);
	assert.ok((stored[0]!.order ?? 0) < (stored[1]!.order ?? 0));

	// Simulate relay database replacement (!sameStore): recovery must replay only accepted messages in arrival order
	// and defer saving the new storeId until all replayed messages are confirmed so interrupted recoveries resume.
	const ws = FakeWebSocket.latest!;
	ws.onclose?.();
	await wait(2100);
	const reconnected = FakeWebSocket.latest!;
	reconnected.receive(["hello", "fresh-store-after-reset"]);
	await wait(100);
	const replayed = reconnected.sent.filter(([type, id]) => type === "send" && id === roomId).map(([, , p]) => p);
	assert.deepEqual(replayed, [first, second]);

	// Echo back only the first message: position must NOT yet advance to the new storeId.
	reconnected.receive(["messages", roomId, 1, [first]]);
	await wait();
	assert.notEqual((await historyModule.loadPosition(roomId))?.storeId, "fresh-store-after-reset");

	// Echo back the second (final) message: now the new storeId is persisted.
	reconnected.receive(["messages", roomId, 2, [second]]);
	await wait();
	assert.deepEqual(await historyModule.loadPosition(roomId), {
		roomId,
		storeId: "fresh-store-after-reset",
		last: 2
	});

	await roomsModule.forgetRoom(roomId);
	void relayModule;
});

test("joining 250 saved rooms on hello does not drop the connection", async () => {
	const secret = createSecret();
	const ids: string[] = [];
	for (let i = 0; i < 250; i++) {
		const name = `Room-${i}`;
		roomsModule.createRoom(name, secret);
		ids.push((await roomsModule.enterRoom(name, secret))!);
	}
	const ws = FakeWebSocket.latest!;
	ws.onclose?.();
	await wait(2100);
	const fresh = FakeWebSocket.latest!;
	fresh.receive(["hello", "store-250"]);
	// Simulate immediate empty catch-up responses for all 250 rooms arriving while joins are queued.
	for (const id of ids) fresh.receive(["messages", id, 0, []]);
	await wait(200);
	// Connection must remain open (not dropped after 200 frames).
	assert.equal(fresh.readyState, FakeWebSocket.OPEN);
	assert.equal(FakeWebSocket.latest, fresh);

	for (const id of ids) await roomsModule.forgetRoom(id);
});
