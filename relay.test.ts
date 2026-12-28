import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { createConnection, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, before, test } from "node:test";
import { WebSocket as WsClient } from "ws";
import { startRelay } from "./relay.ts";
import { MAX_PAYLOAD_LENGTH } from "./src/lib/limits.ts";

const ROOM = "a".repeat(64);
const folder = mkdtempSync(join(tmpdir(), "relay-"));
let relay: ReturnType<typeof startRelay>;
let port: number;

before(async () => {
	relay = startRelay({ port: 0, host: "localhost", file: join(folder, "test.sqlite"), maxMegabytes: 64 });
	await new Promise(resolve => relay.web.once("listening", resolve));
	port = (relay.web.address() as AddressInfo).port;
});
after(() => {
	relay.close();
	rmSync(folder, { recursive: true });
});

async function client() {
	const socket = new WebSocket(`ws://localhost:${port}`);
	const frames: unknown[][] = [];
	socket.onmessage = ({ data }) => frames.push(JSON.parse(String(data)));
	const closed = new Promise<number>(resolve => (socket.onclose = ({ code }) => resolve(code)));
	const until = async (enough: () => boolean) => {
		for (let i = 0; i < 300 && !enough(); i++) await new Promise(resolve => setTimeout(resolve, 10));
		assert.ok(enough(), `timed out with ${JSON.stringify(frames).slice(0, 300)}`);
	};
	await until(() => frames.length === 1);
	return {
		closed,
		frames,
		until,
		send: (frame: unknown) => socket.send(typeof frame === "string" ? frame : JSON.stringify(frame)),
		payloads: () =>
			frames.filter(([type]) => type === "messages").flatMap(([, , , payloads]) => payloads as string[]),
		/** Everything sent before has been answered once this resolves. */
		async settled() {
			const pongs = () => frames.filter(([type]) => type === "pong").length;
			const count = pongs();
			socket.send('["ping"]');
			await until(() => pongs() > count);
		}
	};
}

test("messages reach the room and nobody else", async () => {
	const [ada, bob, outsider] = [await client(), await client(), await client()];
	ada.send(["join", ROOM, 0]);
	bob.send(["join", ROOM, 0]);
	outsider.send(["join", "b".repeat(64), 0]);
	await Promise.all([ada.settled(), bob.settled(), outsider.settled()]);
	ada.send(["send", ROOM, "aGk="]);

	await bob.until(() => bob.payloads().includes("aGk="));
	await ada.until(() => ada.payloads().includes("aGk="));
	await outsider.settled();
	assert.ok(!JSON.stringify(outsider.frames).includes(ROOM));
	assert.deepEqual(outsider.payloads(), []);
});

test("the history arrives complete and in order while others keep writing", async () => {
	const room = "c".repeat(64);
	const [ada, bob] = [await client(), await client()];
	const all = Array.from({ length: 230 }, (_, i) => btoa(`message ${i}`));
	all.slice(0, 120).forEach(payload => ada.send(["send", room, payload]));
	await ada.settled();
	bob.send(["join", room, 0]);
	all.slice(120).forEach(payload => ada.send(["send", room, payload]));

	await bob.until(() => bob.payloads().length >= all.length);
	assert.deepEqual(bob.payloads(), all);

	const last = bob.frames.at(-1)![2] as number;
	const later = await client();
	ada.send(["send", room, btoa("new")]);
	await ada.settled();
	later.send(["join", room, last]);
	await later.until(() => later.payloads().length === 1);
	assert.deepEqual(later.payloads(), [btoa("new")]);
});

test("a repeated message is stored once and still confirmed", async () => {
	const room = "d".repeat(64);
	const ada = await client();
	ada.send(["join", room, 0]);
	ada.send(["send", room, "aGk="]);
	ada.send(["send", room, "aGk="]);
	await ada.until(() => ada.payloads().length === 2);

	const bob = await client();
	bob.send(["join", room, 0]);
	await bob.settled();
	assert.deepEqual(bob.payloads(), ["aGk="]);
});

