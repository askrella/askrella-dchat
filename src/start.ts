import { createMiddleware, createStart } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { createSecret } from "./lib/link";

/** Room keys are in the URL and in localStorage, so no foreign script may run and nothing may be sent elsewhere. */
const securityHeaders = createMiddleware().server(({ next }) => {
	// Vite's dev client needs inline scripts and eval.
	if (import.meta.env.DEV) return next();

	const nonce = createSecret();
	const relay = new URL(import.meta.env.VITE_RELAY).origin;
	const headers = {
		"Content-Security-Policy": [
			"default-src 'none'",
			`script-src 'self' 'nonce-${nonce}'`,
			`style-src 'self' 'nonce-${nonce}'`,
			"img-src 'self' data:",
			"font-src 'self'",
			"manifest-src 'self'",
			`connect-src 'self' ${relay}`,
			"base-uri 'none'",
			"form-action 'self'",
			"frame-ancestors 'none'",
			"require-trusted-types-for 'script'",
			"trusted-types 'none'"
		].join("; "),
		"Cross-Origin-Opener-Policy": "same-origin",
		"Permissions-Policy": "camera=(), geolocation=(), microphone=()",
		"Referrer-Policy": "no-referrer",
		"Strict-Transport-Security": "max-age=31536000",
		"X-Content-Type-Options": "nosniff"
	};
	for (const [name, value] of Object.entries(headers)) setResponseHeader(name, value);
	return next({ context: { nonce } });
});

export const startInstance = createStart(() => ({ requestMiddleware: [securityHeaders] }));
