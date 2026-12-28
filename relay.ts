// Stores and forwards encrypted messages. It never sees a key, a name or a text, see SECURITY.md.
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { WebSocketServer, type WebSocket } from "ws";
import { MAX_PAYLOAD_LENGTH } from "./src/lib/limits.ts";

type RelayOptions = { port: number; host: string; file: string; maxMegabytes: number; origin?: string };

const BATCH = 50;
const MAX_ROOMS_PER_CLIENT = 500;
const MAX_BYTES_PER_SECOND = 2_000_000;
const MAX_BUFFERED_BYTES = 8_000_000;
const PING_MS = 30_000;

/**
 * Frames are JSON arrays.
 * Client: ["join", room, after], ["leave", room], ["send", room, payload], ["ping"]
 * Relay: ["hello", storeId], ["messages", room, last, payloads], ["pong"]
 * Knowing a room id is what allows reading and writing there, so ids are never passed on to other clients.
 */
export function startRelay({ port, host, file, maxMegabytes, origin }: RelayOptions) {
	const db = new DatabaseSync(file);
	db.exec(`
		PRAGMA journal_mode = WAL;
		CREATE TABLE IF NOT EXISTS store (id TEXT NOT NULL);
		CREATE TABLE IF NOT EXISTS messages (
			position INTEGER PRIMARY KEY AUTOINCREMENT,
			room TEXT NOT NULL,
			hash BLOB NOT NULL,
			payload TEXT NOT NULL,
			UNIQUE (room, hash)
		);
		CREATE INDEX IF NOT EXISTS by_room ON messages (room, position);
	`);
	const { page_size: pageSize } = db.prepare("PRAGMA page_size").get() as { page_size: number };
	db.exec(`PRAGMA max_page_count = ${Math.floor((maxMegabytes * 1024 * 1024) / pageSize)}`);
	db.exec(`INSERT INTO store SELECT '${randomUUID()}' WHERE NOT EXISTS (SELECT 1 FROM store)`);
	const { id: storeId } = db.prepare("SELECT id FROM store").get() as { id: string };

	// Append only: there is no statement that changes or deletes a message.
	const insert = db.prepare("INSERT OR IGNORE INTO messages (room, hash, payload) VALUES (?, ?, ?)");
	const readAfter = db.prepare(
		"SELECT position, payload FROM messages WHERE room = ? AND position > ? ORDER BY position LIMIT ?"
	);

	function store(room: string, payload: string) {
		try {
			return insert.run(room, createHash("sha256").update(payload).digest(), payload);
		} catch (error) {
			// Usually a full disk. Without a confirmation the client keeps the message and sends it again later.
			console.error("Message not stored:", error);
		}
	}

	const rooms = new Map<string, Set<WebSocket>>();
	const web = createServer((_request, response) => response.end("DChat relay\n"));
	const sockets = new WebSocketServer({
		server: web,
		maxPayload: MAX_PAYLOAD_LENGTH + 1024,
		verifyClient: ({ origin: from }: { origin: string }) => !origin || from === origin
	});

	sockets.on("connection", socket => {
		/** Rooms this client asked for. True once it has the history and gets live messages. */
		const joined = new Map<string, boolean>();
		let bytes = 0;
		let alive = true;

		const send = (frame: unknown[], done?: () => void) =>
			socket.send(JSON.stringify(frame), error => error || done?.());

		function leave(room: string) {
			joined.delete(room);
			rooms.get(room)?.delete(socket);
			if (rooms.get(room)?.size === 0) rooms.delete(room);
		}

		/** Sends the next batch only when the last one is out, so a long room does not pile up in memory. */
		function catchUp(room: string, after: number) {
			if (!joined.has(room) || socket.readyState !== socket.OPEN) return;
			const rows = readAfter.all(room, after, BATCH) as { position: number; payload: string }[];
			const last = rows.at(-1)?.position ?? after;
			if (rows.length === BATCH) {
				return send(["messages", room, last, rows.map(row => row.payload)], () => catchUp(room, last));
			}
			// Same tick as the read above: nothing can arrive in between and get lost.
			joined.set(room, true);
			rooms.set(room, (rooms.get(room) ?? new Set()).add(socket));
			send(["messages", room, last, rows.map(row => row.payload)]);
		}

		function handle(frame: unknown) {
			if (!Array.isArray(frame)) throw new Error("not a frame");
			const [type, room, value] = frame as unknown[];
			if (type === "ping") return send(["pong"]);
			if (typeof room !== "string" || !/^[0-9a-f]{64}$/.test(room)) throw new Error("not a room");

			if (type === "join" && Number.isSafeInteger(value) && joined.size < MAX_ROOMS_PER_CLIENT) {
				if (joined.has(room)) return;
				joined.set(room, false);
				return catchUp(room, value as number);
			}
			if (type === "leave") return leave(room);
			if (type === "send" && typeof value === "string" && /^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
				if (value.length > MAX_PAYLOAD_LENGTH) throw new Error("too long");
				const stored = store(room, value);
				if (!stored) return;
				const { changes, lastInsertRowid } = stored;
				if (changes === 0) {
					// Already stored: tell only the sender, who may have missed that.
					if (joined.get(room)) send(["messages", room, 0, [value]]);
					return;
				}
				const news = JSON.stringify(["messages", room, Number(lastInsertRowid), [value]]);
				rooms.get(room)?.forEach(member => {
					// Someone who does not read would fill the memory. They catch up when they reconnect.
					if (member.bufferedAmount > MAX_BUFFERED_BYTES) member.terminate();
					else member.send(news);
				});
				return;
			}
			throw new Error("unknown frame");
		}

		socket.on("message", data => {
			bytes += (data as Buffer).length;
			// Slows a flooding client down instead of dropping what it sends.
			if (bytes > MAX_BYTES_PER_SECOND) socket.pause();
			try {
				handle(JSON.parse(String(data)));
			} catch (error) {
				socket.close(1008, error instanceof Error ? error.message.slice(0, 100) : undefined);
			}
		});
		socket.on("pong", () => (alive = true));
		// ws closes the connection itself, but without a listener the error would end the process.
		socket.on("error", () => {});
		const second = setInterval(() => {
			bytes = 0;
			if (socket.isPaused) socket.resume();
		}, 1000);
		const ping = setInterval(() => {
			if (!alive) return socket.terminate();
			alive = false;
			socket.ping();
		}, PING_MS);
		socket.on("close", () => {
			clearInterval(second);
			clearInterval(ping);
			[...joined.keys()].forEach(leave);
		});

		send(["hello", storeId]);
	});

	web.listen(port, host);
	return {
		web,
		close() {
			sockets.clients.forEach(socket => socket.terminate());
			web.close();
			db.close();
		}
	};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const port = Number(process.env.RELAY_PORT ?? 8765);
	const host = process.env.RELAY_HOST ?? "localhost";
	const { web } = startRelay({
		port,
		host,
		file: process.env.RELAY_FILE ?? "relay.sqlite",
		maxMegabytes: Number(process.env.RELAY_MAX_MB ?? 1024),
		origin: process.env.RELAY_ORIGIN
	});
	web.on("listening", () => console.log(`DChat relay on ws://${host}:${port}`));
	// Forked by the dev server: stop when it does.
	process.on("disconnect", () => process.exit());
}
