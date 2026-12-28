import { useState, type ReactNode } from "react";
import { EXAMPLE, DINNER, sample } from "../lib/example";
import { findNamesakes } from "../lib/people";
import { formatRoomName } from "../lib/text";
import { Icon } from "./Icon";
import { KeyStrip, RoomLink } from "./Key";
import { MessageGroup } from "./Messages";
import { CopyButton } from "./ShareRoom";

const ADAS = [
	sample("Ada", "4f2c0216", "14:20", "The door code is 4819."),
	sample("Ada", "91be050d", "14:21", "No, it changed this morning. Ask me.")
];
const SAM = "0206";
const IN_THE_TUNNEL = [
	sample("Sam", SAM, "08:12", "Which platform?"),
	sample("You", "", "08:13", "Seven. I’m in the tunnel, back in a minute."),
	sample("Sam", SAM, "08:15", "Got it. Running.")
];

const Gain = ({ title, children }: { title: string; children: ReactNode }) => (
	<div className="flex flex-col gap-3.5 text-lg text-pretty text-soft">
		<h2 className="display text-[clamp(min(2rem,11vw),3.5vw,3.125rem)] text-ink">{title}</h2>
		{children}
	</div>
);

/** What visitors get, each with the part of the app that shows it. */
export function Gains() {
	const gap = "mt-16 lg:mt-[clamp(4.5rem,8vw,7.5rem)]";
	return (
		<>
			<section className="start-width pt-16 lg:pt-[clamp(5rem,9vw,8.5rem)]">
				<div className="grid grid-cols-[minmax(0,1fr)] items-center gap-7 lg:grid-cols-[5fr_7fr] lg:gap-20">
					<Gain title="Nobody has to sign up for anything.">
						<p className="max-w-136">
							Send the link in whatever app your group already uses. It opens in the browser, on a phone
							or a laptop. Pick a name and write.
						</p>
						<p className="max-w-136">
							There is no account, no email address, no phone number and no app to install.
						</p>
					</Gain>
					<LinkOpens />
				</div>
				<div className={`grid grid-cols-[minmax(0,1fr)] items-start gap-14 lg:grid-cols-[7fr_5fr] ${gap}`}>
					<div className="flex flex-col gap-7">
						<Tunnel />
						<Gain title="Keeps working without a signal.">
							<p className="max-w-136">
								Every browser that opened the room keeps an encrypted copy. If the connection drops, you
								can still read everything and keep writing. Your messages go out when you’re back.
							</p>
						</Gain>
					</div>
					<div className="flex flex-col gap-7">
						<Namesakes />
						<Gain title="Nobody else can write as you.">
							<p>
								Your browser signs every message. Nobody can fake one in your name, not even people in
								the room or whoever runs the server. If people pick the same name, each of them gets a
								short code.
							</p>
							<p className="text-[0.9375rem]">
								Two signatures, and both have to be valid: Ed25519 and ML-DSA-65, the post-quantum
								standard from NIST (FIPS 204).
							</p>
						</Gain>
					</div>
				</div>
			</section>

			<section className="mt-16 overflow-clip bg-plate py-[clamp(3.5rem,6vw,5.5rem)] text-on-plum lg:mt-[clamp(5rem,9vw,8.5rem)]">
				<div
					className="ml-[max(1.25rem,calc(50vw-38.75rem))] text-[clamp(2.75rem,6.2vw,6rem)] leading-[1.9] whitespace-nowrap"
					aria-hidden
				>
					<KeyStrip secret={EXAMPLE.secret} />
				</div>
				<div className="start-width mt-[clamp(2.5rem,5vw,4.5rem)] grid grid-cols-[minmax(0,1fr)] items-end gap-x-14 gap-y-6 lg:grid-cols-[7fr_5fr]">
					<h2 className="display text-[clamp(min(2.25rem,11vw),4.6vw,4rem)]">
						Built to withstand quantum computers.
					</h2>
					<div className="flex flex-col gap-3 text-lg text-pretty text-on-plum-soft">
						<p>
							A future quantum computer could break the way two devices agree on a key over the network.
							In DChat that step doesn’t exist. The key is already in the link you send.
						</p>
						<p className="text-[0.9375rem]">Messages are encrypted with AES-256.</p>
					</div>
				</div>
			</section>

			<section className="start-width">
				<div
					className={`grid grid-cols-[minmax(0,1fr)] items-center gap-x-20 gap-y-7 lg:grid-cols-[5fr_7fr] ${gap}`}
				>
					<Gain title="Run the server yourself.">
						<p>
							It only passes encrypted messages on, and it starts with one command. Use your own if you’d
							rather not use ours.
						</p>
					</Gain>
					<div className="flex flex-wrap items-center justify-between gap-4 rounded-stage bg-plate py-7 pr-7 pl-8 text-on-plum on-plum">
						<code className="font-mono text-[clamp(1.375rem,2.6vw,2.125rem)] font-medium">
							npm run relay
						</code>
						<CopyButton
							text="npm run relay"
							copied="Copied"
							className="btn bg-plate-raised pl-3.5 text-on-plum hover:bg-[color-mix(in_oklab,var(--color-plate-raised)_80%,white)]"
						>
							Copy command
						</CopyButton>
					</div>
				</div>
				<div
					className={`flex flex-wrap items-center justify-between gap-x-12 gap-y-3 rounded-stage border-2 border-dashed border-control p-5 lg:px-8 lg:pt-7 lg:pb-8 ${gap}`}
				>
					<h2 className="display text-[clamp(min(2rem,11vw),3.5vw,3.125rem)]">
						A cookie banner would go here.
					</h2>
					<p className="max-w-108 text-lg text-pretty text-soft">
						DChat sets no cookies, so it doesn’t need one. There are no ads, no analytics and no tracking
						either.
					</p>
				</div>
			</section>
		</>
	);
}

