import { useHydrated } from "@tanstack/react-router";
import type { CSSProperties, Ref } from "react";
import { useHost } from "../lib/browser";
import { parseHash, SECRET_LENGTH } from "../lib/link";
import { formatRoomName } from "../lib/text";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

type KeyStripProps = {
	/** What follows the # in the link. Without it, an uncut key is shown: the server renders pages before the browser has made a key. */
	secret?: string;
	/** Position of a character that does not belong there. */
	wrongAt?: number;
	/** Cuts the teeth one after the other when the secret appears. */
	cutting?: boolean;
	className?: string;
};

/** The secret part of a room link as a key. The same secret always has the same shape. */
export function KeyStrip({ secret, wrongAt, cutting, className = "" }: KeyStripProps) {
	const chars = Array.from(secret ?? "x".repeat(SECRET_LENGTH));
	return (
		<span className={`key ${cutting ? "key-cutting" : ""} ${className}`}>
			<b className="key-bow">#</b>
			{chars.map((char, index) => (
				<b
					key={index}
					data-cut={secret ? Math.max(0, ALPHABET.indexOf(char)) % 4 : 0}
					className={
						!secret ? "text-transparent" : index === wrongAt ? "text-[#a3140c] underline" : undefined
					}
					// Set by the browser only: the policy in start.ts blocks style attributes in HTML.
					style={secret && cutting ? ({ "--delay": `${index * 16}ms` } as CSSProperties) : undefined}
				>
					{char}
				</b>
			))}
			{secret && parseHash(secret).secret.length < SECRET_LENGTH && <b className="key-gap" />}
		</span>
	);
}

type RoomLinkProps = { room: string; secret: string; wrongAt?: number; ref?: Ref<HTMLSpanElement> };

/** A whole room link. Selecting it by hand gives an address that works. */
export function RoomLink({ room, secret, wrongAt, ref }: RoomLinkProps) {
	const host = useHost();
	const scheme = useHydrated() ? `${location.protocol}//` : "";
	return (
		<span className="font-mono leading-[2.2] font-medium wrap-anywhere">
			<span className="sr-only select-none">
				Link to {formatRoomName(room)}
				{secret && ", with its key"}
			</span>
			<span ref={ref} aria-hidden>
				<span className="text-[0px]">{scheme}</span>
				{host}/r/
				<wbr />
				<strong className="font-semibold">{room}</strong>
				<wbr />
				{secret ? (
					<KeyStrip
						secret={secret}
						wrongAt={wrongAt}
						className="ml-[0.14em] inline-block max-w-full break-all"
					/>
				) : (
					<span className="ml-2 inline-block h-[1.9em] w-[min(100%,22em)] rounded-[0.4em_0.28em_0_0.4em] border-2 border-dashed border-on-plum-soft align-[-0.5em]" />
				)}
			</span>
		</span>
	);
}

/** The name of the app is a key as well: # is the bow, the name is the blade. */
export function Wordmark() {
	const teeth = [2, 0, 3, 1, 3];
	return (
		<span className="key inline-block font-display text-xl leading-[2.2] font-extrabold tracking-[0.01em] font-stretch-[84%] [&_b]:pb-[0.42em]">
			<span className="sr-only">DChat</span>
			<span aria-hidden>
				<b className="key-bow">#</b>
				{Array.from("DChat", (char, index) => (
					<b key={char} data-cut={teeth[index]}>
						{char}
					</b>
				))}
			</span>
		</span>
	);
}

/** The bow of the key alone. */
export function KeyMark({ className }: { className: string }) {
	return (
		<svg viewBox="0 0 32 32" className={className} aria-hidden>
			<path d="M7 1h24v22h-6v5h-6v-3h-6v6H7a6 6 0 0 1-6-6V7a6 6 0 0 1 6-6z" className="fill-key" />
			<path d="M12 5.5v17M20 5.5v17M6.5 10h19M6.5 18h19" className="fill-none stroke-on-key stroke-[3.4]" />
		</svg>
	);
}
