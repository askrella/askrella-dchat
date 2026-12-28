import { createFileRoute, Outlet, useHydrated, useLocation } from "@tanstack/react-router";
import { DeadEnd, Frame } from "../components/Frame";

export const Route = createFileRoute("/_app")({ component: AppLayout });

function AppLayout() {
	const hydrated = useHydrated();
	const onList = useLocation({ select: ({ pathname }) => pathname === "/rooms" });
	const insecure = hydrated && !isSecureContext;
	// Throws when the browser blocks storage, and the error page explains that. Nothing works without it.
	if (hydrated) void localStorage.length;

	return (
		<Frame list={onList && !insecure}>
			{insecure ? (
				<DeadEnd title="This page needs a secure connection.">
					Browsers only encrypt on pages that start with https://. Ask whoever runs this page to turn it on.
				</DeadEnd>
			) : (
				<Outlet />
			)}
		</Frame>
	);
}
