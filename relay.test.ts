import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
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
		"null",
		["send", ROOM, null],
		["send", ROOM, "<script>"],
		["send", ROOM, "A".repeat(MAX_PAYLOAD_LENGTH + 4)],
		["send", "__proto__", "aGk="],
		["join", { "*": "" }, 0],
		["join", ROOM, "0 OR 1=1"],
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
