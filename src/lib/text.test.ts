import assert from "node:assert/strict";
import { test } from "node:test";
import { formatDay, formatWhen, splitLinks } from "./text.ts";

const links = (text: string) => splitLinks(text).flatMap(part => part.href ?? []);

test("links are found without the punctuation around them", () => {
	assert.deepEqual(links("See https://a.example/x?y=1#z, or (http://b.example/)."), [
		"https://a.example/x?y=1#z",
		"http://b.example/"
	]);
	assert.deepEqual(links("https://en.wikipedia.org/wiki/Key_(lock)"), ["https://en.wikipedia.org/wiki/Key_(lock)"]);
});

test("only web links become links, and no text gets lost", () => {
	assert.deepEqual(links("javascript:alert(1) data:text/html,x https://"), []);
	for (const text of ["", "plain", "a https://a.example b", "https://a.example", "x\nhttps://a.example.\ny"]) {
		assert.equal(
			splitLinks(text)
				.map(part => part.text)
				.join(""),
			text
		);
	}
});

test("a link cannot hide its address behind a change of direction", () => {
	assert.deepEqual(links("https://bad.example/\u202emoc.doog"), ["https://bad.example/"]);
	assert.deepEqual(links("https://\u061c192.0.2.1@198.51.100.2/login"), []);
	assert.deepEqual(links("https://trusted.example\u2800@evil.example"), ["https://trusted.example/"]);
});

test("links with userinfo are not linked and IDN hosts show punycode", () => {
	assert.deepEqual(links("https://trusted.example@evil.example/login"), []);
	assert.deepEqual(links("https://trusted.example\u2215invite@evil.example"), []);
	assert.deepEqual(links("https://@evil.example"), []);
	assert.deepEqual(links("https:///@evil.example"), []);
	assert.deepEqual(links("https://evil.example\\@trusted.example"), []);
	assert.deepEqual(links("https://mastodon.social/@ada"), ["https://mastodon.social/@ada"]);

	const idn = splitLinks("Visit https://\u0430skrella.de/login now");
	assert.deepEqual(idn, [
		{ text: "Visit " },
		{ text: "https://xn--skrella-1fg.de/login", href: "https://xn--skrella-1fg.de/login" },
		{ text: " now" }
	]);

	const backslashIdn = splitLinks("https://\u0430skrella.de\\login");
	assert.deepEqual(backslashIdn, [
		{ text: "https://xn--skrella-1fg.de\\login", href: "https://xn--skrella-1fg.de/login" }
	]);
	assert.deepEqual(links("https:///\u0430skrella.de/login"), []);
});

test("days are calendar days, also across a clock change", () => {
	const at = (...parts: [number, number, number, number, number]) => new Date(...parts).getTime();
	assert.equal(formatDay(at(2026, 2, 28, 23, 59), at(2026, 2, 29, 0, 1)), "Yesterday");
	assert.equal(formatDay(at(2026, 2, 29, 0, 1), at(2026, 2, 29, 23, 59)), "Today");
	assert.equal(formatWhen(at(2026, 2, 28, 9, 5), at(2026, 2, 28, 23, 0)), "09:05");
	assert.equal(formatWhen(at(2026, 2, 25, 9, 5), at(2026, 2, 28, 23, 0)), "Wed");
	assert.equal(formatWhen(at(2026, 0, 2, 9, 5), at(2026, 2, 28, 23, 0)), "2 Jan");
});
