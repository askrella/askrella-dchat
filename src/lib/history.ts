/** The encrypted copy of every room in this browser. */
export type StoredMessage = {
	roomId: string;
	/** Hash of the payload. */
	hash: string;
	payload: string;
	receivedAt: number;
	/** Monotonic arrival sequence in this browser so reloads preserve receipt order. */
	order?: number;
	/** True until the relay has it. */
	waiting: boolean;
};

/** How far this browser has read a room, and in which relay database. */
export type Position = { roomId: string; storeId: string; last: number };

/** Rejects when the browser blocks its storage. */
export const database = new Promise<IDBDatabase>((resolve, reject) => {
	const request = indexedDB.open("dchat", 2);
	let blockedTimer: ReturnType<typeof setTimeout> | undefined;
	request.onupgradeneeded = () => {
		const db = request.result;
		if (!db.objectStoreNames.contains("messages")) {
			db.createObjectStore("messages", { keyPath: ["roomId", "hash"] });
		}
		if (!db.objectStoreNames.contains("positions")) db.createObjectStore("positions", { keyPath: "roomId" });
		if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta");
	};
	request.onblocked = () => {
		blockedTimer ??= setTimeout(
			() => reject(new Error("Storage upgrade is blocked by another open DChat tab.")),
			5000
		);
	};
	request.onsuccess = () => {
		clearTimeout(blockedTimer);
		const db = request.result;
		// Let newer tabs upgrade the database instead of hanging.
		db.onversionchange = () => db.close();
		resolve(db);
	};
	request.onerror = () => {
		clearTimeout(blockedTimer);
		reject(request.error);
	};
});

const inRoom = (roomId: string) => IDBKeyRange.bound([roomId], [roomId, []]);

async function run<Result>(
	mode: IDBTransactionMode,
	action: (messages: IDBObjectStore, positions: IDBObjectStore, meta: IDBObjectStore) => IDBRequest<Result> | void
) {
	const transaction = (await database).transaction(["messages", "positions", "meta"], mode);
	const request = action(
		transaction.objectStore("messages"),
		transaction.objectStore("positions"),
		transaction.objectStore("meta")
	);
	return new Promise<Result | undefined>((resolve, reject) => {
		transaction.oncomplete = () => resolve(request?.result);
		transaction.onabort = () => reject(transaction.error);
	});
}

export const loadMessages = async (roomId: string) =>
	((await run<StoredMessage[]>("readonly", messages => messages.getAll(inRoom(roomId)))) ?? []).sort(
		(a, b) => (a.order ?? 0) - (b.order ?? 0) || a.receivedAt - b.receivedAt || a.hash.localeCompare(b.hash)
	);

export const loadPosition = (roomId: string) =>
	run<Position | undefined>("readonly", (_messages, positions) => positions.get(roomId));

/** Together in one transaction, so the position never claims a message that was not stored. */
export const saveMessages = (stored: StoredMessage[], position?: Position) =>
	run("readwrite", (messages, positions, meta) => {
		const write = (currentOrder: number) => {
			let order = currentOrder;
			for (const message of stored) {
				if (message.order === undefined) message.order = ++order;
				messages.put(message);
			}
			if (order !== currentOrder) meta.put(order, "order");
			if (position) positions.put(position);
		};
		if (stored.some(message => message.order === undefined)) {
			const request = meta.get("order") as IDBRequest<number | undefined>;
			request.onsuccess = () => write(typeof request.result === "number" ? request.result : 0);
		} else {
			write(0);
		}
	});

export const deleteRoom = (roomId: string) =>
	run("readwrite", (messages, positions) => {
		messages.delete(inRoom(roomId));
		positions.delete(roomId);
	});
