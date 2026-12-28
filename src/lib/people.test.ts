import assert from "node:assert/strict";
import { test } from "node:test";
import type { Message } from "./crypto.ts";
import { assignColors, findNamesakes, groupMessages, markOf } from "./people.ts";

const noon = new Date(2026, 11, 28, 12).getTime();
const minutes = (count: number) => noon + count * 60_000;
let count = 0;
const message = (sender: string, author: string, sentAt = noon): Message => ({
	id: String(count++),
	sender,
	author,
	text: "",
	sentAt
});

test("a group ends with another sender, another name, a pause or a new day", () => {
	const sizes = (messages: Message[]) => groupMessages(messages).map(group => group.messages.length);
	assert.deepEqual(sizes([]), []);
	assert.deepEqual(
		sizes([message("a", "Ada"), message("a", "Ada", minutes(5)), message("a", "Ada", minutes(10))]),
		[3]
	);
	assert.deepEqual(sizes([message("a", "Ada"), message("a", "Ada", minutes(5) + 1)]), [1, 1]);
	assert.deepEqual(sizes([message("a", "Ada"), message("b", "Ada"), message("b", "Bob")]), [1, 1, 1]);

	const late = new Date(2026, 11, 28, 23, 59).getTime();
	const nights = groupMessages([message("a", "Ada", late), message("a", "Ada", late + 120_000)]);
	assert.deepEqual(
		nights.map(group => group.newDay),
		[true, true]
	);
	assert.equal(groupMessages([message("a", "Ada"), message("b", "Bob")])[1]?.newDay, false);
});

test("everyone who shares a name gets a code, except me", () => {
	const messages = [message("4f2c00", "Ada"), message("91be00", " ADA "), message("aaaa00", "Mina")];
	const namesake = findNamesakes(messages, "cccc00");
	assert.deepEqual(namesake(messages[0]!), { code: "4f2c", people: 2 });
	assert.deepEqual(namesake(messages[1]!), { code: "91be", people: 2 });
	assert.equal(namesake(messages[2]!), undefined);

	const withMe = findNamesakes([...messages, message("cccc00", "Mina")], "cccc00");
	assert.deepEqual(withMe(messages[2]!), { code: "aaaa", people: 2 });
	assert.equal(withMe(message("cccc00", "Mina")), undefined);
});

test("names that only look equal count as equal", () => {
	for (const lookalike of [
		"A\u200bda",
		"Ａda",
		"ada\u202e",
		"Ada\u0000",
		"Ada\u2800",
		"\u0410da",
		"Ad\u0430",
		"\u0391d\u03b1"
	]) {
		const namesake = findNamesakes([message("4f2c00", "Ada"), message("91be00", lookalike)], "me");
		assert.equal(namesake({ sender: "4f2c00", author: "Ada" })?.code, "4f2c", JSON.stringify(lookalike));
	}
	for (const lookalike of ["Min\u0430", "\u039cina", "Mina\u2800"]) {
		const namesake = findNamesakes([message("4f2c00", "Mina"), message("91be00", lookalike)], "me");
		assert.equal(namesake({ sender: "91be00", author: lookalike })?.code, "91be", JSON.stringify(lookalike));
	}
	for (const [real, spoof] of [
		["Ivan", "\u04c0van"],
		["Lena", "\u13deena"],
		["علی\u200cرضا", "علیرضا"]
	] as const) {
		const namesake = findNamesakes([message("4f2c00", real), message("91be00", spoof)], "me");
		assert.equal(namesake({ sender: "91be00", author: spoof })?.code, "91be", JSON.stringify(spoof));
	}
});

test("nobody else can simply be You", () => {
	for (const spoof of [
		"you",
		"Y\u043eu",
		"\u03a5ou",
		"You\u2800",
		"\u0423\u043eu",
		"Yo\u057d",
		"Y\u1d0fu",
		"\u028fou"
	]) {
		const namesake = findNamesakes([message("4f2c00", spoof)], "me");
		assert.deepEqual(
			namesake({ sender: "4f2c00", author: spoof }),
			{ code: "4f2c", people: 2 },
			JSON.stringify(spoof)
		);
	}
});

test("equal codes grow until they differ", () => {
	const namesake = findNamesakes([message("4f2cd1", "Ada"), message("4f2cd2", "Ada")], "me");
	assert.equal(namesake({ sender: "4f2cd1", author: "Ada" })?.code, "4f2cd1");
	assert.equal(namesake({ sender: "4f2cd2", author: "Ada" })?.code, "4f2cd2");
});

test("a mark is always the same, symmetric, and more than a dot", () => {
	for (let byte = 0; byte < 256; byte++) {
		const sender = `${"0".repeat(60)}07${byte.toString(16).padStart(2, "0")}`;
		const { color, cells } = markOf(sender);
		assert.deepEqual(markOf(sender), { color, cells });
		assert.equal(color, 1);
		assert.ok(cells.length >= 3);
		const drawn = new Set(cells.map(String));
		assert.equal(drawn.size, cells.length);
		cells.forEach(([x, y]) => assert.ok(drawn.has(`${2 - x},${y}`)));
	}
});

test("up to six people have different colors, and nobody changes theirs when others join", () => {
	const senders = Array.from({ length: 8 }, (_, index) => `${index}0007`);
	const everyone = senders.map(sender => message(sender, sender));
	const colors = assignColors(everyone);
	assert.equal(new Set(senders.slice(0, 6).map(sender => colors.get(sender))).size, 6);
	assert.ok(senders.every(sender => colors.get(sender)! < 6));
	const early = assignColors(everyone.slice(0, 3));
	senders.slice(0, 3).forEach(sender => assert.equal(early.get(sender), colors.get(sender)));
});
