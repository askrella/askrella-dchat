/** The encrypted copy of every room in this browser. */
export type StoredMessage = {
	roomId: string;
	/** Hash of the payload. */
	hash: string;
	payload: string;
	receivedAt: number;
	/** True until the relay has it. */
	waiting: boolean;
};

/** How far this browser has read a room, and in which relay database. */
export type Position = { roomId: string; storeId: string; last: number };

/** Rejects when the browser blocks its storage. */
export const database = new Promise<IDBDatabase>((resolve, reject) => {
	const request = indexedDB.open("dchat", 1);
	request.onupgradeneeded = () => {
		request.result.createObjectStore("messages", { keyPath: ["roomId", "hash"] });
		request.result.createObjectStore("positions", { keyPath: "roomId" });
	};
	request.onsuccess = () => resolve(request.result);
	request.onerror = () => reject(request.error);
});

const inRoom = (roomId: string) => IDBKeyRange.bound([roomId], [roomId, []]);

async function run<Result>(
	mode: IDBTransactionMode,
	action: (messages: IDBObjectStore, positions: IDBObjectStore) => IDBRequest<Result> | void
) {
	const transaction = (await database).transaction(["messages", "positions"], mode);
	const request = action(transaction.objectStore("messages"), transaction.objectStore("positions"));
	return new Promise<Result | undefined>((resolve, reject) => {
		transaction.oncomplete = () => resolve(request?.result);
		transaction.onabort = () => reject(transaction.error);
	});
}

export const loadMessages = async (roomId: string) =>
	(await run<StoredMessage[]>("readonly", messages => messages.getAll(inRoom(roomId)))) ?? [];

export const loadPosition = (roomId: string) =>
	run<Position | undefined>("readonly", (_messages, positions) => positions.get(roomId));

/** Together in one transaction, so the position never claims a message that was not stored. */
export const saveMessages = (stored: StoredMessage[], position?: Position) =>
	run("readwrite", (messages, positions) => {
		stored.forEach(message => messages.put(message));
		if (position) positions.put(position);
	});

export const deleteRoom = (roomId: string) =>
	run("readwrite", (messages, positions) => {
		messages.delete(inRoom(roomId));
		positions.delete(roomId);
	});
