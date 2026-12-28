import { Site } from "./Site";

/** Shown when something fails that a page cannot handle. Must not need storage itself. */
export function ErrorPage({ error }: { error: unknown }) {
	const name = error instanceof Error || error instanceof DOMException ? error.name : "";
	const blocked = ["SecurityError", "InvalidStateError", "UnknownError"].includes(name);

	return (
		<Site>
			<div className="start-width flex flex-col items-start py-[clamp(3rem,9vh,7rem)]">
				<h1 tabIndex={-1} className="max-w-[14em] display text-[clamp(min(2.375rem,12vw),4.2vw,3.5rem)]">
					{blocked ? "This browser doesn’t let DChat store anything." : "Something went wrong."}
				</h1>
				<p className="mt-3.5 max-w-152 text-lg text-pretty text-soft">
					{blocked
						? "Your rooms and their keys are kept in this browser, and DChat can’t work without that. Allow cookies and site data for this page, or leave the private window, and load it again."
						: "Your rooms and messages are still in this browser. Loading the page again usually helps."}
				</p>
				{!blocked && error instanceof Error && error.message && (
					<p className="mt-3 max-w-152 text-[0.9375rem] wrap-anywhere text-soft">Details: {error.message}</p>
				)}
				<button type="button" className="mt-6 btn-primary" onClick={() => location.reload()}>
					Load again
				</button>
			</div>
		</Site>
	);
}
