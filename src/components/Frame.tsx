import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { NO_AUTOFILL, useNow } from "../lib/browser";
import type { Message, Room } from "../lib/crypto";
import { saveName, useOwnName } from "../lib/identity";
import { MAX_NAME_LENGTH } from "../lib/limits";
import { cleanAuthorName } from "../lib/link";
import { findNamesakes } from "../lib/people";
import { useRooms, type RoomState } from "../lib/rooms";
import { formatRoomName, formatWhen } from "../lib/text";
import { RemoveDialog } from "./Dialog";
import { Icon } from "./Icon";
import { RoomLink, Wordmark } from "./Key";
import { MenuItem, Popup } from "./Popup";

/** The rooms list with a sheet next to it. On phones only one of them fits. */
export function Frame({ list, title, children }: { list?: boolean; title?: string; children: ReactNode }) {
	useUnreadInTitle(title);
	return (
		<div className="grid h-dvh grid-cols-[minmax(0,1fr)] bg-frame md:grid-cols-[19rem_minmax(0,1fr)]">
			<meta name="theme-color" content="#2b0f45" media="(prefers-color-scheme: light)" />
			<meta name="theme-color" content="#1c0a2e" media="(prefers-color-scheme: dark)" />
			<RoomsList className={list ? "" : "max-md:hidden"} />
			<main
				className={`relative flex min-h-0 min-w-0 flex-col overflow-x-clip overflow-y-auto bg-canvas md:rounded-tl-sheet ${list ? "max-md:hidden" : ""}`}
			>
				{children}
			</main>
		</div>
	);
}

/** The title of the route, unless the page is none. */
function useUnreadInTitle(ownTitle?: string) {
	const unread = useRooms().rooms.reduce((sum, room) => sum + room.unread, 0);
	// The router writes the title whenever this changes, without the number.
	const routeTitle = useRouterState({
		select: state => state.matches.flatMap(match => match.meta ?? []).findLast(meta => meta?.title)?.title
	});
	const title = ownTitle ?? routeTitle;
	useEffect(() => {
		if (title) document.title = unread > 0 ? `(${unread}) ${title}` : title;
	}, [title, unread]);
}

/** Online, the relay confirms within milliseconds, and a note for that long would only flicker. */
export function useIsWaiting() {
	const { waiting, online } = useRooms();
	const now = useNow(online && waiting.size > 0 ? 500 : 60_000);
	return (message: Message) => waiting.has(message.id) && (!online || now - message.sentAt > 1000);
}

function RoomsList({ className }: { className: string }) {
	const { rooms, ready } = useRooms();
	const isWaiting = useIsWaiting();
	const [removing, setRemoving] = useState<Room>();

	return (
		<aside aria-label="Your rooms" className={`flex min-h-0 min-w-0 flex-col text-on-plum on-plum ${className}`}>
			<header className="flex items-center justify-between gap-3 py-3 pr-3 pl-4.5 md:py-2.5 md:pl-5">
				<Link to="/" className="rounded-md no-underline">
					<Wordmark />
				</Link>
				<h1 tabIndex={-1} className="sr-only md:hidden">
					Your rooms
				</h1>
				<NewRoomLink className="btn-plum pr-4 pl-3 max-md:hidden" />
			</header>

			<nav aria-label="Rooms" className="flex-1 [scrollbar-width:thin] overflow-y-auto p-2.5 md:pr-0 md:pl-3">
				{ready && rooms.length === 0 && (
					<p className="px-2 text-pretty text-on-plum-soft md:pr-5">
						Rooms you open show up here. They stay in this browser until you remove them.
					</p>
				)}
				<ul>
					{rooms.map(state => (
						<RoomRow
							key={state.room.id}
							state={state}
							waiting={state.messages.some(isWaiting)}
							onRemove={() => setRemoving(state.room)}
						/>
					))}
				</ul>
			</nav>

			<footer className="flex flex-col gap-1 px-4.5 pt-2 pb-[max(0.875rem,env(safe-area-inset-bottom))] md:pr-3 md:pl-5">
				<OwnName />
				<NewRoomLink className="mt-1.5 btn-lilac min-h-13 text-lg md:hidden" />
				<Link
					to="/imprint"
					className="self-center px-2.5 py-3 text-sm text-on-plum-soft underline underline-offset-[0.2em] hover:decoration-2 md:self-start md:px-0 md:py-1.5"
				>
					Imprint and privacy
				</Link>
			</footer>
			{removing && <RemoveDialog room={removing} onClose={() => setRemoving(undefined)} />}
		</aside>
	);
}

export const NewRoomLink = ({ className }: { className: string }) => (
	<Link to="/new" className={className}>
		<Icon name="plus" />
		New room
	</Link>
);

type RoomRowProps = { state: RoomState; waiting: boolean; onRemove: () => void };

