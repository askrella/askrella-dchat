import { useId, useRef, type ReactNode } from "react";

type PopupProps = {
	/** For buttons that only show an icon. */
	label?: string;
	button: ReactNode;
	buttonClassName: string;
	panelClassName: string;
	/** Width in rem, less on narrow screens. */
	width: number;
	align?: "start" | "end";
	/** Moves the focus into the panel, so that screen readers read it. */
	focusPanel?: boolean;
	children: (close: () => void) => ReactNode;
};

const EDGE = 12;

/** A button and what it opens. The browser closes it on Escape and on a click elsewhere. */
export function Popup({
	label,
	button,
	buttonClassName,
	panelClassName,
	width,
	align,
	focusPanel,
	children
}: PopupProps) {
	const id = useId();
	const buttonRef = useRef<HTMLButtonElement>(null);
	const panelRef = useRef<HTMLDivElement>(null);
	const close = () => panelRef.current?.hidePopover();

	function place(panel: HTMLElement) {
		const rect = buttonRef.current!.getBoundingClientRect();
		const { clientWidth, clientHeight } = document.documentElement;
		const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
		const pixels = Math.min(width * rem, clientWidth - 2 * EDGE);
		const left = align === "end" ? rect.right - pixels : rect.left - EDGE;
		const below = rect.bottom < clientHeight * 0.6;
		Object.assign(panel.style, {
			width: `${pixels}px`,
			left: `${Math.max(EDGE, Math.min(left, clientWidth - pixels - EDGE))}px`,
			top: below ? `${rect.bottom + 8}px` : "auto",
			bottom: below ? "auto" : `${clientHeight - rect.top + 8}px`
		});
	}

	return (
		<>
			<button ref={buttonRef} type="button" popoverTarget={id} aria-label={label} className={buttonClassName}>
				{button}
			</button>
			<div
				ref={panelRef}
				id={id}
				popover="auto"
				tabIndex={-1}
				className={`inset-auto m-0 rounded-plate shadow-float outline-none ${panelClassName}`}
				onBeforeToggle={event => event.newState === "open" && place(event.currentTarget)}
				onToggle={event => {
					if (event.newState !== "open") return removeEventListener("scroll", close, true);
					if (focusPanel) event.currentTarget.focus();
					// It would stay behind when the page moves.
					addEventListener("scroll", close, { capture: true, once: true });
				}}
			>
				{children(close)}
			</div>
		</>
	);
}

type MenuItemProps = { icon: ReactNode; danger?: boolean; onClick: () => void; children: ReactNode };

export function MenuItem({ icon, danger, onClick, children }: MenuItemProps) {
	return (
		<button
			type="button"
			className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left font-[550] hover:bg-sunken ${danger ? "text-danger" : ""}`}
			onClick={onClick}
		>
			{icon}
			{children}
		</button>
	);
}
