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
} from "./crypto.ts";
import type { StoredMessage } from "./history.ts";
import { clearLastRoom } from "./lastRoom.ts";
import { createSecret, isSecret, isValidRoomName, parseHash } from "./link.ts";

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

type AcceptedMessage = { hash: string; order: number; message: Message };

type Entry = {
	room: Room;
	identity: Identity;
	saved: SavedRoom;
	messages: Map<string, AcceptedMessage>;
	nextOrder: number;
	/** Message id for each accepted stored payload. Saves checking confirmed payloads twice. */
	checked: Map<string, string>;
	waiting: Set<string>;
};

type Relay = typeof import("./relay.ts");

const EMPTY: State = { ready: false, online: false, rooms: [], waiting: new Set() };

let state = EMPTY;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;
let started: Promise<Relay> | undefined;
const entries = new Map<string, Entry>();
const drafts = new Map<string, string>();
const listeners = new Set<() => void>();

/** Unsent text per room, kept only in memory and cleared whenever a room is removed. */
export const getDraft = (roomId: string) => drafts.get(roomId) ?? "";
export function setDraft(roomId: string, text: string) {
	if (text) drafts.set(roomId, text);
	else drafts.delete(roomId);
}
export const clearDraft = (roomId: string) => {
	drafts.delete(roomId);
};

