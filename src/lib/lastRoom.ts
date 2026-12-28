const LAST_ROOM_KEY = "dchat:last-room";

/** The room that was open last. The newest message would say it too, but only after all of them are decrypted. */
export const loadLastRoom = () => localStorage.getItem(LAST_ROOM_KEY);
export const saveLastRoom = (id: string) => localStorage.setItem(LAST_ROOM_KEY, id);
export function clearLastRoom(id?: string) {
	if (id === undefined || loadLastRoom() === id) localStorage.removeItem(LAST_ROOM_KEY);
}
