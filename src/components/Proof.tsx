import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { NO_AUTOFILL } from "../lib/browser";
import type { Identity, Room } from "../lib/crypto";
import { DINNER, DINNER_ON_RELAY, EXAMPLE } from "../lib/example";
import { createSecret } from "../lib/link";
import { formatRoomName, formatTime } from "../lib/text";
import { KeyMark, RoomLink } from "./Key";
import { Mark, personColor } from "./Messages";

const WRONG_AT = 11;
const WRONG_SECRET = `${EXAMPLE.secret.slice(0, WRONG_AT)}w${EXAMPLE.secret.slice(WRONG_AT + 1)}`;
const KEY_STEPS: Record<string, number> = {
	ArrowLeft: -5,
	ArrowDown: -5,
	ArrowRight: 5,
	ArrowUp: 5,
	PageDown: -20,
	PageUp: 20,
	Home: -100,
	End: 100
};
/** Enough to fill every bubble. */
const SHOWN_CHARS = 1200;

type Lab = {
	crypto: typeof import("../lib/crypto");
	room: Room;
	wrongRoom: Room;
	people: Identity[];
	/** Of the messages that visitors cannot change. */
	payloads: string[];
};

async function openLab(): Promise<Lab> {
	const crypto = await import("../lib/crypto");
	const [room, wrongRoom, ...people] = await Promise.all([
		crypto.openRoom(EXAMPLE.room, EXAMPLE.secret),
		crypto.openRoom(EXAMPLE.room, WRONG_SECRET),
		...DINNER.map(() => crypto.openIdentity(createSecret()))
	]);
	const payloads = await Promise.all(
		DINNER.slice(0, -1).map(({ author, text }, index) => crypto.encryptMessage(room, people[index]!, author, text))
	);
	return { crypto, room, wrongRoom, people, payloads };
}

