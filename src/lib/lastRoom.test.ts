import assert from "node:assert/strict";
import { test } from "node:test";
import { clearLastRoom, loadLastRoom, saveLastRoom } from "./lastRoom.ts";

test("clearLastRoom removes the stored relay room id only when matching", () => {
	const store = new Map<string, string>();
	Object.defineProperty(globalThis, "localStorage", {
		configurable: true,
		value: {
			getItem: (key: string) => store.get(key) ?? null,
			setItem: (key: string, value: string) => store.set(key, value),
			removeItem: (key: string) => store.delete(key)
		}
	});

	saveLastRoom("room-a");
	assert.equal(loadLastRoom(), "room-a");
	clearLastRoom("room-b");
	assert.equal(loadLastRoom(), "room-a");
	clearLastRoom("room-a");
	assert.equal(loadLastRoom(), null);
});
