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

/** Two names count as equal when people could not see a difference. */
const comparable = (name: string) =>
	name
		.normalize("NFKC")
		.replace(/[\p{Default_Ignorable_Code_Point}\p{Cc}]/gu, "")
		.replace(/\s+/gu, " ")
		.trim()
		.toLowerCase();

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
