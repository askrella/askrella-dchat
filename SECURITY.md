# How DChat protects messages

This describes protocol version 2. The encryption is in [src/lib/crypto.ts](src/lib/crypto.ts), the relay in [relay.ts](relay.ts). Nobody outside the project has reviewed the protocol or the code yet.

## What protects what

| Goal                                   | How                                                                                                              |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Only people with the link can read     | AES-256-GCM with a key derived from 32 random bytes in the link                                                  |
| A leaked link alone opens nothing      | Optional passphrase, stretched with scrypt and added to the key from the link                                    |
| The relay does not learn the room name | It only sees a room ID derived from link and name with HKDF-SHA-512                                              |
| Nobody can write as someone else       | Every message is signed with Ed25519 **and** ML-DSA-65 (FIPS 204). Both must be valid                            |
| Messages cannot move between rooms     | Signature and encryption both include the room ID                                                                |
| Little can be read from message size   | Everything is padded to a multiple of 1024 bytes before encryption                                               |
| Strangers cannot reach a room          | The relay serves a room only to clients that know its ID, and never passes IDs on                                |
| Nobody can overwrite the history       | The relay only appends. It has no command to change or delete a message, and every browser keeps its own copy    |
| No foreign script can take the keys    | Strict Content Security Policy with nonces and Trusted Types, no third-party scripts, no requests to other hosts |

Signing keys are created per browser and room and never leave the browser. The signature is inside the encrypted part, so the relay cannot see who wrote something.

## Passphrase

A room can get a passphrase when it is created. It is stretched with scrypt (N = 2^17, r = 8, p = 1, which takes 128 MB of memory per attempt), salted with room name and link key. The result is appended to the link key before HKDF derives the message key and room ID. So the room is never weaker than one without a passphrase, and link and passphrase are both needed even to find it on the relay.

- The link contains `p`, two check characters and a dot before the key. The two characters (12 bits, from HKDF) reveal a typo without asking the relay. One in 4096 wrong passphrases passes the check and opens an empty room. The check also lets people with the link sort out most wrong guesses, but each guess still costs them one scrypt run.
- **A weak passphrase can be guessed** by someone who has the link. The app only asks for 12 characters. Four or more random words are a good choice.
- The browser stores the stretched result, not the passphrase. It cannot be shown again, changed or recovered.

## Quantum computers

Quantum computers break public-key methods such as RSA and elliptic curves. DChat does not use any for encryption: the key travels in the link. What remains is AES-256 and SHA-2, where the best known quantum attack still leaves about 128 bits of security. That is why there is no ML-KEM (Kyber) here. It replaces key exchange, and there is no key exchange to replace.

Signatures are different, because Ed25519 can be forged with a large quantum computer. That is what ML-DSA-65 is for. Ed25519 stays next to it in case ML-DSA or its young implementation turns out to have a flaw.

## Limits

- **The link is the key.** Unless the room has a passphrase, whoever gets it can read everything, including older messages, and can write under a new identity. There is no forward secrecy and a link cannot be revoked. Send it through a channel you trust.
- **Names are not checked.** Two people can both call themselves Ada. The app tells them apart by their signing keys.
- **People in the room can flood it.** They cannot change what others wrote, but they can write as much as they like.
- **The relay sees** IP addresses, when something is sent and how much, and which room IDs the same browser uses. Whoever runs it can hold back or delete messages on the relay, but not read, change or invent them.
- **The web server sees the room name** when someone opens a link, because it is part of the address. It never gets the key.
- **Anyone can store data on a public relay**, because it cannot know which rooms are real. `RELAY_MAX_MB` limits the total, `RELAY_ORIGIN` keeps other websites out.
- **Times come from the sender.** They can be too early. Times in the future are cut to the moment of arrival.
- **You trust the server that delivers the app**, as with every web app. Changed code could read everything. Host it yourself if that matters.
- **Keys are stored unencrypted in the browser.** Whoever can use your browser profile can open your rooms.
- **ML-DSA runs in JavaScript** ([noble-post-quantum](https://github.com/paulmillr/noble-post-quantum)). The library has no independent audit yet and cannot promise constant running time.

## Reporting a problem

Please do not open a public issue. Write to kontakt@askrella.de.
