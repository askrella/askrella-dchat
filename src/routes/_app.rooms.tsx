import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useWideScreen } from "../lib/browser";
import { loadLastRoom } from "../lib/lastRoom";
import { useRooms } from "../lib/rooms";

export const Route = createFileRoute("/_app/rooms")({
	head: () => ({ meta: [{ title: "Your rooms | DChat" }] }),
	component: RoomsPage
});

/** The list itself is part of the frame. Next to it there is room for a conversation on wide screens. */
function RoomsPage() {
	const { ready, rooms } = useRooms();
	const wide = useWideScreen();
	if (!ready || !wide) return null;

	const last = loadLastRoom();
	const { room } = rooms.find(({ room }) => room.id === last) ?? rooms[0] ?? {};
	return room ? (
		<Navigate to="/r/$room" params={{ room: room.name }} hash={room.secret} replace />
	) : (
		<Navigate to="/new" replace />
	);
}
