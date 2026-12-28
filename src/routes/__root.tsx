import { createRootRoute, HeadContent, Scripts } from "@tanstack/react-router";
import atkinson from "@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2?url";
import monaSans from "@fontsource-variable/mona-sans/files/mona-sans-latin-standard-normal.woff2?url";
import type { ReactNode } from "react";
import styles from "../styles.css?url";

export const Route = createRootRoute({
	head: () => ({
		meta: [
			{ charSet: "utf-8" },
			{
				name: "viewport",
				content: "width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content"
			},
			{ title: "DChat" }
		],
		links: [
			...[monaSans, atkinson].map(href => ({
				rel: "preload",
				as: "font",
				type: "font/woff2",
				href,
				crossOrigin: "anonymous" as const
			})),
			{ rel: "stylesheet", href: styles },
			{ rel: "icon", href: "/favicon.ico", sizes: "32x32" },
			{ rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
			{ rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
			{ rel: "manifest", href: "/manifest.webmanifest" }
		]
	}),
	shellComponent: RootDocument
});

function RootDocument({ children }: { children: ReactNode }) {
	return (
		<html lang="en">
			<head>
				<HeadContent />
			</head>
			<body>
				{children}
				<Scripts />
			</body>
		</html>
	);
}