/** Skips damaged entries: signing with a missing seed would mean signing with keys anyone can derive. */
function readRooms(): SavedRoom[] {
	try {
		const value: unknown = JSON.parse(localStorage.getItem(ROOMS_KEY) ?? "[]");
		if (!Array.isArray(value)) return [];
		return value.filter(
			room =>
				isValidRoomName(room?.name) &&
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
	const sorted = [...messages.values()]
		.sort(
			(a, b) =>
				a.message.sentAt - b.message.sentAt || a.order - b.order || a.message.id.localeCompare(b.message.id)
		)
		.map(({ message }) => message);
	const fromOthers = sorted.filter(message => message.sender !== identity.sender).length;
	return {
		room,
		senderId: identity.sender,
		messages: sorted,
		unread: Math.max(0, fromOthers - saved.seen),
		activeAt: Math.max(saved.openedAt, sorted.at(-1)?.sentAt ?? 0)
	};
}

async function check(entry: Entry, { hash, payload, receivedAt, order, waiting }: StoredMessage): Promise<boolean> {
	let id = entry.checked.get(hash);
	if (id === undefined) {
		const message = await decryptMessage(entry.room, payload);
		if (!message) return false;
		const existing = entry.messages.get(message.id);
		// Reject duplicate message ids with a different ciphertext so reloads cannot rewrite earlier messages.
		if (existing && existing.hash !== hash) return false;
		id = message.id;
		entry.checked.set(hash, id);
		if (!existing) {
			const seq = order ?? ++entry.nextOrder;
			entry.nextOrder = Math.max(entry.nextOrder, seq);
			// The first one stays. A date in the future would keep a message at the end and its room on top.
			entry.messages.set(id, {
				hash,
				order: seq,
				message: { ...message, sentAt: Math.min(message.sentAt, receivedAt) }
			});
		}
	}
	if (waiting) entry.waiting.add(id);
	else entry.waiting.delete(id);
	refresh();
	return true;
}

async function attach(saved: SavedRoom, relay: Relay) {
	const [room, identity] = await Promise.all([
		openRoom(saved.name, saved.secret, saved.passphraseKey),
		openIdentity(saved.seed)
	]);
	// Re-check storage in case another tab removed the room while keys were derived.
	if (!readRooms().some(item => isSameRoom(item, saved))) return undefined;
	const known = entries.get(room.id);
	if (known) {
		known.saved = saved;
		return room.id;
	}
	const entry: Entry = {
		room,
		identity,
		saved,
		messages: new Map(),
		nextOrder: 0,
		checked: new Map(),
		waiting: new Set()
	};
	entries.set(room.id, entry);
	await relay.subscribe(room.id, message => check(entry, message));
	return room.id;
}

function dropRemovedEntries(saved: SavedRoom[], relay: Relay) {
	for (const [id, entry] of entries) {
		if (saved.some(room => isSameRoom(room, entry.saved))) continue;
		relay.unsubscribe(id);
		entries.delete(id);
		clearDraft(id);
		clearLastRoom(id);
	}
}

async function syncWithStorage(relay: Relay) {
	const saved = readRooms();
	// Unsubscribe removed rooms before deriving keys for remaining rooms, closing cross-tab re-persistence races.
	dropRemovedEntries(saved, relay);
	await Promise.all(saved.map(room => attach(room, relay)));
	dropRemovedEntries(readRooms(), relay);
	refresh();
}

/** Opens all saved rooms once. Everything below needs a secure context, see the room route. */
function start() {
	started ??= import("./relay.ts").then(async relay => {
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

/** Returns the id of an already-saved room matching the link, or undefined if confirmation or passphrase is needed. */
export async function enterRoom(name: string, hash: string) {
	if (!isValidRoomName(name)) return undefined;
	const relay = await start();
	const { secret, check } = parseHash(hash);
	const candidates = readRooms().filter(
		room => room.name === name && room.secret === secret && !room.passphraseKey === (check === undefined)
	);
	let saved: SavedRoom | undefined;
	if (check === undefined) {
		saved = candidates[0];
	} else {
		for (const candidate of candidates) {
			if ((await openRoom(candidate.name, candidate.secret, candidate.passphraseKey)).hash === hash) {
				saved = candidate;
				break;
			}
		}
	}
	if (!saved) return undefined;
	const id = await attach(saved, relay);
	if (!id) return undefined;
	refresh();
	return id;
}

/** Saves an unlocked room after explicit user action, so that enterRoom() opens it. */
export function createRoom(name: string, secret: string) {
	if (!isValidRoomName(name) || !isSecret(secret)) throw new Error("invalid room");
	saveRoom({ name, secret });
}

/** Saves the room, so that enterRoom() opens it. Returns what follows the # in its link. */
export async function createLockedRoom(name: string, secret: string, passphrase: string) {
	if (!isValidRoomName(name) || !isSecret(secret)) throw new Error("invalid room");
	const passphraseKey = await stretchPassphrase(name, secret, passphrase);
	const { hash } = await openRoom(name, secret, passphraseKey);
	saveRoom({ name, secret, passphraseKey });
	return hash;
}

/** Saves the room as well, but only if the passphrase fits the link. Returns whether it does. */
export async function unlockRoom(name: string, hash: string, passphrase: string) {
	if (!isValidRoomName(name)) return false;
	const { secret } = parseHash(hash);
	if (!isSecret(secret)) return false;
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
	// Remove synchronously from memory and storage before awaiting so storage events cannot re-attach a zombie entry.
	entries.delete(id);
	clearDraft(id);
	clearLastRoom(id);
	updateRooms(rooms => rooms.filter(room => !isSameRoom(room, entry.saved)));
	// Snapshot remaining saved rooms before awaiting so a quick reopen (which gets a new seed) is never deleted.
	const remaining = readRooms();
	refresh();

	const relay = await start();
	relay.unsubscribe(id);
	const collidingSeeds = new Set<string>();
	for (const candidate of remaining) {
		try {
			if ((await openRoom(candidate.name, candidate.secret, candidate.passphraseKey)).id === id) {
				collidingSeeds.add(candidate.seed);
			}
		} catch {
			// Skip unreadable entries.
		}
	}
	if (collidingSeeds.size > 0) {
		updateRooms(rooms => rooms.filter(room => !collidingSeeds.has(room.seed)));
	}
	if (!entries.has(id)) await relay.forget(id);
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
	const payload = await encryptMessage(entry.room, entry.identity, author, text);
	if (entries.get(id) !== entry) return;
	await relay.publish(id, payload);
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
