import { useHydrated } from "@tanstack/react-router";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

/**
 * For every text field: none holds a login or an address, and password managers cover the text with their buttons.
 * Bitwarden ignores its attribute by default. It stays away from fields without a personal autocomplete value and
 * without "password" in their label.
 */
export const NO_AUTOFILL = {
	autoComplete: "off",
	"data-1p-ignore": true,
	"data-bwignore": true,
	"data-form-type": "other",
	"data-lpignore": true
};

/** Returns whether there is one. */
export function focusHeading() {
	// The rooms list has a heading of its own, which only phones show.
	const heading = [...document.querySelectorAll("h1")].find(element => element.offsetParent);
	heading?.focus({ preventScroll: true });
	return heading !== undefined;
}

/** The server cannot know for sure under which address people see it. */
export const useHost = () => (useHydrated() ? location.host : "…");

export function useMedia(query: string) {
	const subscribe = useCallback(
		(listener: () => void) => {
			const list = matchMedia(query);
			list.addEventListener("change", listener);
			return () => list.removeEventListener("change", listener);
		},
		[query]
	);
	return useSyncExternalStore(
		subscribe,
		() => matchMedia(query).matches,
		() => false
	);
}

export const useWideScreen = () => useMedia("(width >= 48rem)");

function onVisibility(listener: () => void) {
	document.addEventListener("visibilitychange", listener);
	return () => document.removeEventListener("visibilitychange", listener);
}

export const usePageVisible = () =>
	useSyncExternalStore(
		onVisibility,
		() => document.visibilityState === "visible",
		() => false
	);

function onNetwork(listener: () => void) {
	window.addEventListener("online", listener);
	window.addEventListener("offline", listener);
	return () => {
		window.removeEventListener("online", listener);
		window.removeEventListener("offline", listener);
	};
}

/** False means certainly offline. True says nothing about the relay. */
export const useNetwork = () =>
	useSyncExternalStore(
		onNetwork,
		() => navigator.onLine,
		() => true
	);

/** The current time, updated at this interval. */
export function useNow(interval: number) {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), interval);
		return () => clearInterval(timer);
	}, [interval]);
	return now;
}

/** True once the component has been there for this long. */
export function useAfter(milliseconds: number) {
	const [over, setOver] = useState(false);
	useEffect(() => {
		const timer = setTimeout(setOver, milliseconds, true);
		return () => clearTimeout(timer);
	}, [milliseconds]);
	return over;
}
