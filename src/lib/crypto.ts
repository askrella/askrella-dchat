// The protocol and its limits are described in SECURITY.md. Keep both in step.
import { ed25519 } from "@noble/curves/ed25519.js";
import { scryptAsync } from "@noble/hashes/scrypt.js";
import { shake256 } from "@noble/hashes/sha3.js";
import { bytesToHex, concatBytes } from "@noble/hashes/utils.js";
import { combineSigners, ecSigner, expandSeedXof } from "@noble/post-quantum/hybrid.js";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { MAX_NAME_LENGTH, MAX_PAYLOAD_LENGTH, MAX_TEXT_LENGTH } from "./limits.ts";
import { fromBase64, isValidRoomName, tidyPassphrase, toBase64, toBase64Url, toHash } from "./link.ts";

// By default noble also accepts special public keys for which one signature fits several messages.
const strictEd25519: typeof ed25519 = {
	...ed25519,
	verify: (signature, message, publicKey) => ed25519.verify(signature, message, publicKey, { zip215: false })
};
// Both signatures must be valid, so a break of either algorithm alone forges nothing.
const signer = combineSigners(32, expandSeedXof(shake256), ecSigner(strictEd25519), ml_dsa65);
const PUBLIC_KEY_BYTES = signer.lengths.publicKey!;
const SIGNATURE_BYTES = signer.lengths.signature!;

const VERSION = "dchat v2";
const IV_BYTES = 12;
const LENGTH_BYTES = 4;
/** Messages are padded to a multiple of this, so the relay learns little from their size. */
const PADDING_BYTES = 1024;

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

export type Message = {
	/** Contains the sender, so nobody can hide a message by reusing its id. */
	id: string;
	/** Hash of the key that signed the message. */
	sender: string;
	author: string;
	text: string;
	sentAt: number;
};

export type Room = {
	name: string;
	/** What follows the # in its link. */
	hash: string;
	/** Needs a passphrase as well as the link. */
	locked: boolean;
	/** What the relay sees instead of the room name. */
	id: string;
	key: CryptoKey;
};

export type Identity = { sender: string; publicKey: Uint8Array; secretKey: Uint8Array };

const sha256 = async (bytes: Uint8Array<ArrayBuffer>) => new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));

/** Slow and hungry for memory on purpose: people with the link could try passphrases on their own computers. */
export async function stretchPassphrase(name: string, secret: string, passphrase: string) {
	const salt = `${VERSION} passphrase ${name}\n${secret}`;
	return toBase64Url(await scryptAsync(tidyPassphrase(passphrase), salt, { N: 2 ** 17, r: 8, p: 1, dkLen: 32 }));
}

/** Characters that can visually disguise or reverse an author name (keeps ZWJ/variation selectors for compound emoji). */
const UNSAFE_AUTHOR =
	/[\p{Bidi_Control}\p{Cc}\u00ad\u034f\u115f\u1160\u17b4\u17b5\u180e\u200b\u200c\u2060-\u206f\u2800\u3164\ufeff\uffa0\u{e0000}-\u{e007f}]/gu;

/** The passphrase key comes from stretchPassphrase(). It adds to the secret and never replaces it. */
export async function openRoom(name: string, secret: string, passphraseKey = ""): Promise<Room> {
	if (!isValidRoomName(name)) throw new Error("invalid room name");
	const base = await crypto.subtle.importKey("raw", encoder.encode(secret + passphraseKey), "HKDF", false, [
		"deriveKey",
		"deriveBits"
	]);
	const hkdf = (purpose: string) => ({
		name: "HKDF",
		hash: "SHA-512",
		salt: encoder.encode(name),
		info: encoder.encode(`${VERSION} ${purpose}`)
	});
	const deriveBytes = async (purpose: string) =>
		new Uint8Array(await crypto.subtle.deriveBits(hkdf(purpose), base, 256));
	const [key, id, check] = await Promise.all([
		crypto.subtle.deriveKey(hkdf("message key"), base, { name: "AES-GCM", length: 256 }, false, [
			"encrypt",
			"decrypt"
		]),
		deriveBytes("room id"),
		deriveBytes("passphrase check")
	]);

	const locked = passphraseKey !== "";
	const hash = toHash(secret, locked ? toBase64Url(check).slice(0, 2) : undefined);
	return { name, hash, locked, id: bytesToHex(id), key };
}

