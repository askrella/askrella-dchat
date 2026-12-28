// Browser only, loaded with import(). The frames are described in relay.ts at the top of the repo.
import { bytesToHex } from "@noble/hashes/utils.js";
import { deleteRoom, loadMessages, loadPosition, saveMessages, type StoredMessage } from "./history.ts";
import { MAX_PAYLOAD_LENGTH } from "./limits.ts";

const RECONNECT_MS = 2000;
const HEARTBEAT_MS = 15_000;
const ANSWER_MS = 5000;
const MAX_BATCH = 200;
const MAX_QUEUED_FRAMES = 200;
const MAX_CLIENT_BUFFERED_BYTES = 1_000_000;
const RECOVERY_CHUNK = 20;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

export { database } from "./history.ts";

type Receive = (message: StoredMessage) => Promise<boolean>;

type RoomEntry = { receive: Receive; known: Map<string, StoredMessage> };

const rooms = new Map<string, RoomEntry>();
const statusListeners = new Set<() => void>();
let socket: WebSocket | undefined;
/** Set once the relay has said hello. */
let storeId: string | undefined;
/** Frames and removals are handled one after the other: positions and deletions must stay in order. */
let queue = Promise.resolve();

export const isOnline = () => storeId !== undefined;

export function onStatusChange(listener: () => void) {
	statusListeners.add(listener);
}

const send = (frame: unknown[], target = socket) => {
	if (storeId && target && target === socket && target.readyState === WebSocket.OPEN) {
		target.send(JSON.stringify(frame));
	}
};

async function hashOf(payload: string) {
	return bytesToHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload))));
}

function connect() {
	const relayUrl = typeof import.meta.env !== "undefined" ? import.meta.env.VITE_RELAY : process.env.VITE_RELAY!;
	const current = new WebSocket(relayUrl);
	socket = current;
	let answerTimer: ReturnType<typeof setTimeout>;
	let queuedFrames = 0;

	// Does not wait for the close event: without a network that takes minutes.
	function drop() {
		if (socket !== current) return;
		socket = undefined;
		storeId = undefined;
		clearInterval(heartbeat);
		clearTimeout(answerTimer);
		removeEventListener("offline", drop);
		document.removeEventListener("visibilitychange", check);
		current.close();
		statusListeners.forEach(listener => listener());
		setTimeout(connect, RECONNECT_MS);
	}

	function check() {
		if (document.hidden) return;
		clearTimeout(answerTimer);
		answerTimer = setTimeout(drop, ANSWER_MS);
		send(["ping"], current);
	}

	const heartbeat = setInterval(check, HEARTBEAT_MS);
	addEventListener("offline", drop);
	// Phones cut the connection of a page in the background without telling it.
	document.addEventListener("visibilitychange", check);
	current.onclose = drop;
	current.onmessage = ({ data }) => {
		clearTimeout(answerTimer);
		if (++queuedFrames > MAX_QUEUED_FRAMES) return drop();
		queue = queue
			.then(() => handle(current, String(data)))
			.catch(error => console.error("Relay frame", error))
			.finally(() => {
				queuedFrames--;
			});
	};
}

async function handle(from: WebSocket, data: string) {
	if (from !== socket) return;
	const frame: unknown = JSON.parse(data);
	if (!Array.isArray(frame)) return;
	const [type, id, last, payloads] = frame as unknown[];

	if (type === "hello" && typeof id === "string") {
		// Accept only one hello per connection so a rogue relay cannot repeatedly trigger full history reloads.
		if (storeId !== undefined || id.length === 0 || id.length > 128) return;
		storeId = id;
		statusListeners.forEach(listener => listener());
		for (const roomId of [...rooms.keys()]) await join(roomId, from);
	}
	if (
		type === "messages" &&
		typeof id === "string" &&
		Number.isSafeInteger(last) &&
		(last as number) >= 0 &&
		Array.isArray(payloads) &&
		payloads.length <= MAX_BATCH
	) {
		await receive(from, id, last as number, payloads);
	}
}

async function replay(from: WebSocket, roomId: string, room: RoomEntry, messages: StoredMessage[]) {
	for (let i = 0; i < messages.length; i++) {
		if (from !== socket || rooms.get(roomId) !== room || from.readyState !== WebSocket.OPEN) return;
		const { payload } = messages[i]!;
		if (payload.length > MAX_PAYLOAD_LENGTH || !BASE64.test(payload)) continue;
		send(["send", roomId, payload], from);
		if ((i + 1) % RECOVERY_CHUNK === 0 && from.bufferedAmount > MAX_CLIENT_BUFFERED_BYTES) {
			while (from === socket && rooms.get(roomId) === room && from.bufferedAmount > MAX_CLIENT_BUFFERED_BYTES) {
				await new Promise(resolve => setTimeout(resolve, 25));
			}
		}
	}
}

