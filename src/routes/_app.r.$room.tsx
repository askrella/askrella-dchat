import { createFileRoute } from "@tanstack/react-router";
import { Chat } from "../components/Chat";
import { DeadEnd } from "../components/Frame";
import { JoinRoom, Unlock } from "../components/Unlock";
import { isSecret, isValidRoomName, parseHash, SECRET_LENGTH } from "../lib/link";
import { formatRoomName } from "../lib/text";

declare module "@tanstack/react-router" {
	interface HistoryState {
		/** Set by the form that made the room. */
		created?: boolean;
	}
}

export const Route = createFileRoute("/_app/r/$room")({
	// The key is in the URL hash, which the server never sees.
	ssr: false,
	// Without this, a link to the same room name with another key keeps the old room open.
	shouldReload: true,
	loader: async ({ params, location }) => {
		// Browsers only offer Web Crypto on HTTPS and localhost. The layout says so.
		if (!isSecureContext) return;
		if (!isValidRoomName(params.room)) return { invalidName: true as const };
		const { secret, check } = parseHash(location.hash);
		if (!isSecret(secret)) return { incompleteHash: location.hash };
		// Loaded here so that the start page does not carry the crypto code.
		const { enterRoom } = await import("../lib/rooms");
		const roomId = await enterRoom(params.room, location.hash);
		if (roomId === undefined) {
			return check === undefined ? { joinHash: location.hash } : { lockedHash: location.hash };
		}
		return { roomId, created: location.state.created ?? false };
	},
	head: ({ params, loaderData }) => ({
		meta: [
			{
				title: `${
					loaderData?.invalidName || loaderData?.incompleteHash !== undefined
						? "Incomplete link"
						: formatRoomName(params.room)
				} | DChat`
			}
		]
	}),
	component: RoomPage
});

function RoomPage() {
	const data = Route.useLoaderData();
	const { room } = Route.useParams();
	if (!data) return null;
	if ("roomId" in data && data.roomId !== undefined) {
		return <Chat key={data.roomId} roomId={data.roomId} created={data.created} />;
	}
	if ("lockedHash" in data && data.lockedHash !== undefined) {
		return <Unlock key={`${room}#${data.lockedHash}`} room={room} hash={data.lockedHash} />;
	}
	if ("joinHash" in data && data.joinHash !== undefined) {
		return <JoinRoom key={`${room}#${data.joinHash}`} room={room} hash={data.joinHash} />;
	}
	if ("invalidName" in data && data.invalidName) {
		return (
			<DeadEnd title="This link is damaged.">
				The room name in this address is not valid. Ask the person who sent the link to copy it again.
			</DeadEnd>
		);
	}

	const { mark, secret } = parseHash(data.incompleteHash);
	if (!secret) {
		return (
			<DeadEnd
				title="This link is missing its key."
				link={{ room, secret, note: "After the room name there should be a # and 43 characters." }}
			>
				Without the key nobody can open the room, and we don’t have it either. Ask the person who sent the link
				to copy it again, all the way to the end.
			</DeadEnd>
		);
	}
	const isShort = secret.length < SECRET_LENGTH;
	return (
		<DeadEnd
			title={isShort ? "This link was cut off." : "This link is damaged."}
			link={{
				room,
				secret: mark + secret.slice(0, SECRET_LENGTH),
				note: `The key ${isShort ? "has" : "should have 43 characters and has"} ${secret.length}${isShort ? " of 43 characters" : ""}.`
			}}
		>
			Some apps break long links when they are copied. Ask for the whole link, or go back to the message and copy
			it to the end.
		</DeadEnd>
	);
}
