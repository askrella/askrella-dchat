import type { Message } from "./crypto";
import { daysAgo } from "./text.ts";

const GROUP_GAP_MS = 5 * 60 * 1000;
const CODE_LENGTH = 4;
const PERSON_COLORS = 6;

/** Messages one person wrote in a row, under one name. */
export type Group = { sender: string; author: string; messages: Message[]; newDay: boolean };

/** Expects messages in the order they are shown. */
export function groupMessages(messages: Message[]): Group[] {
	const groups: Group[] = [];
	for (const message of messages) {
		const group = groups.at(-1);
		const previous = group?.messages.at(-1);
		const newDay = !previous || daysAgo(previous.sentAt, message.sentAt) !== 0;
		if (
			group &&
			previous &&
			!newDay &&
			group.sender === message.sender &&
			group.author === message.author &&
			message.sentAt - previous.sentAt <= GROUP_GAP_MS
		) {
			group.messages.push(message);
		} else {
			groups.push({ sender: message.sender, author: message.author, messages: [message], newDay });
		}
	}
	return groups;
}

// Cross-script lookalikes folded before lowercasing so uppercase Greek/Cyrillic letters (e.g. Μ, Н, Υ, В) map properly.
const UPPER_CONFUSABLES: Record<string, string> = {
	// Greek
	"\u0391": "A",
	"\u0392": "B",
	"\u0395": "E",
	"\u0396": "Z",
	"\u0397": "H",
	"\u0399": "I",
	"\u039a": "K",
	"\u039c": "M",
	"\u039d": "N",
	"\u039f": "O",
	"\u03a1": "P",
	"\u03a4": "T",
	"\u03a5": "Y",
	"\u03a7": "X",
	// Cyrillic
	"\u0410": "A",
	"\u0412": "B",
	"\u0421": "C",
	"\u0415": "E",
	"\u041d": "H",
	"\u0406": "I",
	"\u0407": "I",
	"\u0408": "J",
	"\u041a": "K",
	"\u041c": "M",
	"\u041e": "O",
	"\u0420": "P",
	"\u0405": "S",
	"\u0422": "T",
	"\u0425": "X",
	"\u04ae": "Y",
	"\u0423": "Y",
	"\u0474": "V",
	"\u04c0": "I",
	"\u050c": "G",
	"\u051a": "Q",
	"\u051c": "W",
	// Armenian & Cherokee
	"\u0555": "O",
	"\u054d": "U",
	"\u0540": "H",
	"\u054f": "S",
	"\u13aa": "A",
	"\u13f4": "B",
	"\u13df": "C",
	"\u13a0": "D",
	"\u13ac": "E",
	"\u13c0": "G",
	"\u13bb": "H",
	"\u13e6": "K",
	"\u13de": "L",
	"\u13b7": "M",
	"\u13e2": "P",
	"\u13a1": "R",
	"\u13da": "S",
	"\u13a2": "T",
	"\u13d9": "V",
	"\u13b3": "W",
	"\u13c3": "Z"
};

const LOWER_CONFUSABLES: Record<string, string> = {
	// Cyrillic
	"\u0430": "a",
	"\u0432": "b",
	"\u0441": "c",
	"\u0435": "e",
	"\u043d": "h",
	"\u0456": "i",
	"\u0457": "i",
	"\u0458": "j",
	"\u043a": "k",
	"\u043c": "m",
	"\u043e": "o",
	"\u0440": "p",
	"\u0455": "s",
	"\u0442": "t",
	"\u0445": "x",
	"\u0443": "y",
	"\u04af": "y",
	"\u0475": "v",
	"\u0501": "d",
	"\u0261": "g",
	"\u04bb": "h",
	"\u04cf": "l",
	"\u051b": "q",
	"\u051d": "w",
	// Greek
	"\u03b1": "a",
	"\u03b2": "b",
	"\u03f2": "c",
	"\u03b5": "e",
	"\u03b9": "i",
	"\u03ba": "k",
	"\u03bd": "v",
	"\u03bf": "o",
	"\u03c1": "p",
	"\u03c4": "t",
	"\u03c5": "u",
	"\u03c7": "x",
	"\u03b3": "y",
	// Armenian, Latin small-caps & IPA lookalikes
	"\u0570": "h",
	"\u0578": "n",
	"\u057d": "u",
	"\u0585": "o",
	"\u0131": "i",
	"\u0237": "j",
	"\u017f": "s",
	"\u0251": "a",
	"\u026a": "i",
	"\u0274": "n",
	"\u0280": "r",
	"\u028b": "v",
	"\u028f": "y",
	"\u0299": "b",
	"\u029c": "h",
	"\u029f": "l",
	"\u1d00": "a",
	"\u1d04": "c",
	"\u1d05": "d",
	"\u1d07": "e",
	"\u1d0a": "j",
	"\u1d0b": "k",
	"\u1d0d": "m",
	"\u1d0f": "o",
	"\u1d18": "p",
	"\u1d1b": "t",
	"\u1d1c": "u",
	"\u1d20": "v",
	"\u1d21": "w",
	"\u1d22": "z",
	"\ua730": "f",
	"\ua731": "s",
	"\u2113": "l"
};

