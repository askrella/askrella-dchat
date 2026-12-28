import { fork } from "node:child_process";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig, loadEnv, type Plugin } from "vite";

const devRelay: Plugin = {
	name: "dchat-dev-relay",
	apply: "serve",
	configureServer() {
		// Once per process: Vite calls this again whenever the config reloads.
		process.env.DCHAT_RELAY_PID ??= String(fork("relay.ts").pid);
	}
};

export default defineConfig(({ command, mode }) => {
	if (command === "build" && !loadEnv(mode, process.cwd()).VITE_RELAY) {
		throw new Error("Set VITE_RELAY to your relay, e.g. wss://relay.example.com");
	}

	return {
		define: {
			// Based on command rather than NODE_ENV so every build keeps its security headers.
			__DCHAT_SERVE__: JSON.stringify(command === "serve")
		},
		server: { port: 3000 },
		plugins: [devRelay, tailwindcss(), tanstackStart(), nitro(), viteReact()]
	};
});