function RoomRow({ state, waiting, onRemove }: RoomRowProps) {
	const { room, senderId, messages, unread, activeAt } = state;
	const now = useNow(60_000);
	const last = messages.at(-1);
	const lastNamesake = last ? findNamesakes(messages, senderId)(last) : undefined;
	const name = formatRoomName(room.name);

	return (
		<li className="group/row relative">
			<Link
				to="/r/$room"
				params={{ room: room.name }}
				hash={room.hash}
				activeOptions={{ includeHash: true }}
				className="group/link block rounded-xl px-3 py-3.25 no-underline hover:bg-frame-raised focus-visible:-outline-offset-3 md:rounded-r-none md:px-3.5 md:py-2.75 aria-[current=page]:md:bg-canvas aria-[current=page]:md:text-ink"
			>
				<span className="flex items-center justify-between gap-3">
					<bdi className="truncate text-lg font-[650] md:text-base">{name}</bdi>
					<time className="shrink-0 clock text-sm text-on-plum-soft group-aria-[current=page]/link:md:text-soft">
						{formatWhen(activeAt, Math.max(now, activeAt))}
					</time>
				</span>
				<span
					className={`flex items-center justify-between gap-3 text-[0.9375rem] group-aria-[current=page]/link:md:text-soft ${unread > 0 ? "" : "text-on-plum-soft"}`}
				>
					{waiting ? (
						<span className="text-[#ffbd7a] group-aria-[current=page]/link:md:text-wait">
							Waiting to send
						</span>
					) : last ? (
						<span className="truncate">
							<bdi>{last.sender === senderId ? "You" : last.author}</bdi>
							{lastNamesake && (
								<>
									{" "}
									<span className="font-mono text-xs">
										<span className="sr-only">Code </span>
										{lastNamesake.code}
									</span>
								</>
							)}
							: <bdi>{last.text.slice(0, 200)}</bdi>
						</span>
					) : (
						<span>No messages yet</span>
					)}
					{unread > 0 && (
						<b className="min-w-6 shrink-0 rounded-md bg-lilac px-1.75 py-0.75 text-center clock text-sm leading-none font-bold text-plum group-aria-[current=page]/link:md:hidden">
							{unread}
							<span className="sr-only"> unread</span>
						</b>
					)}
				</span>
			</Link>
			<Popup
				label={`Options for ${name}`}
				button={<Icon name="more" />}
				buttonClassName="absolute right-1 bottom-0.5 inline-grid size-9 place-items-center rounded-control bg-frame-raised text-on-plum opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 max-md:hidden"
				panelClassName="bg-panel p-1.5 text-ink ring-1 ring-line"
				width={17}
			>
				{close => (
					<MenuItem
						danger
						icon={<Icon name="trash" />}
						onClick={() => {
							close();
							onRemove();
						}}
					>
						Remove from this browser
					</MenuItem>
				)}
			</Popup>
		</li>
	);
}

function OwnName() {
	const name = useOwnName();
	const [editing, setEditing] = useState(false);
	const editButton = useRef<HTMLButtonElement>(null);
	const wasEditing = useRef(false);

	useEffect(() => {
		if (wasEditing.current && !editing) editButton.current?.focus();
		wasEditing.current = editing;
	}, [editing]);

	if (editing) {
		return (
			<form
				className="flex flex-wrap items-center gap-2"
				onSubmit={event => {
					event.preventDefault();
					const newName = cleanAuthorName(String(new FormData(event.currentTarget).get("name")));
					if (newName) saveName(newName);
					setEditing(false);
				}}
				onKeyDown={event => event.key === "Escape" && setEditing(false)}
			>
				<input
					name="name"
					aria-label="Your name"
					className="field min-h-11 w-auto min-w-24 flex-1 border-transparent bg-white text-[#1d1226]"
					defaultValue={name}
					maxLength={MAX_NAME_LENGTH}
					{...NO_AUTOFILL}
					autoFocus
					onFocus={event => event.target.select()}
				/>
				<button className="btn-plum">Save</button>
			</form>
		);
	}
	return (
		<div className="flex min-h-11 items-center gap-3">
			<p className="flex-1 truncate text-on-plum-soft">
				{name ? (
					<>
						You write as <bdi className="font-[650] text-on-plum">{name}</bdi>
					</>
				) : (
					"You have no name yet"
				)}
			</p>
			<button
				ref={editButton}
				type="button"
				className="btn-icon"
				aria-label="Change your name"
				onClick={() => setEditing(true)}
			>
				<Icon name="edit" />
			</button>
		</div>
	);
}

/** The way from a room or a page back to the list, on phones. */
export const BackToRooms = () => (
	<Link to="/rooms" aria-label="Your rooms" className="btn-icon md:hidden">
		<Icon name="back" size={24} />
	</Link>
);

/** A sheet that is not a conversation. */
export function Page({ title, children }: { title: string; children: ReactNode }) {
	return (
		<>
			<header className="flex min-h-14 shrink-0 items-center bg-frame px-1 text-on-plum on-plum md:hidden">
				<BackToRooms />
			</header>
			<div className="flex flex-1 flex-col px-5 pt-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:px-[max(1.5rem,calc((100%-47rem)/2))] md:pt-[clamp(1.5rem,9vh,6rem)]">
				<div className="flex max-w-152 flex-1 flex-col">
					<h1 tabIndex={-1} className="display text-[clamp(min(2.375rem,12vw),4.2vw,3.5rem)]">
						{title}
					</h1>
					{children}
				</div>
			</div>
		</>
	);
}

/** A page where a room should have been. */
export function DeadEnd({
	title,
	link,
	children
}: {
	title: string;
	link?: { room: string; secret: string; note?: string };
	children: ReactNode;
}) {
	return (
		<Page title={title}>
			{link && (
				<div className="mt-6 rounded-plate bg-plate px-4.5 pt-3 pb-4 text-[0.9375rem] text-on-plum-soft on-plum [&_strong]:text-on-plum">
					<RoomLink room={link.room} secret={link.secret} />
					{link.note && <p className="mt-1.5 leading-snug">{link.note}</p>}
				</div>
			)}
			<p className="mt-3.5 text-lg text-pretty text-soft">{children}</p>
			<div className="mt-6 flex flex-wrap gap-3">
				<Link to="/rooms" className="btn-primary max-md:min-h-12 max-md:flex-1">
					Your rooms
				</Link>
				<NewRoomLink className="btn-quiet max-md:min-h-12 max-md:flex-1" />
			</div>
		</Page>
	);
}
