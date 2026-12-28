import { useSyncExternalStore } from "react";

const NAME_KEY = "dchat:name";
const listeners = new Set<() => void>();

/** Empty when the browser blocks storage: the start page must still open then. */
export function loadName() {
	try {
		return localStorage.getItem(NAME_KEY) ?? "";
	} catch {
		return "";
	}
}

export function saveName(name: string) {
	localStorage.setItem(NAME_KEY, name);
	listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	window.addEventListener("storage", listener);
	return () => {
		listeners.delete(listener);
		window.removeEventListener("storage", listener);
	};
}

/** The name this browser writes under. Empty on the server and until one is chosen. */
export const useOwnName = () => useSyncExternalStore(subscribe, loadName, () => "");
