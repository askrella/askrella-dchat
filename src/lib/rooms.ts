import { useSyncExternalStore } from "react";
import {
	decryptMessage,
	encryptMessage,
	openIdentity,
	openRoom,
	stretchPassphrase,
	type Identity,
	type Message,
	type Room
} from "./crypto";
import type { StoredMessage } from "./history";
import { createSecret, isSecret, parseHash } from "./link";

const ROOMS_KEY = "dchat:rooms";

type RoomKeys = Pick<SavedRoom, "name" | "secret" | "passphraseKey">;

type SavedRoom = {
	name: string;
	secret: string;
	/** Made from the passphrase, if the room has one. The passphrase itself is not stored. */
	passphraseKey?: string;
	/** Seed of the keys that sign what this browser writes in this room. */
	seed: string;
	openedAt: number;
	/** How many messages from others were read. A count, because sender clocks cannot be trusted. */
	seen: number;
};

export type RoomState = {
	room: Room;
	senderId: string;
	/** Oldest first. */
	messages: Message[];
	unread: number;
	/** When something last happened here, for sorting. */
	activeAt: number;
};

type State = {
	/** False on the server and until the saved rooms and their messages are open. */
	ready: boolean;
	/** Why the rooms cannot be opened, for example because the browser blocks its storage. */
	error?: unknown;
	online: boolean;
	/** Most recently active first. */
	rooms: RoomState[];
	/** Ids of own messages the relay does not have yet. */
	waiting: ReadonlySet<string>;
};

type Entry = {
	room: Room;
	identity: Identity;
	saved: SavedRoom;
	messages: Map<string, Message>;
	/** Message id for each stored payload, null for one that was not valid. Saves checking it twice. */
	checked: Map<string, string | null>;
	waiting: Set<string>;
};

type Relay = typeof import("./relay");

const EMPTY: State = { ready: false, online: false, rooms: [], waiting: new Set() };

let state = EMPTY;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;
let started: Promise<Relay> | undefined;
const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();

/** Skips damaged entries: signing with a missing seed would mean signing with keys anyone can derive. */
function readRooms(): SavedRoom[] {
	try {
		const value: unknown = JSON.parse(localStorage.getItem(ROOMS_KEY) ?? "[]");
		if (!Array.isArray(value)) return [];
		return value.filter(
			room =>
				typeof room?.name === "string" &&
				isSecret(room.secret) &&
				(room.passphraseKey === undefined || isSecret(room.passphraseKey)) &&
				isSecret(room.seed) &&
				room.seen >= 0
		);
	} catch {
		return [];
	}
}

/** Reads right before writing, so two tabs cannot drop each other's rooms. */
const updateRooms = (change: (rooms: SavedRoom[]) => SavedRoom[]) =>
	localStorage.setItem(ROOMS_KEY, JSON.stringify(change(readRooms())));

const isSameRoom = (a: RoomKeys, b: RoomKeys) =>
	a.name === b.name && a.secret === b.secret && a.passphraseKey === b.passphraseKey;

/** Collects changes for one frame: opening a long room delivers every message on its own. */
function refresh() {
	refreshTimer ??= setTimeout(() => {
		refreshTimer = undefined;
		const open = [...entries.values()];
		state = {
			...state,
			waiting: new Set(open.flatMap(({ waiting }) => [...waiting])),
			rooms: open.map(toRoomState).sort((a, b) => b.activeAt - a.activeAt)
		};
		listeners.forEach(listener => listener());
	}, 16);
}

function toRoomState({ room, identity, saved, messages }: Entry): RoomState {
	const sorted = [...messages.values()].sort((a, b) => a.sentAt - b.sentAt);
	const fromOthers = sorted.filter(message => message.sender !== identity.sender).length;
	return {
		room,
		senderId: identity.sender,
		messages: sorted,
		unread: Math.max(0, fromOthers - saved.seen),
		activeAt: Math.max(saved.openedAt, sorted.at(-1)?.sentAt ?? 0)
	};
}

async function check(entry: Entry, { hash, payload, receivedAt, waiting }: StoredMessage) {
	let id = entry.checked.get(hash);
	if (id === undefined) {
		const message = await decryptMessage(entry.room, payload);
		id = message?.id ?? null;
		entry.checked.set(hash, id);
		// The first one stays. A date in the future would keep a message at the end and its room on top.
		if (message && !entry.messages.has(message.id)) {
			entry.messages.set(message.id, { ...message, sentAt: Math.min(message.sentAt, receivedAt) });
		}
	}
	if (id === null) return;
	if (waiting) entry.waiting.add(id);
	else entry.waiting.delete(id);
	refresh();
}

