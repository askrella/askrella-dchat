// Checked in the forms, again when a message arrives, and by the relay.
export const MAX_NAME_LENGTH = 40;
export const MAX_TEXT_LENGTH = 8000;
/** Short ones could be guessed by whoever has the link. */
export const MIN_PASSPHRASE_LENGTH = 12;
export const MAX_PASSPHRASE_LENGTH = 200;
/** Fits the longest text in any script, with signatures and padding, as base64. */
export const MAX_PAYLOAD_LENGTH = 80_000;
