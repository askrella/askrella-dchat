// Stores and forwards encrypted messages. It never sees a key, a name or a text, see SECURITY.md.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { WebSocketServer, type WebSocket } from "ws";
import { MAX_PAYLOAD_LENGTH } from "./src/lib/limits.ts";

type RelayOptions = {
	port: number;
	host: string;
	file: string;
	maxMegabytes: number;
	origin?: string;
	maxConnections?: number;
	maxConnectionsPerIp?: number;
	maxBufferedBytes?: number;
	maxTotalBufferedBytes?: number;
};

const BATCH = 50;
const MAX_ROOMS_PER_CLIENT = 500;
const MAX_BYTES_PER_SECOND = 2_000_000;
const MAX_FRAMES_PER_SECOND = 500;
const MAX_CATCHUP_BYTES_PER_SECOND = 4_000_000;
const MAX_BUFFERED_BYTES = 8_000_000;
const MAX_TOTAL_BUFFERED_BYTES = 64_000_000;
const MAX_CONNECTIONS = 1000;
// Off by default because production deployments sit behind a reverse proxy (Caddy/Traefik) sharing one remoteAddress.
const MAX_CONNECTIONS_PER_IP = 0;
const PING_MS = 30_000;
const MAX_CLOSE_REASON_BYTES = 123;

/** Normalizes remote addresses for per-IP limiting (collapses IPv4-mapped IPv6 and groups IPv6 by /64 prefix). */
function ipBucket(address: string | undefined) {
	if (!address) return "";
	const raw = address.startsWith("::ffff:") ? address.slice(7) : address;
	if (!raw.includes(":")) return raw;
	// Expand "::" so all representations of a /64 prefix share one key.
	const [left = "", right] = raw.toLowerCase().split("::");
	const head = left ? left.split(":") : [];
	const tail = right ? right.split(":") : [];
	const full =
		right === undefined
			? head
			: [...head, ...Array<string>(Math.max(0, 8 - head.length - tail.length)).fill("0"), ...tail];
	return full
		.slice(0, 4)
		.map(part => part.padStart(4, "0"))
		.join(":");
}

function closeReason(error: unknown) {
	if (!(error instanceof Error)) return undefined;
	let reason = error.message.slice(0, 100);
	while (Buffer.byteLength(reason) > MAX_CLOSE_REASON_BYTES) reason = reason.slice(0, -1);
	return reason;
}

/**
 * Frames are JSON arrays.
 * Client: ["join", room, after], ["leave", room], ["send", room, payload], ["ping"]
 * Relay: ["hello", storeId], ["messages", room, last, payloads], ["pong"]
 * Knowing a room id is what allows reading and writing there, so ids are never passed on to other clients.
 */