/** One conversation, drawn twice on top of each other: for people with the key and for the server. */
export function Proof() {
	const [ownText, setOwnText] = useState(DINNER.at(-1)!.text);
	const [wrongKey, setWrongKey] = useState(false);
	const [lab, setLab] = useState<Lab>();
	const [server, setServer] = useState(DINNER_ON_RELAY);
	const [texts, setTexts] = useState<(string | undefined)[]>(DINNER.map(({ text }) => text));
	const section = useRef<HTMLElement>(null);
	const band = useRef<HTMLDivElement>(null);

	// The encryption is a large part of the app, so it loads when the section comes near.
	useEffect(() => {
		if (!isSecureContext) return;
		const observer = new IntersectionObserver(
			([entry]) => {
				if (!entry?.isIntersecting) return;
				observer.disconnect();
				openLab().then(setLab, error => console.error("The example stays as it was delivered", error));
			},
			{ rootMargin: "800px" }
		);
		observer.observe(section.current!);
		return () => observer.disconnect();
	}, []);

	useEffect(() => {
		if (!lab) return;
		let current = true;
		void (async () => {
			const own = await lab.crypto.encryptMessage(lab.room, lab.people.at(-1)!, "Ada", ownText);
			const payloads = [...lab.payloads, own];
			const room = wrongKey ? lab.wrongRoom : lab.room;
			const read = await Promise.all(payloads.map(payload => lab.crypto.decryptMessage(room, payload)));
			if (!current) return;
			setServer({
				roomId: lab.room.id,
				length: own.length,
				payloads: payloads.map(payload => payload.slice(0, SHOWN_CHARS))
			});
			setTexts(read.map(message => message?.text));
		})();
		return () => {
			current = false;
		};
	}, [lab, ownText, wrongKey]);

	const opened = texts.some(text => text !== undefined);
	const size = `${(server.length / 1000).toFixed(1)} kB`;
	// Both layers need bubbles of the same size, also while the left one is empty.
	const shapes = [...DINNER.slice(0, -1).map(({ text }) => text), ownText || "\u00a0"];

	return (
		<section ref={section} id="proof" className="pt-[clamp(4rem,8vw,7rem)]">
			<div className="start-width">
				<h2 className="display text-[clamp(min(2.375rem,12.5vw),4.8vw,4.25rem)]">
					This is all the server gets.
				</h2>
				<p className="mt-4 max-w-160 text-[1.1875rem] leading-[1.45] text-pretty text-soft">
					One room, seen twice. Drag the key: the left side is what you and your friends read, the right side
					is what the server in between stores.
				</p>
			</div>

			<div
				ref={band}
				className="relative mt-9 h-124 cursor-ew-resize touch-pan-y overflow-clip border-y border-line select-none [--split:50%] lg:h-152"
				{...useDrag(band)}
			>
				<div className="absolute inset-0 flex flex-col justify-end bg-plate px-5 pb-8 text-on-plum-soft lg:pb-11">
					<h3 className="absolute top-5 right-[max(1.25rem,calc(50%-38.75rem))] max-w-38 text-right leading-tight font-[650] text-on-plum lg:max-w-none lg:text-lg">
						On the server
						<small className="block text-sm font-normal text-on-plum-soft lg:text-[0.9375rem]">
							Room ID {server.roomId.slice(0, 12)}…
						</small>
					</h3>
					<ol aria-hidden className={LINES}>
						{DINNER.map(({ sentAt }, index) => (
							<li key={sentAt} className={index === 2 ? OWN_LINE : LINE}>
								{index < 2 && <span />}
								<p className={`${LINE_HEAD} text-sm lg:text-base`}>
									Arrived {formatTime(sentAt)}, {size}
								</p>
								<div className={`relative col-start-2 bg-plate-raised text-transparent ${BUBBLE}`}>
									{shapes[index]}
									<p className="absolute inset-x-3 top-1/2 h-[round(down,calc(100%-0.75rem),1.125rem)] -translate-y-1/2 overflow-hidden font-mono text-[0.8125rem] leading-[1.125rem] font-medium break-all whitespace-normal text-lilac lg:inset-x-4.5 lg:h-[round(down,calc(100%-1.25rem),1.375rem)] lg:text-[1.0625rem] lg:leading-[1.375rem]">
										{server.payloads[index]}
									</p>
								</div>
							</li>
						))}
					</ol>
				</div>

				<div className="absolute inset-0 flex flex-col justify-end bg-canvas px-5 pb-8 [clip-path:inset(0_calc(100%-var(--split))_0_0)] lg:pb-11">
					<h3 className="absolute top-5 left-[max(1.25rem,calc(50%-38.75rem))] max-w-38 leading-tight font-[650] lg:max-w-none lg:text-lg">
						In the room
						<small className="block text-sm font-normal text-soft lg:text-[0.9375rem]">
							{formatRoomName(EXAMPLE.room)}
						</small>
						<span role="status" className="mt-1.5 block text-danger">
							{!opened && "Nothing opens with this key."}
						</span>
					</h3>
					<ol className={LINES}>
						{DINNER.map(({ author, sender, sentAt }, index) => {
							const own = index === 2;
							const text = texts[index];
							const known = text !== undefined;
							return (
								<li key={sentAt} className={own ? OWN_LINE : LINE}>
									{!own && (
										<Mark
											sender={sender}
											className={`size-6 lg:size-9 ${known ? "" : "invisible"}`}
										/>
									)}
									<p
										className={`${LINE_HEAD} lg:text-lg ${known ? "" : "invisible"} ${own ? "" : personColor(sender)}`}
									>
										<span className="font-[650]">{author}</span>
										<time className="clock text-[0.875em] text-soft">{formatTime(sentAt)}</time>
									</p>
									<p
										dir="auto"
										aria-hidden={!known}
										className={`col-start-2 ${BUBBLE} ${own ? "bg-own" : "bg-sunken"} ${known ? "" : "text-transparent"}`}
									>
										{text || shapes[index]}
									</p>
								</li>
							);
						})}
					</ol>
				</div>
				<KeyHandle />
			</div>

			<div className="start-width grid grid-cols-[minmax(0,1fr)] items-end gap-5 pt-8 lg:grid-cols-2 lg:gap-x-12 lg:gap-y-6">
				<div>
					<label htmlFor="proof-text" className="mb-1.5 block font-semibold">
						Write your own message
					</label>
					<input
						id="proof-text"
						className="field min-h-14 text-lg"
						value={ownText}
						onChange={event => setOwnText(event.target.value)}
						maxLength={120}
						{...NO_AUTOFILL}
						dir="auto"
					/>
				</div>
				<p className="max-w-xl text-soft">
					It is signed and encrypted right here on this page, again with every letter you type. The server
					can’t read names, texts or the room name. Every message is filled up to a full kilobyte, so even the
					length gives little away. It does see your IP address and when something is sent.
				</p>
				<div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-plate bg-plate px-4.5 pt-3 pb-4 text-[0.9375rem] text-on-plum-soft on-plum lg:col-span-full [&_strong]:text-on-plum">
					<div className="min-w-0">
						<RoomLink
							room={EXAMPLE.room}
							secret={wrongKey ? WRONG_SECRET : EXAMPLE.secret}
							wrongAt={wrongKey ? WRONG_AT : undefined}
						/>
					</div>
					<button
						type="button"
						className="btn bg-plate-raised text-on-plum hover:bg-[color-mix(in_oklab,var(--color-plate-raised)_80%,white)] disabled:opacity-60"
						disabled={!lab}
						onClick={() => setWrongKey(!wrongKey)}
					>
						{wrongKey ? "Put the letter back" : "Change one letter of the key"}
					</button>
				</div>
			</div>
		</section>
	);
}

