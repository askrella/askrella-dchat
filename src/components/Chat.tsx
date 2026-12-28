import { Navigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { NO_AUTOFILL, useAfter, useMedia, useNetwork, useNow, usePageVisible } from "../lib/browser";
import { saveName, useOwnName } from "../lib/identity";
import { saveLastRoom } from "../lib/lastRoom";
import { MAX_NAME_LENGTH, MAX_TEXT_LENGTH } from "../lib/limits";
import { cleanAuthorName } from "../lib/link";
import { assignColors, findNamesakes, groupMessages } from "../lib/people";
import { getDraft, markRead, sendMessage, setDraft, useRooms, type RoomState } from "../lib/rooms";
import { formatDay, formatRoomName, formatTime } from "../lib/text";
import { InviteDialog, RemoveDialog } from "./Dialog";
import { BackToRooms, useIsWaiting } from "./Frame";
import { Icon } from "./Icon";
import { MessageGroup } from "./Messages";
import { MenuItem, Popup } from "./Popup";
import { ShareRoom } from "./ShareRoom";

type ChatProps = { roomId: string; /** Created here a moment ago, so it is certainly empty. */ created: boolean };

export function Chat({ roomId, created }: ChatProps) {
	const state = useRooms().rooms.find(({ room }) => room.id === roomId);
	const [wasOpen, setWasOpen] = useState(false);
	if (state && !wasOpen) setWasOpen(true);

	// Removed here or in another tab.
	if (!state) return wasOpen ? <Navigate to="/rooms" replace /> : null;
	return <Conversation state={state} created={created} />;
}

function Conversation({ state, created }: { state: RoomState; created: boolean }) {
	const { room, messages, unread } = state;
	const { online } = useRooms();
	const [openedAt] = useState(() => Date.now());
	const [atNewest, setAtNewest] = useState(true);
	const [renaming, setRenaming] = useState(false);
	const [dialog, setDialog] = useState<"invite" | "remove">();
	const log = useRef<HTMLDivElement>(null);
	const visible = usePageVisible();
	const calm = useMedia("(prefers-reduced-motion: reduce)");
	// Until then the messages may still be on their way.
	const settled = useAfter(created ? 0 : 1000);
	const closeDialog = () => setDialog(undefined);

	useEffect(() => saveLastRoom(room.id), [room.id]);
	useEffect(() => {
		if (visible && atNewest && state.unread > 0) markRead(state.room.id);
		// Not just the number: it stays the same when one message is read while the next one arrives.
	}, [visible, atNewest, state]);

	return (
		<>
			<header className="flex shrink-0 flex-wrap items-center gap-1.5 bg-frame py-1.5 pr-2 pl-1 text-on-plum on-plum max-md:min-h-14 md:min-h-16 md:bg-canvas md:py-2 md:pr-4 md:pl-6 md:text-ink md:[--focus:var(--color-link)] [@media(height<27rem)]:min-h-12">
				<BackToRooms />
				<h1 tabIndex={-1} className="min-w-0 flex-[1_1_5rem] truncate room-title text-[1.3125rem] md:text-2xl">
					<bdi>{formatRoomName(room.name)}</bdi>
				</h1>
				<div className="ml-auto flex items-center gap-1">
					<Popup
						label="Room options"
						button={<Icon name="more" size={24} />}
						buttonClassName="btn-icon"
						panelClassName="bg-panel p-1.5 text-ink ring-1 ring-line [--focus:var(--color-link)]"
						width={17}
						align="end"
					>
						{close => (
							<>
								<MenuItem
									icon={<Icon name="edit" />}
									onClick={() => {
										close();
										setRenaming(true);
									}}
								>
									Change your name
								</MenuItem>
								<MenuItem
									danger
									icon={<Icon name="trash" />}
									onClick={() => {
										close();
										setDialog("remove");
									}}
								>
									Remove from this browser
								</MenuItem>
							</>
						)}
					</Popup>
					<button
						type="button"
						className="btn bg-lilac pl-3.5 text-plum hover:bg-[#ecdffb] md:bg-action md:text-on-action md:hover:bg-action-hover"
						onClick={() => setDialog("invite")}
					>
						<Icon name="key" />
						Invite
					</button>
				</div>
			</header>

			{/* Reversed, so that the browser keeps the newest message in view. */}
			<div
				ref={log}
				role="region"
				aria-label="Conversation"
				tabIndex={0}
				className="flex h-0 flex-[1_0_5rem] [scrollbar-width:thin] flex-col-reverse overflow-y-auto overscroll-contain px-3 focus-visible:-outline-offset-3 md:px-6"
				onScroll={event => setAtNewest(event.currentTarget.scrollTop > -80)}
			>
				{messages.length > 0 ? (
					<MessageList state={state} openedAt={openedAt} />
				) : (
					settled && (
						<section className="mx-auto mt-auto w-full max-w-188 pt-5 pb-7">
							<h2 className="display text-[clamp(min(2.25rem,11vw),4vw,3.25rem)]">
								The room is open. Now send the link.
							</h2>
							<ShareRoom
								room={room}
								note="The yellow part is the key. Browsers never send it to a server."
							/>
						</section>
					)
				)}
			</div>
			<Announcements state={state} since={openedAt} />

			<footer className="relative shrink-0 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-6 md:pb-5 [@media(height<27rem)]:pb-2">
				<div className="mx-auto max-w-188">
					{!atNewest && (
						<button
							type="button"
							className="absolute bottom-[calc(100%+0.75rem)] left-1/2 btn-primary max-w-[calc(100%-1.5rem)] -translate-x-1/2 pl-3.5 shadow-float"
							onClick={() => {
								log.current?.scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" });
								// This button is about to disappear, and the focus with it.
								log.current?.focus({ preventScroll: true });
							}}
						>
							<Icon name="down" />
							{unread === 0 ? "Latest message" : `${unread} new ${unread === 1 ? "message" : "messages"}`}
						</button>
					)}
					<div role="status">{!online && <ConnectionNote />}</div>
					<Dock
						roomId={room.id}
						renaming={renaming}
						onRenamed={() => setRenaming(false)}
						empty={messages.length === 0}
						onSent={() => log.current?.scrollTo({ top: 0 })}
					/>
				</div>
			</footer>

			{dialog === "invite" && <InviteDialog room={room} onClose={closeDialog} />}
			{dialog === "remove" && <RemoveDialog room={room} onClose={closeDialog} />}
		</>
	);
}

function MessageList({ state: { messages, senderId }, openedAt }: { state: RoomState; openedAt: number }) {
	const isWaiting = useIsWaiting();
	const now = Math.max(useNow(60_000), messages.at(-1)!.sentAt);
	const namesake = findNamesakes(messages, senderId);
	const colors = assignColors(messages);

	return (
		<ol className="mx-auto mt-auto flex w-full max-w-188 flex-col gap-4.5 pt-6 pb-5 [@media(height<27rem)]:py-2">
			{groupMessages(messages).flatMap(({ newDay, ...group }) => {
				const [first] = group.messages;
				return [
					newDay && (
						<li key={`day before ${first!.id}`} className="self-center text-sm text-soft">
							{formatDay(first!.sentAt, now)}
						</li>
					),
					<MessageGroup
						key={first!.id}
						group={group}
						own={group.sender === senderId}
						color={colors.get(group.sender)}
						namesake={namesake(group)}
						isWaiting={isWaiting}
						newSince={openedAt}
					/>
				];
			})}
		</ol>
	);
}

/** Speaks new messages. A live region around the list would read out the whole history when a room opens. */
function Announcements({ state: { messages, senderId }, since }: { state: RoomState; since: number }) {
	const arrived = messages.filter(({ sender, sentAt }) => sender !== senderId && sentAt >= since);
	const namesake = findNamesakes(messages, senderId);
	return (
		<div aria-live="polite" className="sr-only">
			{arrived.slice(-3).map(message => {
				const match = namesake(message);
				return (
					<p key={message.id}>
						{message.author}
						{match && ` (Code ${match.code})`}, {formatTime(message.sentAt)}: {message.text}
					</p>
				);
			})}
		</div>
	);
}

function ConnectionNote() {
	const network = useNetwork();
	// A short gap is normal, for example while the page loads.
	const lasting = useAfter(2000);
	if (network && !lasting) return null;
	return (
		<Note>
			<Icon name="offline" />
			{network
				? "Connecting… Messages wait here until there is a connection."
				: "You’re offline. Messages wait here and go out when you’re back."}
		</Note>
	);
}

const Note = ({ children }: { children: ReactNode }) => (
	<p className="flex items-center gap-2 pb-2.5 text-[0.9375rem] text-soft">{children}</p>
);

type DockProps = {
	roomId: string;
	renaming: boolean;
	onRenamed: () => void;
	empty: boolean;
	onSent: () => void;
};

/** Where people write, or first say who they are. */
function Dock({ roomId, renaming, onRenamed, empty, onSent }: DockProps) {
	const name = useOwnName();
	const [named, setNamed] = useState(false);

	if (renaming || !name) {
		return (
			<NameForm
				name={name}
				onDone={() => {
					setNamed(true);
					onRenamed();
				}}
			/>
		);
	}
	return <Composer roomId={roomId} name={name} empty={empty} focused={named} onSent={onSent} />;
}

function NameForm({ name, onDone }: { name: string; onDone: () => void }) {
	const [missing, setMissing] = useState(false);

	function save(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const input = event.currentTarget.elements.namedItem("name") as HTMLInputElement;
		const cleaned = cleanAuthorName(input.value);
		if (!cleaned) {
			setMissing(true);
			return input.focus();
		}
		saveName(cleaned);
		onDone();
	}

	return (
		<form
			className="flex flex-wrap items-end gap-2.5 pt-4 [@media(height<27rem)]:pt-1"
			noValidate
			onSubmit={save}
			onKeyDown={event => event.key === "Escape" && name && onDone()}
		>
			<div className={`min-w-0 ${name ? "flex-[1_1_100%] md:flex-[1_1_14rem]" : "flex-[1_1_14rem]"}`}>
				<label htmlFor="name" className="mb-1.5 block font-semibold">
					{name ? "Your name from now on" : "Pick a name to write here"}
				</label>
				<input
					id="name"
					name="name"
					className="field"
					defaultValue={name}
					placeholder="Ada"
					maxLength={MAX_NAME_LENGTH}
					{...NO_AUTOFILL}
					aria-invalid={missing}
					aria-describedby="name-hint"
					autoFocus={name !== ""}
					onFocus={event => event.target.select()}
				/>
			</div>
			<button className="btn-primary min-h-12 max-md:flex-auto">Save name</button>
			{name && (
				<button type="button" className="btn-quiet min-h-12 max-md:flex-auto" onClick={onDone}>
					Cancel
				</button>
			)}
			<p
				id="name-hint"
				className={`flex-[1_0_100%] text-[0.9375rem] text-soft ${missing ? "" : "[@media(height<27rem)]:hidden"}`}
			>
				{missing
					? "Enter at least one character."
					: name
						? "Messages you already sent keep the old name."
						: "Everyone in the room sees it. You can read along without one."}
			</p>
		</form>
	);
}

type ComposerProps = { roomId: string; name: string; empty: boolean; focused: boolean; onSent: () => void };

function Composer({ roomId, name, empty, focused, onSent }: ComposerProps) {
	const [text, setText] = useState(() => getDraft(roomId));
	const [failed, setFailed] = useState(false);
	const onScreenKeyboard = useMedia("(hover: none) and (pointer: coarse)");
	const message = text.trim();
	const excess = message.length - MAX_TEXT_LENGTH;
	const canSend = message !== "" && excess <= 0;

	function change(newText: string) {
		setDraft(roomId, newText);
		setText(newText);
	}

	async function send() {
		if (!canSend) return;
		change("");
		setFailed(false);
		try {
			await sendMessage(roomId, name, message);
			onSent();
		} catch {
			change([message, getDraft(roomId)].filter(Boolean).join("\n"));
			setFailed(true);
		}
	}

	return (
		<form
			onSubmit={event => {
				event.preventDefault();
				void send();
			}}
		>
			<div role="status">
				{failed && <Note>This message could not be saved. The storage of this browser may be full.</Note>}
				{excess > 0 && <Note>This message is {excess.toLocaleString("en")} characters too long.</Note>}
			</div>
			<div className="flex items-end gap-2.5">
				<textarea
					{...NO_AUTOFILL}
					aria-label="Message"
					placeholder={empty ? "Write the first message" : "Write a message"}
					className="field-sizing-content max-h-[min(10rem,25dvh)] field resize-none leading-normal"
					dir="auto"
					rows={1}
					value={text}
					onChange={event => change(event.target.value)}
					onKeyDown={event => {
						// Enter also confirms suggestions of an input method. On phones it is the only way to a new line.
						if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
						if (onScreenKeyboard && !event.ctrlKey && !event.metaKey) return;
						event.preventDefault();
						void send();
					}}
					autoFocus={focused}
				/>
				<button
					className="btn-primary size-12 shrink-0 p-0 aria-disabled:cursor-default aria-disabled:bg-sunken aria-disabled:text-soft"
					aria-label="Send"
					aria-disabled={!canSend}
					// Keeps the focus in the text field, and with it the keyboard of a phone open.
					onMouseDown={event => event.preventDefault()}
				>
					<Icon name="send" />
				</button>
			</div>
		</form>
	);
}