test("hostile frames close only the connection they came from", async () => {
	const ada = await client();
	const hostile = [
		'{"dam":"call"}',
		'{"#":"\\q"}',
		'["send"',
		"€".repeat(100),
		"null",
		["send", ROOM, null],
		["send", ROOM, "<script>"],
		["send", ROOM, "A".repeat(MAX_PAYLOAD_LENGTH + 4)],
		["send", "__proto__", "aGk="],
		["join", { "*": "" }, 0],
		["join", ROOM, "0 OR 1=1"],
		["join", ROOM, -1],
		["join", ROOM, 1.5],
		["delete", ROOM, "aGk="]
	];
	for (const frame of hostile) {
		const attacker = await client();
		attacker.send(frame);
		assert.equal(await attacker.closed, 1008, JSON.stringify(frame).slice(0, 60));
	}
	const flooder = await client();
	flooder.send("x".repeat(1_000_000));
	await flooder.closed;
	await ada.settled();
});

test("a full relay confirms nothing and stays reachable", async t => {
	t.mock.method(console, "error", () => {});
	const small = startRelay({ port: 0, host: "localhost", file: join(folder, "small.sqlite"), maxMegabytes: 0.1 });
	await new Promise(resolve => small.web.once("listening", resolve));
	const usual = port;
	port = (small.web.address() as AddressInfo).port;
	try {
		const ada = await client();
		ada.send(["join", ROOM, 0]);
		const sent = Array.from({ length: 40 }, (_, i) => btoa(String(i).padEnd(6000, "x")));
		sent.forEach(payload => ada.send(["send", ROOM, payload]));
		await ada.settled();
		assert.ok(ada.payloads().length > 0 && ada.payloads().length < sent.length);
	} finally {
		port = usual;
		small.close();
	}
});

test("positions are numbered per room and do not leak other rooms' activity", async () => {
	const roomA = "1".repeat(64);
	const roomB = "2".repeat(64);
	const [alice, bob] = [await client(), await client()];
	alice.send(["join", roomA, 0]);
	bob.send(["join", roomB, 0]);
	await Promise.all([alice.settled(), bob.settled()]);

	alice.send(["send", roomA, btoa("a1")]);
	alice.send(["send", roomA, btoa("a2")]);
	alice.send(["send", roomA, btoa("a3")]);
	await alice.until(() => alice.payloads().length === 3);

	bob.send(["send", roomB, btoa("b1")]);
	await bob.until(() => bob.payloads().length === 1);

	const lastA = alice.frames.filter(([type]) => type === "messages").at(-1)![2];
	const lastB = bob.frames.filter(([type]) => type === "messages").at(-1)![2];
	assert.equal(lastA, 3);
	assert.equal(lastB, 1);
});

test("legacy global-position databases migrate to per-room positions and rotate storeId", async () => {
	const dbFile = join(folder, "legacy.sqlite");
	const legacy = new DatabaseSync(dbFile);
	legacy.exec(`
		CREATE TABLE store (id TEXT NOT NULL);
		INSERT INTO store VALUES ('legacy-store-id');
		CREATE TABLE messages (
			position INTEGER PRIMARY KEY AUTOINCREMENT,
			room TEXT NOT NULL,
			hash BLOB NOT NULL,
			payload TEXT NOT NULL,
			UNIQUE (room, hash)
		);
	`);
	const insert = legacy.prepare("INSERT INTO messages (room, hash, payload) VALUES (?, ?, ?)");
	const roomA = "3".repeat(64);
	const roomB = "4".repeat(64);
	insert.run(roomA, Buffer.from("h1"), btoa("first"));
	insert.run(roomB, Buffer.from("h2"), btoa("other"));
	insert.run(roomA, Buffer.from("h3"), btoa("second"));
	legacy.close();

	const migrated = startRelay({ port: 0, host: "localhost", file: dbFile, maxMegabytes: 64 });
	await new Promise(resolve => migrated.web.once("listening", resolve));
	const usual = port;
	port = (migrated.web.address() as AddressInfo).port;
	try {
		const reader = await client();
		assert.notEqual(reader.frames[0]![1], "legacy-store-id");
		reader.send(["join", roomA, 0]);
		reader.send(["join", roomB, 0]);
		await reader.settled();

		const roomAFrames = reader.frames.filter(([type, room]) => type === "messages" && room === roomA);
		const roomBFrames = reader.frames.filter(([type, room]) => type === "messages" && room === roomB);
		assert.deepEqual(roomAFrames.at(-1)![3], [btoa("first"), btoa("second")]);
		assert.equal(roomAFrames.at(-1)![2], 2);
		assert.deepEqual(roomBFrames.at(-1)![3], [btoa("other")]);
		assert.equal(roomBFrames.at(-1)![2], 1);
	} finally {
		port = usual;
		migrated.close();
	}
});