async function attach(saved: SavedRoom, relay: Relay) {
	const [room, identity] = await Promise.all([
		openRoom(saved.name, saved.secret, saved.passphraseKey),
		openIdentity(saved.seed)
	]);
	const known = entries.get(room.id);
	if (known) {
		known.saved = saved;
		return room.id;
	}
	const entry: Entry = { room, identity, saved, messages: new Map(), checked: new Map(), waiting: new Set() };
	entries.set(room.id, entry);
	await relay.subscribe(room.id, message => check(entry, message));
	return room.id;
}

async function syncWithStorage(relay: Relay) {
	const saved = readRooms();
	await Promise.all(saved.map(room => attach(room, relay)));
	for (const [id, entry] of entries) {
		if (saved.some(room => isSameRoom(room, entry.saved))) continue;
		relay.unsubscribe(id);
		entries.delete(id);
	}
	refresh();
}

/** Opens all saved rooms once. Everything below needs a secure context, see the room route. */
function start() {
	started ??= import("./relay").then(async relay => {
		await relay.database;
		const onStatus = () => {
			state = { ...state, online: relay.isOnline() };
			refresh();
		};
		relay.onStatusChange(onStatus);
		window.addEventListener("storage", ({ key }) => {
			if (key === ROOMS_KEY || key === null) void syncWithStorage(relay);
		});
		await syncWithStorage(relay);
		state = { ...state, ready: true };
		onStatus();
		return relay;
	});
	started.catch(error => {
		state = { ...state, error };
		listeners.forEach(listener => listener());
	});
	return started;
}

function saveRoom(keys: RoomKeys) {
	if (readRooms().some(room => isSameRoom(room, keys))) return;
	updateRooms(rooms => [...rooms, { ...keys, seed: createSecret(), openedAt: Date.now(), seen: 0 }]);
}

/** Returns the id of the room, or undefined while its passphrase is not known in this browser. */
export async function enterRoom(name: string, hash: string) {
	const relay = await start();
	const { secret, check } = parseHash(hash);
	if (check === undefined) saveRoom({ name, secret });
	const saved = readRooms().find(
		room => room.name === name && room.secret === secret && !room.passphraseKey === (check === undefined)
	);
	if (!saved) return undefined;
	const id = await attach(saved, relay);
	refresh();
	return id;
}

/** Saves the room, so that enterRoom() opens it. Returns what follows the # in its link. */
export async function createLockedRoom(name: string, secret: string, passphrase: string) {
	const passphraseKey = await stretchPassphrase(name, secret, passphrase);
	const { hash } = await openRoom(name, secret, passphraseKey);
	saveRoom({ name, secret, passphraseKey });
	return hash;
}

/** Saves the room as well, but only if the passphrase fits the link. Returns whether it does. */
export async function unlockRoom(name: string, hash: string, passphrase: string) {
	const { secret } = parseHash(hash);
	const passphraseKey = await stretchPassphrase(name, secret, passphrase);
	// The link tells typos apart. Without that, a wrong passphrase would open another, empty room.
	if ((await openRoom(name, secret, passphraseKey)).hash !== hash) return false;
	saveRoom({ name, secret, passphraseKey });
	return true;
}

/** Deletes key and messages from this browser. Without the link nobody here can open the room again. */
export async function forgetRoom(id: string) {
	const entry = entries.get(id);
	if (!entry) return;
	entries.delete(id);
	updateRooms(rooms => rooms.filter(room => !isSameRoom(room, entry.saved)));
	refresh();
	await (await start()).forget(id);
}

export function markRead(id: string) {
	const entry = entries.get(id);
	const unread = state.rooms.find(({ room }) => room.id === id)?.unread ?? 0;
	if (!entry || unread === 0) return;
	entry.saved = { ...entry.saved, seen: entry.saved.seen + unread };
	updateRooms(rooms => rooms.map(room => (isSameRoom(room, entry.saved) ? entry.saved : room)));
	refresh();
}

export async function sendMessage(id: string, author: string, text: string) {
	const relay = await start();
	const entry = entries.get(id);
	if (!entry) return;
	await relay.publish(id, await encryptMessage(entry.room, entry.identity, author, text));
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	if (isSecureContext) void start();
	return () => {
		listeners.delete(listener);
	};
}

/** Throws when the rooms cannot be opened. The error page explains why. */
export function useRooms() {
	const current = useSyncExternalStore(
		subscribe,
		() => state,
		() => EMPTY
	);
	if (current.error) throw current.error;
	return current;
}
