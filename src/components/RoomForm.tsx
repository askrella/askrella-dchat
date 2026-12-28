import { Link, useHydrated, useNavigate } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { NO_AUTOFILL, useHost } from "../lib/browser";
import { saveName, useOwnName } from "../lib/identity";
import { MAX_NAME_LENGTH, MAX_PASSPHRASE_LENGTH, MIN_PASSPHRASE_LENGTH } from "../lib/limits";
import { cleanAuthorName, createSecret, tidyPassphrase, toRoomName } from "../lib/link";
import { KeyStrip, RoomLink } from "./Key";

const MAX_ROOM_NAME_LENGTH = 60;

const PROBLEMS = {
	room: "Give the room a name with at least one letter or number.",
	name: "Enter your name. Everyone in the room sees it.",
	passphrase: `The passphrase needs at least ${MIN_PASSPHRASE_LENGTH} characters. Four random words are a good one.`,
	saving: "The room could not be created. The memory or storage of this browser may be full."
};

/** What both forms below have in common: a new key, the fields and the way into the new room. */
function useRoomForm(onRoomChange?: (room: string) => void) {
	const navigate = useNavigate();
	const id = useId();
	const [secret] = useState(createSecret);
	const [room, setRoom] = useState("");
	const [problem, setProblem] = useState<keyof typeof PROBLEMS>();
	const [creating, setCreating] = useState(false);
	const [locked, setLocked] = useState(false);
	const roomInput = useRef<HTMLInputElement>(null);
	const nameInput = useRef<HTMLInputElement>(null);
	const passphraseInput = useRef<HTMLInputElement>(null);

	function changeRoom(value: string) {
		setRoom(value);
		setProblem(undefined);
		onRoomChange?.(value);
	}

	// Once: text typed before the page was ready, or kept by the browser on the way back.
	useEffect(() => {
		if (roomInput.current?.value) changeRoom(roomInput.current.value);
		if (passphraseInput.current?.value) setLocked(true);
	}, []);

	async function submit(event: FormEvent) {
		event.preventDefault();
		if (creating) return;
		const slug = toRoomName(room);
		const name = cleanAuthorName(nameInput.current!.value);
		const passphrase = tidyPassphrase(passphraseInput.current?.value ?? "");
		if (!slug) {
			setProblem("room");
			return roomInput.current!.focus();
		}
		if (!name) {
			setProblem("name");
			return nameInput.current!.focus();
		}
		if (passphrase && passphrase.length < MIN_PASSPHRASE_LENGTH) {
			setProblem("passphrase");
			return passphraseInput.current!.focus();
		}
		let hash = secret;
		setCreating(true);
		try {
			// Loaded here so that the start page does not carry the crypto code.
			const { createLockedRoom, createRoom } = await import("../lib/rooms");
			if (passphrase) hash = await createLockedRoom(slug, secret, passphrase);
			else createRoom(slug, secret);
		} catch {
			setCreating(false);
			return setProblem("saving");
		}
		try {
			saveName(name);
		} catch {
			// Storage is blocked. The room page says so.
		}
		void navigate({
			to: "/r/$room",
			params: { room: slug },
			hash,
			state: { created: true }
		});
	}

	return {
		secret,
		slug: toRoomName(room),
		submit: (event: FormEvent) => void submit(event),
		creating,
		locked,
		// Without this, Enter would send the names to the server while the page is still loading.
		ready: useHydrated(),
		roomField: {
			id: `${id}-room`,
			ref: roomInput,
			placeholder: "Friday dinner",
			maxLength: MAX_ROOM_NAME_LENGTH,
			...NO_AUTOFILL,
			"aria-invalid": problem === "room",
			"aria-describedby": `${id}-note`,
			onChange: (event: { target: HTMLInputElement }) => changeRoom(event.target.value)
		},
		nameField: {
			id: `${id}-name`,
			ref: nameInput,
			defaultValue: useOwnName(),
			placeholder: "Ada",
			maxLength: MAX_NAME_LENGTH,
			...NO_AUTOFILL,
			"aria-invalid": problem === "name",
			"aria-describedby": `${id}-note`,
			onChange: () => setProblem(undefined)
		},
		passphraseField: {
			...NO_AUTOFILL,
			id: `${id}-passphrase`,
			ref: passphraseInput,
			maxLength: MAX_PASSPHRASE_LENGTH,
			autoCapitalize: "none",
			autoCorrect: "off",
			spellCheck: false,
			"aria-invalid": problem === "passphrase",
			"aria-describedby": `${id}-passphrase-note ${id}-note`,
			onChange: (event: { target: HTMLInputElement }) => {
				setLocked(event.target.value.trim() !== "");
				setProblem(undefined);
			}
		},
		note: (text: ReactNode, className: string, errorClassName: string) => (
			<p id={`${id}-note`} role={problem && "alert"} className={problem ? errorClassName : className}>
				{problem ? PROBLEMS[problem] : text}
			</p>
		)
	};
}

