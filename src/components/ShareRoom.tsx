import { useEffect, useRef, useState } from "react";
import type { Room } from "../lib/crypto";
import { formatRoomName } from "../lib/text";
import { Icon } from "./Icon";
import { RoomLink } from "./Key";

type CopyButtonProps = {
	text: string;
	children: string;
	copied: string;
	onFail?: () => void;
	className: string;
	autoFocus?: boolean;
};

export function CopyButton({ text, children, copied, onFail, className, autoFocus }: CopyButtonProps) {
	const [result, setResult] = useState("");

	useEffect(() => {
		if (!result) return;
		const timer = setTimeout(setResult, 2000, "");
		return () => clearTimeout(timer);
	}, [result]);

	async function copy() {
		try {
			await navigator.clipboard.writeText(text);
			setResult(copied);
		} catch {
			setResult("Copy failed");
			onFail?.();
		}
	}

	return (
		<>
			<button type="button" className={className} data-focus={autoFocus} onClick={() => void copy()}>
				<Icon name={result === copied ? "check" : "copy"} />
				{result || children}
			</button>
			<span role="status" className="sr-only">
				{result}
			</span>
		</>
	);
}

/** The link of a room, how to pass it on, and what that means. Not for server rendering. */
export function ShareRoom({ room, note, inDialog }: { room: Room; note: string; inDialog?: boolean }) {
	const size = inDialog ? "flex-1 max-md:min-h-12" : "max-md:min-h-12 max-md:flex-1";
	const link = useRef<HTMLSpanElement>(null);
	const url = `${location.origin}/r/${encodeURIComponent(room.name)}#${room.hash}`;

	return (
		<div className={inDialog ? "mt-2.5" : "mt-5"}>
			<div className="rounded-plate bg-plate px-4.5 pt-3 pb-4 text-[0.9375rem] text-on-plum-soft on-plum [&_strong]:text-on-plum">
				<RoomLink ref={link} room={room.name} secret={room.hash} />
				<p className="mt-1.5 leading-snug">{note}</p>
			</div>
			<div className="mt-3.5 flex flex-wrap gap-3">
				<CopyButton
					text={url}
					copied="Link copied"
					className={`btn-primary ${size}`}
					autoFocus
					// Selected, so that it can still be copied by hand.
					onFail={() => link.current && getSelection()?.selectAllChildren(link.current)}
				>
					Copy link
				</CopyButton>
				{"share" in navigator && (
					<button
						type="button"
						className={`btn-quiet ${size}`}
						// Rejects when people close the share sheet, which is fine.
						onClick={() => navigator.share({ title: formatRoomName(room.name), url }).catch(() => {})}
					>
						<Icon name="share" />
						Share
					</button>
				)}
			</div>
			<p className="mt-4 max-w-xl text-pretty text-soft">
				{room.locked ? (
					<>
						<strong className="font-[650] text-ink">People also need the passphrase.</strong> Send it
						another way than the link, for example by phone. DChat can’t show it to you again.
					</>
				) : (
					<>
						<strong className="font-[650] text-ink">
							Whoever has this link can read everything here and write.
						</strong>{" "}
						You can’t take it back, so send it in a way you trust.
					</>
				)}
			</p>
		</div>
	);
}