/** A link in another messenger, and the room it opens. */
function LinkOpens() {
	return (
		<div
			role="img"
			aria-label="A room link arrives in another messenger. The same link, opened in the browser, shows the messages and a field that asks for a name."
			className="grid grid-cols-[minmax(0,1fr)] gap-5 overflow-clip rounded-stage bg-field px-5 pt-5 lg:grid-cols-2 lg:gap-7 lg:px-9 lg:pt-10"
		>
			<div className="flex flex-col gap-2.5 rounded-stage bg-[light-dark(#eceef0,#22262b)] p-3 text-[0.9375rem] lg:h-92 lg:self-end lg:rounded-t-[1.75rem] lg:rounded-b-none lg:px-4 lg:py-5">
				<p className={OTHER_MESSENGER}>Don’t show Lena:</p>
				<p className={`${OTHER_MESSENGER} text-[0.8125rem] text-soft [&_strong]:text-ink`}>
					<RoomLink {...EXAMPLE} />
				</p>
			</div>
			<div className="flex h-96 flex-col gap-2.5 rounded-t-stage bg-canvas px-3 pt-4 lg:h-106 lg:rounded-t-[1.75rem] lg:px-4 lg:pt-5">
				<p className="mb-1 room-title text-[1.1875rem]">{formatRoomName(EXAMPLE.room)}</p>
				<ol className="flex flex-col gap-4.5 text-[0.9375rem]">
					{DINNER.slice(0, 2).map(message => (
						<MessageGroup key={message.id} group={{ ...message, messages: [message] }} />
					))}
				</ol>
				<div className="-mx-3 mt-auto border-t border-line px-3 pt-3.5 pb-4.5 lg:-mx-4 lg:px-4">
					<p className="font-bold">Pick a name to write here</p>
					<div className="mt-1.5 flex gap-2">
						<span className="flex-1 rounded-control border-[1.5px] border-control px-3 py-1.75">Priya</span>
						<span className="grid place-items-center rounded-control bg-action px-3.5 font-[650] text-on-action">
							Save
						</span>
					</div>
				</div>
			</div>
		</div>
	);
}

const OTHER_MESSENGER = "rounded-2xl bg-[light-dark(#fff,#33393f)] px-3 py-2.5";

function Tunnel() {
	const [online, setOnline] = useState(false);
	return (
		<div className="flex min-h-86 flex-col justify-between gap-6 rounded-stage bg-sunken p-6 [&_ol]:[--color-sunken:var(--color-panel)]">
			<ol className="flex flex-col gap-4.5">
				{IN_THE_TUNNEL.slice(0, online ? 3 : 2).map(message => (
					<MessageGroup
						key={message.id}
						group={{ ...message, messages: [message] }}
						own={message.author === "You"}
						isWaiting={({ author }) => !online && author === "You"}
						newSince={message.text === IN_THE_TUNNEL[2]!.text ? 0 : undefined}
					/>
				))}
			</ol>
			<div className="flex flex-wrap items-center justify-between gap-4">
				<p role="status" className="flex items-center gap-2">
					<Icon name={online ? "check" : "offline"} />
					{online ? "Sent" : "You’re offline"}
				</p>
				<button type="button" className="btn-primary" onClick={() => setOnline(!online)}>
					{online ? "Back into the tunnel" : "Leave the tunnel"}
				</button>
			</div>
		</div>
	);
}

function Namesakes() {
	const namesake = findNamesakes(ADAS, "");
	return (
		<div className="grid min-h-86 content-center rounded-stage bg-field px-[16px] py-9 lg:px-7">
			<ol className="flex flex-col gap-4.5 rounded-sheet bg-canvas px-[14px] pt-5.5 pb-6 lg:px-4.5">
				{ADAS.map(message => (
					<MessageGroup
						key={message.id}
						group={{ ...message, messages: [message] }}
						namesake={namesake(message)}
					/>
				))}
			</ol>
		</div>
	);
}
