import { useEffect, useRef, type ReactNode } from "react";
import type { Room } from "../lib/crypto";
import { forgetRoom } from "../lib/rooms";
import { formatRoomName } from "../lib/text";
import { Icon } from "./Icon";
import { ShareRoom } from "./ShareRoom";

type DialogProps = {
	title: ReactNode;
	className?: string;
	closeButton?: boolean;
	onClose: () => void;
	children: ReactNode;
};

/** Under its button on wide screens, a sheet from the bottom on phones. The element with data-focus gets the focus. */
function Dialog({ title, className = "", closeButton, onClose, children }: DialogProps) {
	const dialog = useRef<HTMLDialogElement>(null);

	useEffect(() => {
		dialog.current?.showModal();
		dialog.current?.querySelector<HTMLElement>("[data-focus]")?.focus();
	}, []);

	return (
		<dialog
			ref={dialog}
			aria-labelledby="dialog-title"
			className={`max-h-[92dvh] w-full max-w-full dialog-in overflow-y-auto rounded-t-stage bg-panel text-ink shadow-float outline-none max-md:mt-auto max-md:mb-0 max-md:[--from:100%] md:w-108 md:rounded-sheet ${className}`}
			onClose={onClose}
			onClick={event => event.target === event.currentTarget && event.currentTarget.close()}
		>
			<div className="px-4.5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:px-5 md:pt-3.5 md:pb-5.5">
				<div className="-mr-2 flex items-center justify-between gap-4">
					<h2 id="dialog-title" className="min-w-0 room-title text-2xl wrap-anywhere">
						{title}
					</h2>
					{closeButton && (
						<button
							type="button"
							className="btn-icon"
							aria-label="Close"
							onClick={() => dialog.current?.close()}
						>
							<Icon name="close" />
						</button>
					)}
				</div>
				{children}
			</div>
		</dialog>
	);
}

export function InviteDialog({ room, onClose }: { room: Room; onClose: () => void }) {
	return (
		<Dialog
			title={
				<>
					Invite to <bdi>{formatRoomName(room.name)}</bdi>
				</>
			}
			className="md:mt-16 md:mr-4 md:mb-auto md:ml-auto"
			closeButton
			onClose={onClose}
		>
			<ShareRoom room={room} note="The yellow part is the key." inDialog />
		</Dialog>
	);
}

export function RemoveDialog({ room, onClose }: { room: Room; onClose: () => void }) {
	return (
		<Dialog
			title={
				<>
					Remove <bdi>{formatRoomName(room.name)}</bdi>?
				</>
			}
			className="md:m-auto"
			onClose={onClose}
		>
			<p className="mt-2 text-pretty text-soft">
				This deletes the key and the messages from this browser. You can only come back with the link
				{room.locked && " and the passphrase"}
				{room.locked ? ". The link" : ", which"} may still be in your browser history. Nothing changes for the
				others.
			</p>
			<form method="dialog" className="mt-4 flex flex-wrap gap-3">
				<button className="btn-quiet flex-1 max-md:min-h-12" data-focus>
					Keep it
				</button>
				<button className="btn-danger flex-1 max-md:min-h-12" onClick={() => void forgetRoom(room.id)}>
					Remove room
				</button>
			</form>
		</Dialog>
	);
}