const fold = (text: string, table: Record<string, string>) => Array.from(text, char => table[char] ?? char).join("");

/** Two names count as equal when people could not see a difference. */
const comparable = (name: string) =>
	fold(
		fold(
			name.normalize("NFKC").replace(/[\p{Default_Ignorable_Code_Point}\p{Bidi_Control}\p{Cc}\u2800]/gu, ""),
			UPPER_CONFUSABLES
		).toLowerCase(),
		LOWER_CONFUSABLES
	)
		.replace(/\s+/gu, " ")
		.trim();

export type Namesake = { code: string; people: number };

/**
 * Finds out who shares a name with someone else in the room. They all get a code from their signing key.
 * "The first one" could not be left out, because senders can fake the time.
 */
export function findNamesakes(messages: Message[], ownSender: string) {
	const senders = new Map<string, Set<string>>();
	for (const { sender, author } of messages) {
		const name = comparable(author);
		senders.set(name, (senders.get(name) ?? new Set()).add(sender));
	}

	return function namesake({ sender, author }: { sender: string; author: string }): Namesake | undefined {
		if (sender === ownSender) return;
		const name = comparable(author);
		const sharing = new Set(senders.get(name)).add(sender);
		// Own messages are shown as "You", so nobody else can have that name for themselves.
		if (name === "you") sharing.add(ownSender);
		if (sharing.size < 2) return;

		const others = [...sharing].filter(other => other !== sender);
		let length = CODE_LENGTH;
		while (length < sender.length && others.some(other => other.startsWith(sender.slice(0, length)))) length++;
		return { code: sender.slice(0, length), people: sharing.size };
	};
}

/**
 * The look of a person: a color and cells of a 3 x 3 grid, both from their signing key.
 * Taken from the other end of the hash than the code, so that one does not give away the other.
 */
export function markOf(sender: string) {
	const color = parseInt(sender.slice(-4, -2), 16) % PERSON_COLORS;
	const bits = parseInt(sender.slice(-2), 16);
	const half: [number, number][] = [
		[0, 0],
		[1, 0],
		[0, 1],
		[0, 2],
		[1, 2]
	];
	let chosen = half.filter((_cell, index) => (bits >> index) & 1);
	// The center alone, or with a single cell, looks like a mistake.
	if (chosen.length < 2) chosen = [half[1]!, half[2]!];
	const mirrored = chosen.filter(([x]) => x === 0).map(([, y]): [number, number] => [2, y]);
	return { color, cells: [[1, 1] as [number, number], ...chosen, ...mirrored] };
}

/** Colors for everyone in a room. Who comes later moves on to a free one, so small groups never share a color. */
export function assignColors(messages: Message[]) {
	const colors = new Map<string, number>();
	for (const { sender } of messages) {
		if (colors.has(sender)) continue;
		const taken = new Set(colors.values());
		let { color } = markOf(sender);
		while (taken.has(color) && taken.size < PERSON_COLORS) color = (color + 1) % PERSON_COLORS;
		colors.set(sender, color);
	}
	return colors;
}
