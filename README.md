<div align="center">

<img src="docs/icon.png" width="112" alt="">

# DChat

**Private group chat that opens with a link.**

[![Encryption: AES-256-GCM](docs/badges/encryption.svg)](SECURITY.md)
[![Post-quantum signatures: ML-DSA-65](docs/badges/post-quantum.svg)](SECURITY.md#quantum-computers)
[![TanStack Start with React 19](docs/badges/tanstack-start.svg)](https://tanstack.com/start)
[![Node.js 26 or newer](docs/badges/node.svg)](https://nodejs.org)
[![License: MIT](docs/badges/license.svg)](LICENSE)

<p><picture>
	<source media="(prefers-color-scheme: dark)" srcset="docs/rooms-dark.webp">
	<img src="docs/rooms-light.webp" width="920" alt="The same room on a laptop and on a phone: Mina, Jonas and Ada plan a surprise dinner. The laptop also lists two other rooms, one with a new message.">
</picture></p>

</div>

Name a room, send the link, and everyone is in. There is no account and nothing to install. The key is part of the
link, so the server in between only ever holds encrypted messages.

- **Nobody has to sign up.** No email address, no phone number, no app. Pick a name and write.
- **The server can't read along.** Messages and names are encrypted in the browser, before anything is sent.
- **Ready for quantum computers.** There is no key exchange to break, and every message is signed twice, with Ed25519
  and ML-DSA-65.
- **Keeps working without a signal.** Every browser has its own encrypted copy. Write in the tunnel, and it goes out
  when you're back.
- **A passphrase, if you want one.** Then a leaked link alone opens nothing.

## The link is the key

<p><img src="docs/link.webp" width="840" alt="A room link in two parts. Your browser asks the server for chat.example.com/r/Friday-dinner. The part from the # on is the key and stays in the browser."></p>

Browsers never send the part after `#` to a server. Your browser makes a new key for every room, and whoever gets the
link can read and write. So send it in a way you trust.

## What the server sees

<p><picture>
	<source media="(prefers-color-scheme: dark)" srcset="docs/relay-dark.webp">
	<img src="docs/relay-light.webp" width="840" alt="One conversation, seen twice. On the left the messages as people in the room read them, on the right the unreadable characters the server stores.">
</picture></p>

A small relay passes messages on and stores them. It can add to a room, but it has no command to change or delete
anything.

| The relay sees                               | It never sees                      |
| -------------------------------------------- | ---------------------------------- |
| IP addresses                                 | What people write                  |
| When something is sent, and roughly how much | Who wrote it, and under which name |
| A room ID that is derived from the link      | The room name, key or passphrase   |

```mermaid
flowchart LR
  ada["Ada's browser<br>signs and encrypts"] -- "encrypted" --> relay["relay<br>stores, can't read"] -- "encrypted" --> mina["Mina's browser<br>decrypts and checks"]
  ada -. "link with the key, sent another way" .-> mina
```

## Know the limits

- **A link can't be taken back.** Whoever has it can read older messages too. If it leaks, open a new room.
- **The room name is part of the address.** The relay doesn't get it, but the web server that delivers the page does.
- **You trust the server that delivers the page,** as with every web app. Host DChat yourself if that matters to you.
- **Nobody outside the project has reviewed the protocol yet.**
- **It's for text.** There are no files, calls or notifications.

[SECURITY.md](SECURITY.md) describes the whole protocol, all of its limits, and how to report a problem.

## Try it

Needs [Node.js](https://nodejs.org) 26 or newer.

```sh
git clone https://github.com/askrella/askrella-dchat.git
cd askrella-dchat
npm install
npm run dev
```

Open http://localhost:3000. The relay starts along with the app.

## Host it yourself

Run the relay somewhere public, then build the app with its address:

```sh
RELAY_HOST=0.0.0.0 RELAY_ORIGIN=https://chat.example.com npm run relay
VITE_RELAY=wss://relay.example.com npm run build
npm start
```

Both need HTTPS (`wss://` for the relay), because browsers only allow encryption on secure pages. Put a reverse proxy
such as Caddy or Traefik in front.

| Variable                       | Default        | What it does                                                          |
| ------------------------------ | -------------- | --------------------------------------------------------------------- |
| `VITE_RELAY`                   | none           | Address of the relay, needed when building                            |
| `PORT`                         | `3000`         | Port of the app                                                       |
| `RELAY_HOST`                   | `localhost`    | Address the relay listens on                                          |
| `RELAY_PORT`                   | `8765`         | Port the relay listens on                                             |
| `RELAY_FILE`                   | `relay.sqlite` | Database with the encrypted messages                                  |
| `RELAY_MAX_MB`                 | `1024`         | The relay stops accepting messages at this size                       |
| `RELAY_ORIGIN`                 | any            | The only website whose visitors may connect                           |
| `RELAY_MAX_CONNECTIONS`        | `1000`         | Maximum concurrent WebSocket connections                              |
| `RELAY_MAX_CONNECTIONS_PER_IP` | `0` (off)      | Per-IP connection cap when exposing the relay without a reverse proxy |

If the database gets lost, the browsers bring the history back.

## Hack on it

| Command            | What it does                                     |
| ------------------ | ------------------------------------------------ |
| `npm run dev`      | App and relay for development                    |
| `npm test`         | Tests for encryption, relay and text handling    |
| `npm run build`    | Production build in `.output`, plus a type check |
| `npm start`        | Runs the production build                        |
| `npm run relay`    | Runs only the relay                              |
| `npm run prettier` | Formats the code                                 |

| Where                | What it does                                            |
| -------------------- | ------------------------------------------------------- |
| `relay.ts`           | The whole server side of the chat: WebSocket and SQLite |
| `src/lib/crypto.ts`  | Keys, encryption and signatures                         |
| `src/lib/relay.ts`   | The browser's connection to the relay                   |
| `src/lib/history.ts` | The encrypted copy in the browser                       |
| `src/lib/rooms.ts`   | Opens rooms and puts the three above together           |
| `src/start.ts`       | Security headers                                        |
| `src/routes/`        | Pages                                                   |
| `src/components/`    | What the pages are made of                              |

Built with [TanStack Start](https://tanstack.com/start), React, Tailwind CSS and
[noble](https://paulmillr.com/noble/) cryptography. Made by [Askrella](https://github.com/askrella).

## License

[MIT](LICENSE)
