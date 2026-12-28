import { Link, useRouter } from "@tanstack/react-router";
import { useId, useRef, useState, type FormEvent } from "react";
import { focusHeading, NO_AUTOFILL } from "../lib/browser";
import { MAX_PASSPHRASE_LENGTH } from "../lib/limits";
import { isSecret, parseHash } from "../lib/link";
import { createRoom, unlockRoom } from "../lib/rooms";
import { formatRoomName } from "../lib/text";
import { Page } from "./Frame";

const PROBLEMS = {
	missing: "Enter the passphrase.",
	wrong: "This passphrase doesn’t open the room. Check it with the person who sent you the link.",
	failed: "The room could not be opened. The memory or storage of this browser may be full."
};

/** Asks for the passphrase of a room that this browser has not opened before. */
export function Unlock({ room, hash }: { room: string; hash: string }) {
	const router = useRouter();
	const id = useId();
	const input = useRef<HTMLInputElement>(null);
	const [opening, setOpening] = useState(false);
	const [problem, setProblem] = useState<keyof typeof PROBLEMS>();

	function fail(reason: keyof typeof PROBLEMS) {
		setOpening(false);
		setProblem(reason);
		input.current?.focus();
		input.current?.select();
	}

	async function submit(event: FormEvent) {
		event.preventDefault();
		if (opening) return;
		const passphrase = input.current!.value;
		if (!passphrase.trim()) return fail("missing");
		setProblem(undefined);
		setOpening(true);
		try {
			if (!(await unlockRoom(room, hash, passphrase))) return fail("wrong");
		} catch {
			return fail("failed");
		}
		await router.invalidate();
		// This form is gone, and the focus with it.
		setTimeout(focusHeading, 100);
	}

	return (
		<Page title="This room has a passphrase.">
			<p className="mt-3.5 text-lg text-pretty text-soft">
				The link to{" "}
				<strong className="font-[650] text-ink">
					<bdi>{formatRoomName(room)}</bdi>
				</strong>{" "}
				isn’t enough on its own. Ask the person who sent it for the passphrase. We don’t have it.
			</p>
			<form className="mt-6" noValidate onSubmit={event => void submit(event)}>
				<label htmlFor={id} className="mb-1.5 block font-semibold">
					Passphrase
				</label>
				<div className="flex flex-wrap gap-3">
					<input
						{...NO_AUTOFILL}
						id={id}
						ref={input}
						className="field min-w-0 flex-[1_1_16rem]"
						maxLength={MAX_PASSPHRASE_LENGTH}
						autoCapitalize="none"
						autoCorrect="off"
						spellCheck={false}
						aria-invalid={problem !== undefined}
						aria-describedby={`${id}-note`}
						onChange={() => setProblem(undefined)}
					/>
					<button className="btn-primary min-h-12 min-w-32 max-md:flex-auto" aria-disabled={opening}>
						{opening ? "Opening…" : "Open room"}
					</button>
				</div>
				<p
					id={`${id}-note`}
					role={problem && "alert"}
					className={`mt-2 ${problem ? "font-semibold text-danger" : "text-[0.9375rem] text-soft"}`}
				>
					{problem ? PROBLEMS[problem] : "You only need it once in this browser."}
				</p>
			</form>
		</Page>
	);
}

/** Asks before saving an unlocked room that this browser has not opened yet, so redirects cannot add rooms silently. */
export function JoinRoom({ room, hash }: { room: string; hash: string }) {
	const router = useRouter();
	const [failed, setFailed] = useState(false);

	async function open() {
		const { secret, check } = parseHash(hash);
		if (check !== undefined || !isSecret(secret)) return;
		setFailed(false);
		try {
			createRoom(room, secret);
		} catch {
			return setFailed(true);
		}
		await router.invalidate();
		setTimeout(focusHeading, 100);
	}

	return (
		<Page title="Open this room?">
			<p className="mt-3.5 text-lg text-pretty text-soft">
				This link opens{" "}
				<strong className="font-[650] text-ink">
					<bdi>{formatRoomName(room)}</bdi>
				</strong>{" "}
				and saves its key in this browser so you can come back to it.
			</p>
			{failed && (
				<p role="alert" className="mt-3 font-semibold text-danger">
					{PROBLEMS.failed}
				</p>
			)}
			<div className="mt-6 flex flex-wrap gap-3">
				<button
					type="button"
					className="btn-primary max-md:min-h-12 max-md:flex-1"
					onClick={() => void open()}
					autoFocus
				>
					Open room
				</button>
				<Link to="/rooms" className="btn-quiet max-md:min-h-12 max-md:flex-1">
					Your rooms
				</Link>
			</div>
		</Page>
	);
}