async function join(roomId: string, from = socket) {
	const room = rooms.get(roomId);
	if (!room) return;
	// In this order: another tab may store something in between, and then the position must be the older one.
	const position = await loadPosition(roomId);
	await load(roomId, room);
	if (!storeId || !from || from !== socket || rooms.get(roomId) !== room) return;
	const validCursor = position !== undefined && Number.isSafeInteger(position.last) && position.last >= 0;
	const sameStore = validCursor && position.storeId === storeId;
	send(["join", roomId, sameStore ? position.last : 0], from);
	// A relay with another database may have lost messages: whoever still has them brings them back in arrival order.
	const toReplay = [...room.known.values()]
		.filter(({ waiting }) => waiting || !sameStore)
		.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.receivedAt - b.receivedAt);
	if (toReplay.length > 0) void replay(from, roomId, room, toReplay);
}

/** Another tab may have stored or confirmed messages while this one had no connection. */
async function load(roomId: string, room: RoomEntry) {
	const stored = await loadMessages(roomId);
	for (const message of stored) {
		if (rooms.get(roomId) !== room) return;
		const known = room.known.get(message.hash);
		if (known && (!known.waiting || message.waiting)) continue;
		if (await room.receive(message)) room.known.set(message.hash, message);
	}
}

async function receive(from: WebSocket, roomId: string, last: number, payloads: unknown[]) {
	const currentStore = storeId;
	const room = rooms.get(roomId);
	if (!room || !currentStore || from !== socket) return;
	const changed: StoredMessage[] = [];
	const seenHashes = new Set<string>();
	for (const payload of payloads) {
		if (typeof payload !== "string" || payload.length > MAX_PAYLOAD_LENGTH || !BASE64.test(payload)) continue;
		const hash = await hashOf(payload);
		if (rooms.get(roomId) !== room || storeId !== currentStore || from !== socket) return;
		if (seenHashes.has(hash)) continue;
		seenHashes.add(hash);
		const known = room.known.get(hash);
		if (known && !known.waiting) continue;
		const message: StoredMessage = {
			roomId,
			hash,
			payload,
			receivedAt: known?.receivedAt ?? Date.now(),
			order: known?.order,
			waiting: false
		};
		// Verify decryption and message.id uniqueness before persisting so hostile relays/peers cannot poison IndexedDB.
		const accepted = await room.receive(message);
		if (rooms.get(roomId) !== room || storeId !== currentStore || from !== socket) return;
		if (!accepted) continue;
		changed.push(message);
	}
	if (rooms.get(roomId) !== room || storeId !== currentStore || from !== socket) return;
	// Position 0 confirms a message out of order.
	const position = last > 0 ? { roomId, storeId: currentStore, last } : undefined;
	if (changed.length > 0 || position) await saveMessages(changed, position);
	if (rooms.get(roomId) !== room) return;
	changed.forEach(message => room.known.set(message.hash, message));
}

export async function publish(roomId: string, payload: string) {
	const room = rooms.get(roomId);
	if (!room) return;
	const message: StoredMessage = {
		roomId,
		hash: await hashOf(payload),
		payload,
		receivedAt: Date.now(),
		waiting: true
	};
	const task = queue.then(async () => {
		if (rooms.get(roomId) !== room) return;
		await saveMessages([message]);
		if (rooms.get(roomId) !== room) return;
		room.known.set(message.hash, message);
		await room.receive(message);
		if (rooms.get(roomId) !== room) return;
		send(["send", roomId, payload]);
	});
	queue = task.catch(() => {});
	await task;
}

/**
 * Calls back for every stored and new message, and again when the relay has confirmed a waiting one.
 * Resolves once the stored ones are through.
 */
export async function subscribe(roomId: string, onMessage: Receive) {
	const room: RoomEntry = { receive: onMessage, known: new Map() };
	rooms.set(roomId, room);
	const task = queue.then(async () => {
		if (rooms.get(roomId) === room) await join(roomId);
	});
	queue = task.catch(() => {});
	await task;
}

export function unsubscribe(roomId: string) {
	rooms.delete(roomId);
	send(["leave", roomId]);
}

/** Also deletes the copy in this browser, serialized after any queued inbound frames. */
export async function forget(roomId: string) {
	unsubscribe(roomId);
	const removal = queue.then(async () => {
		// Skip deleting if the user reopened the room before this queued deletion ran.
		if (!rooms.has(roomId)) await deleteRoom(roomId);
	});
	queue = removal.catch(() => {});
	await removal;
}

connect();
