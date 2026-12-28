import type { Message } from "../lib/crypto";
import { markOf, type Group, type Namesake } from "../lib/people";
import { formatTime, splitLinks } from "../lib/text";
import { Icon } from "./Icon";
import { Popup } from "./Popup";

const COLORS = ["text-person-0", "text-person-1", "text-person-2", "text-person-3", "text-person-4", "text-person-5"];
export const personColor = (sender: string, color = markOf(sender).color) => COLORS[color];

/** Tells people apart even without color or when they use the same name. */
export function Mark({ sender, color, className }: { sender: string; color?: number; className: string }) {
	return (
		<svg
			viewBox="0 0 3 3"
			className={`shrink-0 fill-current ${personColor(sender, color)} ${className}`}
			aria-hidden
		>
			<path
				d={markOf(sender)
					.cells.map(([x, y]) => `M${x} ${y}h1v1h-1z`)
					.join("")}
			/>
		</svg>
	);
}

function NamesakeCode({ name, code, people }: Namesake & { name: string }) {
	return (
		<Popup
			button={
				<>
					<span className="sr-only">Code </span>
					{code}
				</>
			}
			buttonClassName="relative shrink-0 px-0.5 font-mono text-sm font-medium underline decoration-dotted decoration-[1.5px] underline-offset-[0.22em] after:absolute after:-inset-x-2 after:-inset-y-3 hover:decoration-solid"
			panelClassName="bg-plate p-4 text-[0.9375rem] leading-normal text-on-plum dark:bg-plate-raised"
			width={19}
			focusPanel
		>
			{() => (
				<p>
					{people === 2 ? "Two" : people} people here are called <bdi>{name}</bdi>. The code tells them apart.
					It belongs to the browser the messages were written in and stays the same in this room.
				</p>
			)}
		</Popup>
	);
}

type MessageGroupProps = {
	group: Omit<Group, "newDay">;
	own?: boolean;
	color?: number;
	namesake?: Namesake;
	isWaiting?: (message: Message) => boolean;
	/** Messages from this moment on slide in. */
	newSince?: number;
};

export function MessageGroup({ group, own, color, namesake, isWaiting, newSince = Infinity }: MessageGroupProps) {
	const { sender, messages } = group;
	const name = own ? "You" : group.author;
	const waiting = messages.filter(message => isWaiting?.(message));

	return (
		<li
			className={
				own ? "flex flex-col items-end pl-9.5" : "grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-2 md:gap-x-2.5"
			}
		>
			{!own && <Mark sender={sender} color={color} className="mt-0.5 size-6" />}
			<div
				className={`flex min-h-7 max-w-full min-w-0 items-center gap-2 text-[0.9375rem] leading-tight ${own ? "" : personColor(sender, color)}`}
			>
				<bdi className="truncate font-[650]">{name}</bdi>
				{namesake && <NamesakeCode name={name} {...namesake} />}
				<time className="shrink-0 clock text-[0.8125rem] text-soft">{formatTime(messages[0]!.sentAt)}</time>
			</div>
			<div className={`col-start-2 flex max-w-full flex-col gap-0.75 ${own ? "items-end" : "items-start"}`}>
				{messages.map((message, index) => (
					<div
						key={message.id}
						className={`max-w-[min(100%,34rem)] rounded-md px-3.5 py-2.25 last-of-type:rounded-b-[1.125rem] ${
							own ? "rounded-l-[1.125rem]" : "rounded-r-[1.125rem]"
						} ${waiting.includes(message) ? "inset-ring-[1.5px] inset-ring-control" : own ? "bg-own" : "bg-sunken"} ${
							message.sentAt >= newSince ? "message-in" : ""
						}`}
					>
						{index > 0 && (
							<span className="sr-only">
								<bdi>{name}</bdi>
								{namesake && ` (Code ${namesake.code})`}, {formatTime(message.sentAt)}:
							</span>
						)}
						<p dir="auto" className="wrap-anywhere whitespace-pre-wrap">
							<MessageText text={message.text} />
						</p>
					</div>
				))}
			</div>
			{waiting.length > 0 && (
				<p className="mt-1 flex items-center gap-1.5 text-sm text-wait">
					<Icon name="clock" size={16} />
					Waiting to send
				</p>
			)}
		</li>
	);
}

const MessageText = ({ text }: { text: string }) =>
	splitLinks(text).map((part, index) =>
		part.href ? (
			<a
				key={index}
				href={part.href}
				target="_blank"
				rel="noreferrer noopener"
				dir="ltr"
				className="underline underline-offset-[0.2em] hover:decoration-2"
			>
				{part.text}
			</a>
		) : (
			part.text
		)
	);
