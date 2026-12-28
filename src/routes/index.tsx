import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { Gains } from "../components/Gains";
import { Icon } from "../components/Icon";
import { KeyStrip } from "../components/Key";
import { MessageGroup } from "../components/Messages";
import { Proof } from "../components/Proof";
import { AddressBarForm } from "../components/RoomForm";
import { Site } from "../components/Site";
import { useHost } from "../lib/browser";
import { DINNER, EXAMPLE } from "../lib/example";
import { formatRoomName } from "../lib/text";

export const Route = createFileRoute("/")({
	head: () => ({
		meta: [
			{ title: "DChat: private group chat that opens with a link" },
			{
				name: "description",
				content:
					"Open an encrypted chat room, send the link, and everyone is in. No account, nothing to install."
			}
		]
	}),
	component: StartPage
});

function StartPage() {
	return (
		<Site
			nav={[
				["proof", "What the server sees"],
				["how", "How it works"],
				["questions", "Questions"]
			].map(([hash, label]) => (
				<Link
					key={hash}
					to="/"
					hash={hash}
					className="py-2.5 font-[550] no-underline hover:underline max-lg:hidden"
				>
					{label}
				</Link>
			))}
		>
			<FirstScreen />
			<Proof />
			<Gains />
			<HowItWorks />
			<Occasions />
			<Questions />
			<section className="bg-field py-[clamp(3.5rem,7vw,6rem)] text-on-field">
				<div className="start-width">
					<h2 className={`${HEADING} mb-8 max-w-[15em]`}>All it takes is two names: the room’s and yours.</h2>
					<div className="overflow-clip rounded-stage bg-window max-lg:-mx-2">
						<AddressBarForm />
					</div>
				</div>
			</section>
		</Site>
	);
}

const HEADING = "display text-[clamp(min(2.375rem,12.5vw),4.8vw,4.25rem)]";

function FirstScreen() {
	const [room, setRoom] = useState("");
	const name = room.trim() || formatRoomName(EXAMPLE.room);

	return (
		<section className="flow-root overflow-clip bg-field text-on-field">
			<div className="start-width">
				<h1
					tabIndex={-1}
					className="mt-2 display text-[clamp(min(2.875rem,14vw),7vw,6.25rem)] lg:mt-5 min-[82.5rem]:text-wrap"
				>
					Get everyone into a private chat with one link.
				</h1>
				<p className="mt-4 mb-6 max-w-124 text-[clamp(1.0625rem,1.35vw,1.25rem)] leading-[1.4] text-pretty text-on-field-soft min-[82.5rem]:-mt-22 min-[82.5rem]:ml-auto min-[82.5rem]:min-h-22 min-[82.5rem]:w-136 min-[82.5rem]:max-w-none">
					No account and nothing to install. Your browser encrypts every message before it leaves, so the
					server in between can’t read it.
				</p>
				<div className="overflow-clip rounded-t-stage bg-window text-on-plum max-lg:-mx-2">
					<AddressBarForm onRoomChange={setRoom} />
					<div
						role="img"
						aria-label="A room as it looks in DChat: a list of rooms on the left, and on the right a conversation between Mina, Jonas and you."
						className="grid h-84 grid-cols-[minmax(0,1fr)] lg:h-112 lg:grid-cols-[17.5rem_minmax(0,1fr)]"
					>
						<div className="pt-4 pl-3 max-lg:hidden">
							<PreviewRow
								open
								name={name}
								time="19:05"
								last="You: That it’s a tax seminar. She didn’t ask"
							/>
							<PreviewRow name="Client call" time="16:40" last="Priya: Sending the login in here." />
							<PreviewRow name="Ski weekend" time="Yesterday" last="Sam: The cabin sleeps eight." />
						</div>
						<div className="flex flex-col rounded-t-sheet bg-canvas p-4 text-ink lg:rounded-tr-none lg:px-6">
							<p className="mb-3 truncate room-title text-[1.375rem]">
								<bdi>{name}</bdi>
							</p>
							<ol className="mx-auto flex w-full max-w-184 flex-col gap-4.5">
								{DINNER.map(message => (
									<MessageGroup
										key={message.id}
										group={{ ...message, messages: [message] }}
										own={message.author === "You"}
									/>
								))}
							</ol>
							<div className="mx-auto mt-auto mb-1 flex w-full max-w-184 gap-2.5 text-soft">
								<span className="flex-1 rounded-control border-[1.5px] border-control px-3.5 py-2.5">
									Write a message
								</span>
								<span className="grid w-12 place-items-center rounded-control bg-action text-on-action">
									<Icon name="send" />
								</span>
							</div>
						</div>
					</div>
				</div>
			</div>
		</section>
	);
}

type PreviewRowProps = { open?: boolean; name: string; time: string; last: string };

const PreviewRow = ({ open, name, time, last }: PreviewRowProps) => (
	<div className={`rounded-l-xl px-3.5 py-2.75 text-sm ${open ? "bg-canvas text-soft" : "text-on-plum-soft"}`}>
		<p className="flex items-center justify-between gap-3">
			<bdi className={`truncate text-base font-[650] ${open ? "text-ink" : "text-on-plum"}`}>{name}</bdi>
			<span className="shrink-0 clock">{time}</span>
		</p>
		<p className="truncate">{last}</p>
	</div>
);