/** The keys one browser signs with in one room. The seed never leaves this browser. */
export async function openIdentity(seed: string): Promise<Identity> {
	const { publicKey, secretKey } = signer.keygen(await sha256(encoder.encode(`${VERSION} signing seed ${seed}`)));
	return { sender: bytesToHex(await sha256(publicKey)), publicKey, secretKey };
}

/** Bound to the room and to both keys: neither a message nor half a signature can be used elsewhere. */
const signedPart = (room: Room, publicKey: Uint8Array, body: Uint8Array) =>
	concatBytes(encoder.encode(`${VERSION} message in ${room.id}\n`), publicKey, body);

const paddedLength = (length: number) => Math.ceil(length / PADDING_BYTES) * PADDING_BYTES;

const cipher = (room: Room, iv: Uint8Array<ArrayBuffer>) => ({
	name: "AES-GCM",
	iv,
	additionalData: encoder.encode(`${VERSION} ${room.id}`)
});

export async function encryptMessage(room: Room, identity: Identity, author: string, text: string) {
	const body = encoder.encode(JSON.stringify({ id: crypto.randomUUID(), author, text, sentAt: Date.now() }));
	const signature = signer.sign(signedPart(room, identity.publicKey, body), identity.secretKey);

	const usedBytes = LENGTH_BYTES + body.length + PUBLIC_KEY_BYTES + SIGNATURE_BYTES;
	const plain = new Uint8Array(paddedLength(usedBytes));
	new DataView(plain.buffer).setUint32(0, body.length);
	plain.set(concatBytes(body, identity.publicKey, signature), LENGTH_BYTES);

	const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
	const encrypted = new Uint8Array(await crypto.subtle.encrypt(cipher(room, iv), room.key, plain));
	return toBase64(concatBytes(iv, encrypted));
}

/** Returns null for anything not written with this room's key, changed on the way or without a valid signature. */
export async function decryptMessage(room: Room, payload: string): Promise<Message | null> {
	if (payload.length > MAX_PAYLOAD_LENGTH) return null;
	try {
		const packed = fromBase64(payload);
		const iv = packed.slice(0, IV_BYTES);
		const plain = new Uint8Array(
			await crypto.subtle.decrypt(cipher(room, iv), room.key, packed.subarray(IV_BYTES))
		);

		const bodyEnd = LENGTH_BYTES + new DataView(plain.buffer).getUint32(0);
		const keyEnd = bodyEnd + PUBLIC_KEY_BYTES;
		const body = plain.subarray(LENGTH_BYTES, bodyEnd);
		const publicKey = plain.slice(bodyEnd, keyEnd);
		const signatureEnd = keyEnd + SIGNATURE_BYTES;
		if (plain.length !== paddedLength(signatureEnd) || plain.subarray(signatureEnd).some(byte => byte !== 0)) {
			return null;
		}
		// Throws when a length is wrong.
		if (!signer.verify(plain.subarray(keyEnd, signatureEnd), signedPart(room, publicKey, body), publicKey)) {
			return null;
		}

		const { id, author, text, sentAt } = JSON.parse(decoder.decode(body)) as Record<string, unknown>;
		if (typeof id !== "string" || id.length > 36) return null;
		if (typeof author !== "string" || author.length > MAX_NAME_LENGTH) return null;
		const cleanAuthor = author.replace(UNSAFE_AUTHOR, "").trim();
		if (!cleanAuthor.replace(/\p{Default_Ignorable_Code_Point}/gu, "").trim()) return null;
		if (typeof text !== "string" || text.length > MAX_TEXT_LENGTH) return null;
		// Date ends at 8.64e15 ms; anything beyond makes Intl throw while rendering.
		if (typeof sentAt !== "number" || !(sentAt > 0 && sentAt <= 8.64e15)) return null;

		const sender = bytesToHex(await sha256(publicKey));
		return { id: `${sender}:${id}`, sender, author: cleanAuthor, text, sentAt };
	} catch {
		return null;
	}
}
