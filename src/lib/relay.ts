// Browser only, loaded with import(). The frames are described in relay.ts at the top of the repo.
import { bytesToHex } from "@noble/hashes/utils.js";
import { deleteRoom, loadMessages, loadPosition, saveMessages, type StoredMessage } from "./history";
import { MAX_PAYLOAD_LENGTH } from "./limits";

const RECONNECT_MS = 2000;
const HEARTBEAT_MS = 15_000;
const ANSWER_MS = 5000;

export { database } from "./history";

type Receive = (message: StoredMessage) => Promise<void>;

const rooms = new Map<string, { receive: Receive; known: Map<string, StoredMessage> }>();
const statusListeners = new Set<() => void>();
let socket: WebSocket | undefined;
/** Set once the relay has said hello. */
let storeId: string | undefined;
/** Frames are handled one after the other: positions must be saved in order. */
let queue = Promise.resolve();

export const isOnline = () => storeId !== undefined;

export function onStatusChange(listener: () => void) {
	statusListeners.add(listener);
}

const send = (frame: unknown[]) => {
	if (storeId && socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(frame));
};

async function hashOf(payload: string) {
	return bytesToHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload))));
}

function connect() {
	const current = new WebSocket(import.meta.env.VITE_RELAY);
	socket = current;
	let answerTimer: ReturnType<typeof setTimeout>;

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
		send(["ping"]);
	}

	const heartbeat = setInterval(check, HEARTBEAT_MS);
	addEventListener("offline", drop);
	// Phones cut the connection of a page in the background without telling it.
	document.addEventListener("visibilitychange", check);
	current.onclose = drop;
	current.onmessage = ({ data }) => {
		clearTimeout(answerTimer);
		queue = queue.then(() => handle(current, String(data))).catch(error => console.error("Relay frame", error));
	};
}

async function handle(from: WebSocket, data: string) {
	if (from !== socket) return;
	const frame: unknown = JSON.parse(data);
	if (!Array.isArray(frame)) return;
	const [type, id, last, payloads] = frame as unknown[];

	if (type === "hello" && typeof id === "string") {
		storeId = id;
		statusListeners.forEach(listener => listener());
		await Promise.all([...rooms.keys()].map(join));
	}
	if (type === "messages" && typeof id === "string" && typeof last === "number" && Array.isArray(payloads)) {
		await receive(id, last, payloads);
	}
}

async function join(roomId: string) {
	// In this order: another tab may store something in between, and then the position must be the older one.
	const position = await loadPosition(roomId);
	await load(roomId);
	const known = rooms.get(roomId)?.known;
	if (!storeId || !known) return;
	const sameStore = position?.storeId === storeId;
	send(["join", roomId, sameStore ? position.last : 0]);
	// A relay with another database may have lost messages: whoever still has them brings them back.
	known.forEach(({ payload, waiting }) => (waiting || !sameStore) && send(["send", roomId, payload]));
}

/** Another tab may have stored messages while this one had no connection. */
async function load(roomId: string) {
	const stored = await loadMessages(roomId);
	const room = rooms.get(roomId);
	const unknown = stored.filter(({ hash }) => !room?.known.has(hash));
	await deliver(roomId, unknown);
}

async function deliver(roomId: string, messages: StoredMessage[]) {
	const room = rooms.get(roomId);
	if (!room) return;
	messages.forEach(message => room.known.set(message.hash, message));
	await Promise.all(messages.map(room.receive));
}

async function receive(roomId: string, last: number, payloads: unknown[]) {
	const room = rooms.get(roomId);
	if (!room || !storeId) return;
	const changed: StoredMessage[] = [];
	for (const payload of payloads) {
		if (typeof payload !== "string" || payload.length > MAX_PAYLOAD_LENGTH) continue;
		const hash = await hashOf(payload);
		const known = room.known.get(hash);
		if (known && !known.waiting) continue;
		changed.push({ roomId, hash, payload, receivedAt: known?.receivedAt ?? Date.now(), waiting: false });
	}
	// Position 0 confirms a message out of order.
	await saveMessages(changed, last > 0 ? { roomId, storeId, last } : undefined);
	await deliver(roomId, changed);
}

export async function publish(roomId: string, payload: string) {
	const message = { roomId, hash: await hashOf(payload), payload, receivedAt: Date.now(), waiting: true };
	await saveMessages([message]);
	await deliver(roomId, [message]);
	send(["send", roomId, payload]);
}

/**
 * Calls back for every stored and new message, and again when the relay has confirmed a waiting one.
 * Resolves once the stored ones are through.
 */
export async function subscribe(roomId: string, onMessage: Receive) {
	rooms.set(roomId, { receive: onMessage, known: new Map() });
	await join(roomId);
}

export function unsubscribe(roomId: string) {
	rooms.delete(roomId);
	send(["leave", roomId]);
}

/** Also deletes the copy in this browser. */
export async function forget(roomId: string) {
	unsubscribe(roomId);
	await deleteRoom(roomId);
}

connect();