test("connection limits reject excess sockets and free slots on close", async () => {
	const limited = startRelay({
		port: 0,
		host: "localhost",
		file: join(folder, "limited.sqlite"),
		maxMegabytes: 64,
		maxConnections: 4,
		maxConnectionsPerIp: 2
	});
	await new Promise(resolve => limited.web.once("listening", resolve));
	const limitedPort = (limited.web.address() as AddressInfo).port;
	const openRaw = () =>
		new Promise<WsClient>((resolve, reject) => {
			const ws = new WsClient(`ws://localhost:${limitedPort}`);
			ws.once("open", () => resolve(ws));
			ws.once("error", reject);
		});
	try {
		const first = await openRaw();
		const second = await openRaw();
		await assert.rejects(openRaw);

		const closed = new Promise<void>(resolve => first.once("close", () => resolve()));
		first.close();
		await closed;

		const third = await openRaw();
		second.close();
		third.close();
	} finally {
		limited.close();
	}
});

test("join and leave cycling cancels superseded catch-up without duplicates", async () => {
	const room = "5".repeat(64);
	const [seeder, reader] = [await client(), await client()];
	const all = Array.from({ length: 120 }, (_, i) => btoa(`item ${i}`));
	all.forEach(payload => seeder.send(["send", room, payload]));
	await seeder.settled();

	reader.send(["join", room, 0]);
	reader.send(["leave", room]);
	reader.send(["join", room, 0]);
	await reader.until(() => reader.payloads().filter(payload => payload === all.at(-1)).length === 1);
	await reader.settled();
	// The first join's initial batch may already be in flight before leave arrives, but its later batches are cancelled.
	const received = reader.payloads();
	assert.equal(received.filter(payload => payload === all[50]).length, 1);
	assert.equal(received.filter(payload => payload === all.at(-1)).length, 1);
	assert.deepEqual(received.slice(-all.length), all);
});

test("control pings are answered with matching payload", async () => {
	const ws = new WsClient(`ws://localhost:${port}`);
	await new Promise<void>(resolve => ws.once("open", () => resolve()));
	try {
		const pong = new Promise<Buffer>(resolve => ws.once("pong", data => resolve(data)));
		ws.ping(Buffer.from("check"));
		assert.deepEqual(await pong, Buffer.from("check"));
	} finally {
		ws.close();
	}
});

