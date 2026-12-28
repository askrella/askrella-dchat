export type TextPart = { text: string; href?: string };

const URL_PATTERN = /https?:\/\/[^\s<>"\p{Bidi_Control}\p{Default_Ignorable_Code_Point}\p{Cc}\u2800]+/giu;

function formatPunycodeUrl(raw: string, hostname: string) {
	const schemeEnd = raw.indexOf("://") + 3;
	const hostEnd = raw.slice(schemeEnd).search(/[\\/:?#]/);
	const rest = hostEnd === -1 ? "" : raw.slice(schemeEnd + hostEnd);
	return `${raw.slice(0, schemeEnd)}${hostname}${rest}`;
}

/** Splits a message into plain text and web links. */
export function splitLinks(text: string): TextPart[] {
	const parts: TextPart[] = [];
	let end = 0;
	// A link also ends at directional, control, and invisible characters: they could disguise where it goes.
	for (const match of text.matchAll(URL_PATTERN)) {
		// Punctuation at the end belongs to the sentence, and ")" only to a link that opened one.
		let href = match[0];
		const trailing = href.includes("(") ? ".,;:!?'…" : ".,;:!?'…)";
		while (trailing.includes(href.at(-1)!)) href = href.slice(0, -1);
		const afterScheme = href.slice(href.indexOf("://") + 3);
		if (/^[/\\]/.test(afterScheme)) continue;
		const parsed = URL.parse(href);
		if (!parsed) continue;
		// Skip URLs with userinfo (e.g. https://trusted@evil.example): they disguise the real host.
		const authority = afterScheme.split(/[/?#]/, 1)[0] ?? "";
		if (parsed.username || parsed.password || authority.includes("@")) continue;
		if (match.index > end) parts.push({ text: text.slice(end, match.index) });
		// Show punycode for IDN hosts so homoglyph domains cannot masquerade as ASCII ones.
		const display = parsed.hostname.split(".").some(label => label.startsWith("xn--"))
			? formatPunycodeUrl(href, parsed.hostname)
			: href;
		parts.push({ text: display, href: parsed.href });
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