export function startRelay({
	port,
	host,
	file,
	maxMegabytes,
	origin,
	maxConnections = MAX_CONNECTIONS,
	maxConnectionsPerIp = MAX_CONNECTIONS_PER_IP,
	maxBufferedBytes = MAX_BUFFERED_BYTES,
	maxTotalBufferedBytes = MAX_TOTAL_BUFFERED_BYTES
}: RelayOptions) {
	const db = new DatabaseSync(file);
	db.exec(`
		PRAGMA journal_mode = WAL;
		CREATE TABLE IF NOT EXISTS store (id TEXT NOT NULL);
		CREATE TABLE IF NOT EXISTS messages (
			room TEXT NOT NULL,
			position INTEGER NOT NULL,
			hash BLOB NOT NULL,
			payload TEXT NOT NULL,
			PRIMARY KEY (room, position),
			UNIQUE (room, hash)
		);
	`);
	// Older databases used one global AUTOINCREMENT counter across all rooms. Renumber per room and rotate storeId.
	const columns = db.prepare("PRAGMA table_info(messages)").all() as { name: string; pk: number }[];
	if (columns.find(column => column.name === "room")?.pk === 0) {
		db.exec(`
			BEGIN IMMEDIATE;
			CREATE TABLE messages_v2 (
				room TEXT NOT NULL,
				position INTEGER NOT NULL,
				hash BLOB NOT NULL,
				payload TEXT NOT NULL,
				PRIMARY KEY (room, position),
				UNIQUE (room, hash)
			);
			INSERT INTO messages_v2 (room, position, hash, payload)
			SELECT room, ROW_NUMBER() OVER (PARTITION BY room ORDER BY position), hash, payload FROM messages;
			DROP TABLE messages;
			ALTER TABLE messages_v2 RENAME TO messages;
			DELETE FROM store;
			COMMIT;
		`);
	}
	const { page_size: pageSize } = db.prepare("PRAGMA page_size").get() as { page_size: number };
	db.exec(`PRAGMA max_page_count = ${Math.floor((maxMegabytes * 1024 * 1024) / pageSize)}`);
	db.exec(`INSERT INTO store SELECT '${randomUUID()}' WHERE NOT EXISTS (SELECT 1 FROM store)`);
	const { id: storeId } = db.prepare("SELECT id FROM store").get() as { id: string };

	// Append only: there is no statement that changes or deletes a message.
	const exists = db.prepare("SELECT 1 FROM messages WHERE room = ? AND hash = ?");
	const nextPosition = db.prepare("SELECT COALESCE(MAX(position), 0) + 1 AS position FROM messages WHERE room = ?");
	const insert = db.prepare("INSERT INTO messages (room, position, hash, payload) VALUES (?, ?, ?, ?)");
	const readAfter = db.prepare(
		"SELECT position, payload FROM messages WHERE room = ? AND position > ? ORDER BY position LIMIT ?"
	);

	function store(room: string, payload: string) {
		if (closing) return;
		try {
			const hash = createHash("sha256").update(payload).digest();
			if (exists.get(room, hash)) return { changes: 0, position: 0 };
			const { position } = nextPosition.get(room) as { position: number };
			insert.run(room, position, hash, payload);
			return { changes: 1, position };
		} catch (error) {
			// Usually a full disk. Without a confirmation the client keeps the message and sends it again later.
			console.error("Message not stored:", error);
		}
	}

	const rooms = new Map<string, Set<WebSocket>>();
	const connectionsByIp = new Map<string, number>();
	let totalConnections = 0;
	let closing = false;

	const web = createServer((_request, response) => response.end("DChat relay\n"));
	// Shorten HTTP timeouts so idle unupgraded sockets close quickly without blocking WebSocket slots.
	web.headersTimeout = 10_000;
	web.requestTimeout = 15_000;
	web.keepAliveTimeout = 5_000;
	const sockets = new WebSocketServer({
		server: web,
		autoPong: false,
		maxPayload: MAX_PAYLOAD_LENGTH + 1024,
		verifyClient: ({ origin: from, req }: { origin: string; req: { socket: { remoteAddress?: string } } }) => {
			if (origin && from !== origin) return false;
			if (totalConnections >= maxConnections) return false;
			const ip = ipBucket(req.socket.remoteAddress);
			if (maxConnectionsPerIp > 0 && (connectionsByIp.get(ip) ?? 0) >= maxConnectionsPerIp) return false;
			return true;
		}
	});

	function enforceGlobalBufferLimit() {
		let total = 0;
		for (const client of sockets.clients) {
			if (client.readyState === client.OPEN) total += client.bufferedAmount;
		}
		if (total <= maxTotalBufferedBytes) return;
		const slow = [...sockets.clients]
			.filter(client => client.readyState === client.OPEN && client.bufferedAmount > 0)
			.sort((a, b) => b.bufferedAmount - a.bufferedAmount);
		for (const client of slow) {
			if (total <= maxTotalBufferedBytes) break;
			total -= client.bufferedAmount;
			client.terminate();
		}
	}

	sockets.on("connection", (socket, request) => {
		// ws closes the connection itself, but without a listener any socket error would end the process.
		socket.on("error", () => {});
		const ip = ipBucket(request.socket.remoteAddress);
		if (
			totalConnections >= maxConnections ||
			(maxConnectionsPerIp > 0 && (connectionsByIp.get(ip) ?? 0) >= maxConnectionsPerIp)
		) {
			socket.close(1013, "too many connections");
			return;
		}
		totalConnections++;
		connectionsByIp.set(ip, (connectionsByIp.get(ip) ?? 0) + 1);
		let released = false;
		const releaseConnection = () => {
			if (released) return;
			released = true;
			totalConnections--;
			const remaining = (connectionsByIp.get(ip) ?? 1) - 1;
			if (remaining <= 0) connectionsByIp.delete(ip);
			else connectionsByIp.set(ip, remaining);
		};

		/** Rooms this client asked for. Each join gets a token so leave/rejoin cancels stale catch-ups. */
		const joined = new Map<string, { ready: boolean; token: number }>();
		const catchUpQueue: { room: string; after: number; token: number }[] = [];
		let catchUpActive = false;
		let catchUpPaused = false;
		let joinToken = 0;
		let bytes = 0;
		let frames = 0;
		let catchUpBytes = 0;
		let alive = true;
		let pendingPing: Buffer | undefined;

		function countIngress(size: number) {
			bytes += size;
			frames++;
			// Slows a flooding client down instead of dropping what it sends.
			if (bytes > MAX_BYTES_PER_SECOND || frames > MAX_FRAMES_PER_SECOND) socket.pause();
		}

		function send(frame: unknown[], done?: () => void) {
			if (socket.readyState !== socket.OPEN) return false;
			if (socket.bufferedAmount > maxBufferedBytes) {
				socket.terminate();
				return false;
			}
			const serialized = JSON.stringify(frame);
			socket.send(serialized, error => {
				if (!error) done?.();
			});
			if (socket.bufferedAmount > maxBufferedBytes) {
				socket.terminate();
				return false;
			}
			enforceGlobalBufferLimit();
			return true;
		}

		function leave(room: string) {
			joined.delete(room);
			rooms.get(room)?.delete(socket);
			if (rooms.get(room)?.size === 0) rooms.delete(room);
			for (let i = catchUpQueue.length - 1; i >= 0; i--) {
				if (catchUpQueue[i]!.room === room) catchUpQueue.splice(i, 1);
			}
		}

		/** Serializes catch-up across rooms and pauses on backpressure or per-second catch-up byte budget. */
		function pumpCatchUp() {
			if (closing || catchUpActive || catchUpPaused || socket.readyState !== socket.OPEN) return;
			while (catchUpQueue.length > 0) {
				const task = catchUpQueue.shift()!;
				const state = joined.get(task.room);
				if (!state || state.token !== task.token) continue;
				if (catchUpBytes >= MAX_CATCHUP_BYTES_PER_SECOND) {
					catchUpQueue.unshift(task);
					catchUpPaused = true;
					return;
				}
				const rows = readAfter.all(task.room, task.after, BATCH) as { position: number; payload: string }[];
				const last = rows.at(-1)?.position ?? task.after;
				const payloads = rows.map(row => row.payload);
				for (const payload of payloads) catchUpBytes += payload.length;
				if (rows.length === BATCH) {
					catchUpActive = true;
					const ok = send(["messages", task.room, last, payloads], () => {
						catchUpActive = false;
						if (joined.get(task.room)?.token === task.token) {
							catchUpQueue.unshift({ room: task.room, after: last, token: task.token });
						}
						pumpCatchUp();
					});
					if (!ok) catchUpActive = false;
					return;
				}
				// Same tick as the read above: nothing can arrive in between and get lost.
				state.ready = true;
				rooms.set(task.room, (rooms.get(task.room) ?? new Set()).add(socket));
				// Wait for the socket to drain after non-empty batches (or under backpressure) so slow links are not cut off.
				if (rows.length > 0 || socket.bufferedAmount > maxBufferedBytes / 4) {
					catchUpActive = true;
					const ok = send(["messages", task.room, last, payloads], () => {
						catchUpActive = false;
						pumpCatchUp();
					});
					if (!ok) catchUpActive = false;
					return;
				}
				if (!send(["messages", task.room, last, payloads])) return;
			}
		}

		function handle(frame: unknown) {
			if (!Array.isArray(frame)) throw new Error("not a frame");
			const [type, room, value] = frame as unknown[];
			if (type === "ping") return send(["pong"]);
			if (typeof room !== "string" || !/^[0-9a-f]{64}$/.test(room)) throw new Error("not a room");

			if (
				type === "join" &&
				Number.isSafeInteger(value) &&
				(value as number) >= 0 &&
				joined.size < MAX_ROOMS_PER_CLIENT
			) {
				if (joined.has(room)) return;
				const token = ++joinToken;
				joined.set(room, { ready: false, token });
				catchUpQueue.push({ room, after: value as number, token });
				return pumpCatchUp();
			}
			if (type === "leave") return leave(room);
			if (type === "send" && typeof value === "string" && /^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
				if (value.length > MAX_PAYLOAD_LENGTH) throw new Error("too long");
				const stored = store(room, value);
				if (!stored) return;
				const { changes, position } = stored;
				if (changes === 0) {
					// Already stored: tell only the sender, who may have missed that (position 0 never moves the cursor).
					if (joined.has(room)) send(["messages", room, 0, [value]]);
					return;
				}
				const news = JSON.stringify(["messages", room, position, [value]]);
				rooms.get(room)?.forEach(member => {
					// Someone who does not read would fill the memory. They catch up when they reconnect.
					if (member.bufferedAmount > maxBufferedBytes) member.terminate();
					else member.send(news);
				});
				enforceGlobalBufferLimit();
				return;
			}
			throw new Error("unknown frame");
		}

		socket.on("message", data => {
			if (closing || socket.readyState !== socket.OPEN) return;
			countIngress((data as Buffer).length);
			try {
				handle(JSON.parse(String(data)));
			} catch (error) {
				socket.close(1008, closeReason(error));
			}
		});
		socket.on("ping", data => {
			if (closing || socket.readyState !== socket.OPEN) return;
			countIngress(data.length + 16);
			if (socket.bufferedAmount > maxBufferedBytes) return socket.terminate();
			socket.pong(data);
			if (socket.bufferedAmount > maxBufferedBytes) socket.terminate();
			else enforceGlobalBufferLimit();
		});
		socket.on("pong", data => {
			if (pendingPing && Buffer.isBuffer(data) && data.equals(pendingPing)) {
				alive = true;
				pendingPing = undefined;
			}
		});
		const second = setInterval(() => {
			bytes = 0;
			frames = 0;
			catchUpBytes = 0;
			if (socket.bufferedAmount > maxBufferedBytes) return socket.terminate();
			if (socket.isPaused) socket.resume();
			if (catchUpPaused) {
				catchUpPaused = false;
				pumpCatchUp();
			}
		}, 1000);
		const ping = setInterval(() => {
			if (!alive) return socket.terminate();
			alive = false;
			pendingPing = randomBytes(8);
			socket.ping(pendingPing);
		}, PING_MS);
		socket.on("close", () => {
			clearInterval(second);
			clearInterval(ping);
			catchUpQueue.length = 0;
			[...joined.keys()].forEach(leave);
			releaseConnection();
		});

		send(["hello", storeId]);
	});

	web.listen(port, host);
	return {
		web,
		close() {
			closing = true;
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
		origin: process.env.RELAY_ORIGIN,
		maxConnections: process.env.RELAY_MAX_CONNECTIONS ? Number(process.env.RELAY_MAX_CONNECTIONS) : undefined,
		maxConnectionsPerIp: process.env.RELAY_MAX_CONNECTIONS_PER_IP
			? Number(process.env.RELAY_MAX_CONNECTIONS_PER_IP)
			: undefined
	});
	web.on("listening", () => console.log(`DChat relay on ws://${host}:${port}`));
	// Forked by the dev server: stop when it does.
	process.on("disconnect", () => process.exit());
}
