// Not Uint8Array.toBase64(): browsers from before 2025 lack it, and a room must open there too.
export const toBase64 = (bytes: Uint8Array) => btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(""));
export const fromBase64 = (text: string) => Uint8Array.from(atob(text), char => char.charCodeAt(0));

/** 32 random bytes in the form a room link carries them. */
export function createSecret() {
	return toBase64(crypto.getRandomValues(new Uint8Array(32)))
		.replaceAll("+", "-")
		.replaceAll("/", "_")
		.replace("=", "");
}

/** False for a key that was cut off while copying. It would silently open another, empty room. */
export const isSecret = (value: unknown): value is string => typeof value === "string" && /^[\w-]{43}$/.test(value);

/** Turns whatever was typed into a name that is safe as one URL path segment. */
export function toRoomName(input: string) {
	return input
		.normalize("NFC")
		.replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
		.replace(/^-|-$/g, "");
}
