# Askrella DChat

Private chat rooms that open with a link. No account, encrypted end to end, built to withstand quantum computers. Made with [TanStack Start](https://tanstack.com/start), React and Tailwind CSS.

## How it works

A room link looks like `/r/<room name>#<key>`. The key is created in the browser, and browsers never send the part after `#` to a server.

- Every message is signed in the sender's browser (Ed25519 and ML-DSA-65) and encrypted with AES-256-GCM.
- A room can have a passphrase. Then the link alone does not open it.
- A small relay stores the encrypted messages and passes them on. It can read neither messages nor names.
- Every browser keeps an encrypted copy. Rooms can be read offline, and messages written offline are sent later. If a relay loses its data, the browsers bring the history back.

[SECURITY.md](SECURITY.md) explains the protocol and, just as important, its limits.

## Development

Needs Node.js 22.18 or newer.

```sh
npm install
npm run dev
```

This starts the app on http://localhost:3000 and a relay on ws://localhost:8765.

| Command            | Description                                      |
| ------------------ | ------------------------------------------------ |
| `npm run dev`      | App and relay for development                    |
| `npm run build`    | Production build in `.output`, plus a type check |
| `npm start`        | Runs the production build (`PORT`, default 3000) |
| `npm run relay`    | Runs only the relay                              |
| `npm test`         | Tests for encryption, relay and text handling    |
| `npm run prettier` | Formats the code                                 |

## Deployment

Run the relay somewhere public, then build the app with its address:

```sh
RELAY_HOST=0.0.0.0 RELAY_ORIGIN=https://chat.example.com npm run relay
VITE_RELAY=wss://relay.example.com npm run build
npm start
```

Both need HTTPS (`wss://` for the relay), because browsers only allow encryption on secure pages. Put a reverse proxy such as Caddy or Traefik in front.

| Variable       | Default        | Description                                     |
| -------------- | -------------- | ----------------------------------------------- |
| `VITE_RELAY`   | none           | Address of the relay, needed when building      |
| `RELAY_HOST`   | `localhost`    | Address the relay listens on                    |
| `RELAY_PORT`   | `8765`         | Port the relay listens on                       |
| `RELAY_FILE`   | `relay.sqlite` | Database with the encrypted messages            |
| `RELAY_MAX_MB` | `1024`         | The relay stops accepting messages at this size |
| `RELAY_ORIGIN` | any            | The only website whose visitors may connect     |