const LINES =
	"mx-auto flex w-full max-w-5xl flex-col gap-6 text-lg leading-[1.35] lg:text-[clamp(1.125rem,2.15vw,1.875rem)]";
const LINE = "grid grid-cols-[1.75rem_minmax(0,1fr)] justify-items-start gap-x-2.5 lg:grid-cols-[2.5rem_minmax(0,1fr)]";
const OWN_LINE = "flex flex-col items-end pl-9.5";
const LINE_HEAD = "flex min-h-7 items-center gap-2 text-base leading-tight lg:min-h-10";
const BUBBLE =
	"max-w-[min(100%,46rem)] rounded-[1.125rem] px-3.5 py-2.5 wrap-anywhere whitespace-pre-wrap lg:px-5.5 lg:py-3.5";

const moveKey = (band: HTMLElement, percent: number) => {
	const split = Math.max(0, Math.min(100, percent));
	band.style.setProperty("--split", `${split}%`);
	const handle = band.querySelector("[role=slider]");
	handle?.setAttribute("aria-valuenow", String(Math.round(split)));
	handle?.setAttribute("aria-valuetext", `${Math.round(split)}% of the chat is readable`);
};
const keyPosition = (band: HTMLElement) => parseFloat(getComputedStyle(band).getPropertyValue("--split"));

function useDrag(band: { current: HTMLDivElement | null }) {
	const touched = useRef(false);

	// Once, when it comes into view, the key slides in from the right to show that it can be moved.
	useEffect(() => {
		const element = band.current!;
		const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
		if (calm || element.getBoundingClientRect().top < innerHeight) return;
		moveKey(element, 88);
		const observer = new IntersectionObserver(
			([entry]) => {
				if (!entry?.isIntersecting) return;
				observer.disconnect();
				const start = performance.now();
				requestAnimationFrame(function slide(now) {
					if (touched.current) return;
					const time = Math.min(1, Math.max(0, now - start) / 900);
					moveKey(element, 50 + 38 * (1 - time) ** 4);
					if (time < 1) requestAnimationFrame(slide);
				});
			},
			{ threshold: 0.35 }
		);
		observer.observe(element);
		return () => observer.disconnect();
	}, [band]);

	function follow(event: PointerEvent<HTMLDivElement>) {
		const { left, width } = event.currentTarget.getBoundingClientRect();
		moveKey(event.currentTarget, ((event.clientX - left) / width) * 100);
	}

	return {
		onPointerDown(event: PointerEvent<HTMLDivElement>) {
			if (event.button !== 0) return;
			touched.current = true;
			event.currentTarget.setPointerCapture(event.pointerId);
			follow(event);
		},
		onPointerMove(event: PointerEvent<HTMLDivElement>) {
			if (event.currentTarget.hasPointerCapture(event.pointerId)) follow(event);
		},
		onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
			const step = KEY_STEPS[event.key];
			if (!step) return;
			event.preventDefault();
			touched.current = true;
			moveKey(event.currentTarget, keyPosition(event.currentTarget) + step);
		}
	};
}

function KeyHandle() {
	return (
		<div className="absolute inset-y-0 left-(--split) -ml-0.5 w-1 bg-key">
			<button
				type="button"
				role="slider"
				aria-label="Move the key across the chat"
				aria-valuemin={0}
				aria-valuemax={100}
				aria-valuenow={50}
				aria-valuetext="Half of the chat is readable"
				className="absolute top-26 left-1/2 size-15 -translate-1/2 cursor-ew-resize touch-none focus-visible:rounded-xl focus-visible:outline-offset-4 lg:top-22 lg:size-20"
			>
				<KeyMark className="size-full" />
			</button>
		</div>
	);
}