test("slow readers are terminated on backpressure during catch-up", async () => {
	const bounded = startRelay({
		port: 0,
		host: "localhost",
		file: join(folder, "bounded.sqlite"),
		maxMegabytes: 64,
		maxBufferedBytes: 16_000
	});
	await new Promise(resolve => bounded.web.once("listening", resolve));
	const boundedPort = (bounded.web.address() as AddressInfo).port;
	const room = "6".repeat(64);
	const usual = port;
	port = boundedPort;
	try {
		const seeder = await client();
		const big = btoa("z".repeat(45_000));
		for (let i = 0; i < 45; i++) {
			seeder.send(["send", room, btoa(`${i}:`.padEnd(45_000, "z"))]);
		}
		await seeder.settled();

		const slow = new WsClient(`ws://localhost:${boundedPort}`);
		await new Promise<void>(resolve => slow.once("open", () => resolve()));
		const closed = new Promise<void>(resolve => slow.once("close", () => resolve()));
		// Stop reading TCP and send repeated live broadcasts so kernel buffers fill and backpressure triggers.
		(slow as unknown as { _socket: { pause(): void } })._socket.pause();
		slow.send(JSON.stringify(["join", room, 0]));
		await new Promise(resolve => setTimeout(resolve, 100));
		for (let i = 0; i < 60; i++) {
			seeder.send(["send", room, btoa(`live-${i}:`.padEnd(45_000, "y"))]);
		}
		// Also flood duplicate send confirmations on the slow socket itself (tests send() backpressure path directly).
		slow.send(JSON.stringify(["send", room, big]));
		for (let i = 0; i < 80; i++) slow.send(JSON.stringify(["send", room, big]));
		await Promise.race([
			closed,
			new Promise((_, reject) => setTimeout(() => reject(new Error("slow reader was not terminated")), 5000))
		]);
	} finally {
		port = usual;
		bounded.close();
	}
});

test("default per-IP limit is off behind a reverse proxy and idle TCP sockets do not block WebSockets", async () => {
	const proxied = startRelay({
		port: 0,
		host: "localhost",
		file: join(folder, "proxied.sqlite"),
		maxMegabytes: 64,
		maxConnections: 6
	});
	await new Promise(resolve => proxied.web.once("listening", resolve));
	const proxiedPort = (proxied.web.address() as AddressInfo).port;
	const tcpSockets: ReturnType<typeof createConnection>[] = [];
	const wsClients: WsClient[] = [];
	try {
		// Open 8 raw idle TCP connections (more than maxConnections=6); WebSockets must still be accepted.
		for (let i = 0; i < 8; i++) {
			const s = createConnection(proxiedPort, "localhost");
			await new Promise<void>(resolve => s.once("connect", resolve));
			tcpSockets.push(s);
		}
		// Open 6 WebSockets from the same proxy IP (default maxConnectionsPerIp=0 allows up to maxConnections).
		for (let i = 0; i < 6; i++) {
			const ws = new WsClient(`ws://localhost:${proxiedPort}`);
			await new Promise<void>(resolve => ws.once("open", resolve));
			wsClients.push(ws);
		}
		// 7th WebSocket is rejected by maxConnections.
		await assert.rejects(
			() =>
				new Promise<void>((resolve, reject) => {
					const extra = new WsClient(`ws://localhost:${proxiedPort}`);
					extra.once("open", () => {
						extra.close();
						resolve();
					});
					extra.once("error", reject);
				})
		);
	} finally {
		wsClients.forEach(ws => ws.close());
		tcpSockets.forEach(s => s.destroy());
		proxied.close();
	}
});

test("catch-up across many rooms drains cleanly without disconnecting slower readers", async () => {
	const multi = startRelay({
		port: 0,
		host: "localhost",
		file: join(folder, "multi.sqlite"),
		maxMegabytes: 64,
		maxBufferedBytes: 512_000
	});
	await new Promise(resolve => multi.web.once("listening", resolve));
	const multiPort = (multi.web.address() as AddressInfo).port;
	const usual = port;
	port = multiPort;
	try {
		const seeder = await client();
		const roomIds = Array.from({ length: 12 }, (_, i) => i.toString(16).padStart(64, "7"));
		const payload = btoa("m".repeat(30_000));
		for (const r of roomIds) {
			for (let j = 0; j < 4; j++) seeder.send(["send", r, btoa(`${r.slice(-2)}-${j}:`.padEnd(30_000, "m"))]);
		}
		await seeder.settled();

		const reader = await client();
		let closedEarly = false;
		void reader.closed.then(() => {
			closedEarly = true;
		});
		for (const r of roomIds) reader.send(["join", r, 0]);
		await reader.until(() => reader.payloads().length >= roomIds.length * 4);
		assert.equal(closedEarly, false);
		assert.equal(reader.payloads().length, roomIds.length * 4);
		void payload;
	} finally {
		port = usual;
		multi.close();
	}
});