/** For the start page: the address bar of the room that is about to open is the form. */
export function AddressBarForm({ onRoomChange }: { onRoomChange?: (room: string) => void }) {
	const { secret, submit, ready, roomField, nameField, note } = useRoomForm(onRoomChange);
	const host = useHost();
	const field =
		"field min-h-12.5 border-transparent bg-white text-[1.1875rem] font-semibold text-[#1d1226] placeholder:text-[#6b5d75]";

	return (
		<form
			className="grid grid-cols-[minmax(0,1fr)] items-end gap-3.5 px-4 pt-4.5 pb-5 text-on-plum on-plum lg:grid-cols-[18rem_auto_minmax(0,1fr)] lg:gap-4 lg:px-6 lg:pt-5 lg:pb-6"
			noValidate
			onSubmit={submit}
		>
			<div className="lg:col-span-full">
				<label htmlFor={roomField.id} className="mb-1.5 block font-semibold">
					Room name
				</label>
				<div className="lg:flex lg:h-16 lg:items-center lg:rounded-xl lg:bg-[light-dark(#42205f,#321549)] lg:px-2 min-[72.5rem]:pl-4.5!">
					<span
						className="hidden min-w-[20ch] truncate text-right font-mono text-[1.1875rem] font-medium text-on-plum-soft min-[72.5rem]:block"
						aria-hidden
					>
						{host}/r/
					</span>
					<input
						{...roomField}
						className={`${field} lg:mx-2 lg:min-h-11.5 lg:w-53 lg:shrink-0 lg:rounded-lg`}
					/>
					<span
						className="mt-1.5 block leading-[2.1] break-all lg:mt-0 lg:-translate-y-[0.12em] lg:leading-none lg:whitespace-nowrap"
						aria-hidden
					>
						<KeyStrip
							secret={ready ? secret : undefined}
							cutting
							className="text-[1.0625rem] lg:text-lg min-[72.5rem]:text-[1.3125rem]"
						/>
					</span>
				</div>
			</div>
			<div>
				<label htmlFor={nameField.id} className="mb-1.5 block font-semibold">
					Your name
				</label>
				<input {...nameField} className={`${field} lg:min-h-15`} />
			</div>
			<button className="btn-lilac min-h-13 text-lg lg:min-h-15 lg:px-6" disabled={!ready}>
				Create room
			</button>
			{note(
				<>
					The yellow part is the key. Your browser made it just now, and browsers never send it to a server.
					Should the link alone not be enough?{" "}
					<Link to="/new" className="underline underline-offset-[0.2em] hover:decoration-2">
						Add a passphrase
					</Link>
				</>,
				"max-w-104 text-sm leading-snug text-on-plum-soft lg:pl-4 lg:text-[0.9375rem]",
				"max-w-104 text-sm leading-snug font-semibold text-[#ffbd7a] lg:pl-4 lg:text-[0.9375rem]"
			)}
		</form>
	);
}

/** For people who already have rooms. */
export function NewRoomForm() {
	const { secret, slug, submit, creating, locked, ready, roomField, nameField, passphraseField, note } =
		useRoomForm();

	return (
		<form className="mt-8 flex flex-1 flex-col gap-5" noValidate onSubmit={submit}>
			<div>
				<label htmlFor={roomField.id} className="mb-1.5 block font-semibold">
					Room name
				</label>
				<input {...roomField} className="field" />
			</div>
			<div>
				<label htmlFor={nameField.id} className="mb-1.5 block font-semibold">
					Your name
				</label>
				<input {...nameField} className="field" />
			</div>
			<div>
				<label htmlFor={passphraseField.id} className="mb-1.5 block font-semibold">
					Passphrase <span className="font-normal text-soft">(optional)</span>
				</label>
				<input {...passphraseField} className="field" />
				<p id={`${passphraseField.id}-note`} className="mt-1.5 text-[0.9375rem] text-pretty text-soft">
					With one, the link alone doesn’t open the room. Keep it somewhere safe: nobody can recover or change
					it.
				</p>
			</div>
			<div className="min-h-38 rounded-plate bg-plate px-4.5 pt-3 pb-4 text-[0.9375rem] text-on-plum-soft on-plum md:min-h-33 [&_strong]:text-on-plum">
				{ready && <RoomLink room={slug || "…"} secret={secret} />}
				<p className="mt-1.5 leading-snug">
					This will be the link to your room. The yellow part is the key, made just now in this browser.
					{locked && " The passphrase adds four characters in front of it."}
				</p>
			</div>
			{note(null, "hidden", "font-semibold text-danger")}
			<button
				className="btn-primary min-w-[min(12rem,100%)] max-md:mt-auto max-md:min-h-13 max-md:text-lg md:self-start"
				disabled={!ready}
				aria-disabled={creating}
			>
				{creating ? "Creating…" : "Create room"}
			</button>
		</form>
	);
}
