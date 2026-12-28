import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Icon } from "./Icon";
import { Wordmark } from "./Key";

const SOURCE_URL = "https://github.com/askrella/askrella-dchat";

/** Header and footer of the pages outside the app frame. */
export function Site({ nav, children }: { nav?: ReactNode; children: ReactNode }) {
	return (
		<>
			<meta name="theme-color" content="#dcc8f7" media="(prefers-color-scheme: light)" />
			<meta name="theme-color" content="#2b0f45" media="(prefers-color-scheme: dark)" />
			<header className="bg-field text-on-field [--focus:currentColor]">
				<div className="start-width flex min-h-16 flex-wrap items-center gap-7 lg:min-h-19">
					<Link to="/" className="rounded-md no-underline">
						<Wordmark />
					</Link>
					<div className="ml-auto flex flex-wrap items-center gap-7">
						{nav}
						<Link
							to="/rooms"
							className="btn pl-3.5 inset-ring-[1.5px] inset-ring-current hover:bg-current/12"
						>
							<Icon name="rooms" />
							<span>Your rooms</span>
						</Link>
					</div>
				</div>
			</header>
			<main>{children}</main>
			<footer className="start-width flex flex-wrap items-center gap-x-7 gap-y-1 pt-7 pb-9 text-soft">
				<span className="mr-auto">DChat is made by Askrella in Ludwigsburg.</span>
				<a href={SOURCE_URL} className="py-3 underline underline-offset-[0.2em] hover:decoration-2">
					Source code
				</a>
				<Link to="/imprint" className="py-3 underline underline-offset-[0.2em] hover:decoration-2">
					Imprint and privacy
				</Link>
			</footer>
		</>
	);
}
