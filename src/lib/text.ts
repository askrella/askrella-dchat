export type TextPart = { text: string; href?: string };

/** Splits a message into plain text and web links. */
export function splitLinks(text: string): TextPart[] {
	const parts: TextPart[] = [];
	let end = 0;
	// A link also ends at characters that switch the writing direction: they could disguise where it goes.
	for (const match of text.matchAll(/https?:\/\/[^\s<>"\u200e\u200f\u202a-\u202e\u2066-\u2069]+/gi)) {
		// Punctuation at the end belongs to the sentence, and ")" only to a link that opened one.
		let href = match[0];
		const trailing = href.includes("(") ? ".,;:!?'…" : ".,;:!?'…)";
		while (trailing.includes(href.at(-1)!)) href = href.slice(0, -1);
		if (!URL.canParse(href)) continue;
		if (match.index > end) parts.push({ text: text.slice(end, match.index) });
		parts.push({ text: href, href });
		end = match.index + href.length;
	}
	if (end < text.length) parts.push({ text: text.slice(end) });
	return parts;
}

/** Room names carry hyphens because they are part of an address. */
export const formatRoomName = (name: string) => name.replaceAll("-", " ");

const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "short" });
const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const longDate = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" });
const longDateWithYear = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" });

/** Whole calendar days between two moments, in local time. Negative for the future. */
export function daysAgo(then: number, now = Date.now()) {
	const midnight = (moment: number) => new Date(moment).setHours(0, 0, 0, 0);
	return Math.round((midnight(now) - midnight(then)) / 86_400_000);
}

export const formatTime = (moment: number) => time.format(moment);

export function formatDay(moment: number, now = Date.now()) {
	const days = daysAgo(moment, now);
	if (days === 0) return "Today";
	if (days === 1) return "Yesterday";
	return (Math.abs(days) < 300 ? longDate : longDateWithYear).format(moment);
}

/** Short form for the rooms list. */
export function formatWhen(moment: number, now = Date.now()) {
	const days = daysAgo(moment, now);
	if (days === 0) return time.format(moment);
	if (days === 1) return "Yesterday";
	return (days > 1 && days < 7 ? weekday : shortDate).format(moment);
}
