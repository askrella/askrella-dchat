import { createRouter, lazyRouteComponent } from "@tanstack/react-router";
import { createIsomorphicFn, getGlobalStartContext } from "@tanstack/react-start";
import { ErrorPage } from "./components/ErrorPage";
import { routeTree } from "./routeTree.gen";

const getNonce = createIsomorphicFn()
	.server(() => getGlobalStartContext()?.nonce)
	.client(() => document.querySelector<HTMLMetaElement>("meta[property=csp-nonce]")?.content);

function focusHeading() {
	// The rooms list has a heading of its own, which only phones show.
	const heading = [...document.querySelectorAll("h1")].find(element => element.offsetParent);
	heading?.focus({ preventScroll: true });
	return heading !== undefined;
}

export function getRouter() {
	const router = createRouter({
		routeTree,
		scrollRestoration: true,
		// On demand, because it brings the rooms and with them the encryption, which the start page does without.
		defaultNotFoundComponent: lazyRouteComponent(() => import("./components/NotFound"), "NotFound"),
		defaultErrorComponent: ErrorPage,
		ssr: { nonce: getNonce() }
	});

	// A new page replaces what had the focus. Screen readers and the Tab key continue at its heading.
	router.subscribe("onRendered", ({ fromLocation, toLocation, pathChanged, hrefChanged }) => {
		const isJumpOnPage = !pathChanged && !toLocation.pathname.startsWith("/r/");
		if (!fromLocation || !hrefChanged || isJumpOnPage) return;
		if (focusHeading()) return;
		// A room that opens for the first time shows up a moment after the navigation. Someone may be typing by then.
		setTimeout(() => document.activeElement === document.body && focusHeading(), 100);
	});
	return router;
}