function HowItWorks() {
	const host = useHost();
	return (
		<section id="how" className="start-width pt-16 lg:pt-[clamp(5rem,9vw,8.5rem)]">
			<h2 className={HEADING}>How it works</h2>
			<div className="mt-9 grid grid-cols-[minmax(0,1fr)] gap-y-4 rounded-stage bg-plate px-4.5 pt-4 pb-5 text-on-plum-soft lg:grid-cols-[auto_minmax(0,1fr)] lg:gap-x-3 lg:px-7 lg:pt-6 lg:pb-6.5">
				<LinkPart border="border-current" note="Your browser asks the server for this part.">
					{host}/r/
					<wbr />
					<strong className="font-semibold text-on-plum">{EXAMPLE.room}</strong>
				</LinkPart>
				<LinkPart border="border-key text-on-plum" note="This part stays in the browser. It’s the key.">
					<span aria-hidden>
						<KeyStrip secret={EXAMPLE.secret} className="break-all lg:whitespace-nowrap" />
					</span>
				</LinkPart>
			</div>
			<ol className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-8 lg:grid-cols-3">
				<Step title="1. Name the room">
					Add your own name and you’re in. Your browser makes a new key for every room.
				</Step>
				<Step title="2. Send the link">
					It holds the room and its key. Whoever opens it can read and write, so send it only to people you
					want inside.
				</Step>
				<Step title="3. Write">
					The room stays in your list, so you can close the tab and come back to it later.
				</Step>
			</ol>
		</section>
	);
}

const LinkPart = ({ border, note, children }: { border: string; note: string; children: ReactNode }) => (
	<div className="min-w-0 lg:last:justify-self-start">
		<p className="font-mono text-base leading-[2.2] font-medium wrap-anywhere lg:text-[clamp(1rem,1.6vw,1.4375rem)]">
			{children}
		</p>
		<p className={`mt-2.5 border-t-2 pt-2.5 leading-snug lg:mt-3 ${border}`}>{note}</p>
	</div>
);

const Step = ({ title, children }: { title: string; children: ReactNode }) => (
	<li>
		<h3 className="display text-[clamp(min(1.75rem,10vw),2.6vw,2.375rem)]">{title}</h3>
		<p className="mt-2 text-lg text-pretty text-soft">{children}</p>
	</li>
);

function Occasions() {
	const occasions = [
		["Surprise for Lena", "Everyone gets the link except Lena. She’s in all your other groups."],
		[
			"Client call",
			"Two companies, no shared workspace. Put the link in the calendar invite and nobody waits for a guest account."
		],
		["Ski weekend", "Eight people, four different messengers. All of them can open a link."],
		[
			"Phone to laptop",
			"Open the same room on both and send yourself the address, the Wi-Fi password or that long link."
		]
	];
	return (
		<section className="mt-16 bg-field py-[clamp(3.5rem,6vw,5.5rem)] text-on-field lg:mt-[clamp(5rem,9vw,8.5rem)]">
			<div className="start-width">
				<h2 className={HEADING}>Rooms worth opening</h2>
				<ul className="mt-9">
					{occasions.map(([title, text]) => (
						<li
							key={title}
							className="grid grid-cols-[minmax(0,1fr)] items-baseline gap-x-12 gap-y-1 py-3.5 lg:grid-cols-2 lg:py-4.5"
						>
							<h3 className="display text-[clamp(min(2rem,11vw),4vw,3.5rem)]">{title}</h3>
							<p className="max-w-160 text-lg text-pretty text-on-field-soft">{text}</p>
						</li>
					))}
				</ul>
			</div>
		</section>
	);
}

function Questions() {
	const questions: [string, ReactNode][] = [
		[
			"What if the link leaks?",
			"Whoever has it can read everything written so far and write in the room. A link can’t be revoked. Open a new room and send that link to the people you want. If you give a room a passphrase when you create it, a leaked link alone opens nothing."
		],
		[
			"So how should I send it?",
			"In a way you trust. The room is only as safe as the way its link travels. If it has a passphrase, send that another way."
		],
		[
			"Who can read along?",
			"Everyone with the link, and with the passphrase if there is one. The server can’t: it stores encrypted data under an ID made from the link. It does see IP addresses, and when and how much is sent."
		],
		[
			"What do I still have to trust?",
			"The server that delivers this page. If someone changed its code, that code could read along, as with every web app. If that matters to you, host DChat yourself."
		],
		[
			"Can I delete messages?",
			"No. You can remove a room from your browser, which deletes its key and messages there. Everyone else keeps their copy."
		],
		[
			"Can someone pretend to be me?",
			"They can pick the same name, but they can’t write as you. DChat then shows a short code next to the name."
		],
		[
			"What if I lose my connection?",
			"Keep the page open. You can still read and write, and new messages wait on your device. They are sent when you’re back online."
		],
		["What is missing?", "Notifications, files and calls. DChat is for text."],
		[
			"Who makes it?",
			<>
				Askrella, a software agency from Ludwigsburg, Germany. You can{" "}
				<a href="https://github.com/askrella/askrella-dchat" className="text-link-plain">
					read the source code on GitHub
				</a>
				.
			</>
		]
	];
	return (
		<section id="questions" className="start-width pt-16 pb-12 lg:py-[clamp(5rem,9vw,8.5rem)]">
			<h2 className={HEADING}>Before you send the link</h2>
			<dl className="mt-10 gap-x-18 lg:columns-2">
				{questions.map(([question, answer]) => (
					<div key={question} className="break-inside-avoid pb-8">
						<dt className="text-[1.1875rem] leading-[1.3] font-bold">{question}</dt>
						<dd className="mt-1.5 text-[1.0625rem] text-pretty text-soft">{answer}</dd>
					</div>
				))}
			</dl>
		</section>
	);
}
