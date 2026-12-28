// Not Uint8Array.toBase64(): browsers from before 2025 lack it, and a room must open there too.
export const toBase64 = (bytes: Uint8Array) => btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(""));
export const fromBase64 = (text: string) => Uint8Array.from(atob(text), char => char.charCodeAt(0));

/** The variant that is safe in a URL. */
export const toBase64Url = (bytes: Uint8Array) =>
	toBase64(bytes).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

export const SECRET_LENGTH = 43;
export const MAX_ROOM_NAME_LENGTH = 200;

/** 32 random bytes in the form a room link carries them. */
export const createSecret = () => toBase64Url(crypto.getRandomValues(new Uint8Array(32)));

/** False for a key that was cut off while copying. It would silently open another, empty room. */
export const isSecret = (value: unknown): value is string => typeof value === "string" && /^[\w-]{43}$/.test(value);

/** Rejects empty, oversized, or control-character room names (including NUL, which collides in HKDF salt padding). */
export const isValidRoomName = (value: unknown): value is string =>
	typeof value === "string" && value.length > 0 && value.length <= MAX_ROOM_NAME_LENGTH && !/\p{Cc}/u.test(value);

/**
 * Stands before the key when the room has a passphrase, with two characters that reveal a typo.
 * No key contains a dot, so a link that was cut off cannot pass for one without a passphrase.
 */
const PASSPHRASE_MARK = /^p([\w-]{2})\./;

export const toHash = (secret: string, check?: string) => (check === undefined ? secret : `p${check}.${secret}`);

/** What follows the # in a room link, in parts. */
export function parseHash(hash: string) {
	const [mark = "", check] = PASSPHRASE_MARK.exec(hash) ?? [];
	return { mark, check, secret: hash.slice(mark.length) };
}

/** Turns whatever was typed into a name that is safe as one URL path segment. */
export function toRoomName(input: string) {
	return input
		.normalize("NFC")
		.replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
		.replace(/^-|-$/g, "");
}

/** The same characters can be typed in different ways, depending on the keyboard. */
export const tidyPassphrase = (input: string) => input.normalize("NFKC").trim().replace(/\s+/g, " ");

/**
 * Characters that can visually disguise or reverse a display name.
 * Keeps ZWNJ (U+200C, needed for Persian/Indic names), ZWJ (U+200D), and variation selectors for compound emoji.
 */
const UNSAFE_AUTHOR =
	/[\p{Bidi_Control}\p{Cc}\u00ad\u034f\u115f\u1160\u17b4\u17b5\u180e\u200b\u2060-\u206f\u2800\u3164\ufeff\uffa0\u{e0000}-\u{e007f}]/gu;

/** Cleans a display name for both forms and received messages; returns "" if nothing visible remains. */
export function cleanAuthorName(input: string) {
	const cleaned = input.replace(UNSAFE_AUTHOR, "").trim();
	return cleaned.replace(/\p{Default_Ignorable_Code_Point}/gu, "").trim() ? cleaned : "";
}
