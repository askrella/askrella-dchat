import { createFileRoute } from "@tanstack/react-router";
import { Page } from "../components/Frame";
import { NewRoomForm } from "../components/RoomForm";

export const Route = createFileRoute("/_app/new")({
	head: () => ({ meta: [{ title: "New room | DChat" }] }),
	component: () => (
		<Page title="New room">
			<NewRoomForm />
		</Page>
	)
});
