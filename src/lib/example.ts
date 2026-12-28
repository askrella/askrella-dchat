import type { Message } from "./crypto";

/** The room that runs through the start page. Its key is public, so nothing here is secret. */
export const EXAMPLE = { room: "Friday-dinner", secret: "k9P2mV8xQ4rT7wN1bL6cF3hJ0yD5sA8eZ2uG9vX4mR1" };

/** Written on the start page only. The end of the sender decides color and mark, see markOf(). */
export function sample(author: string, sender: string, time: string, text: string): Message {
	const [hours, minutes] = time.split(":").map(Number);
	return { id: `${author} ${time}`, sender, author, text, sentAt: new Date(2026, 0, 2, hours, minutes).getTime() };
}

export const DINNER = [
	sample("Mina", "0015", "19:02", "Surprise dinner for Lena, Friday 19:30. Who’s in?"),
	sample("Jonas", "010e", "19:04", "Me! What have you told her so far?"),
	sample("You", "", "19:05", "That it’s a tax seminar. She didn’t ask any questions.")
];

/**
 * What the relay gets for these messages: made with crypto.ts, shown until the visitor's browser makes its own.
 * Only the visible beginning of each payload.
 */
export const DINNER_ON_RELAY = {
	roomId: "96b0b83b2404c1f0b48a457d680da2cfc8c050c5c2a689da72c5b3821b191c36",
	length: 8232,
	payloads: [
		"mEAIHWhLvxbq+pu25jb3dn+XhT3KU4+mrRVUr+DiaiCJbIiLKnAAuanbfpybIo4D+XTMGZumN9GMuUkcMrEmju99UvgHuESsZ0IOve9YLYokKb+Tu1dAwU4wKA4ahGo9HhJ5+q0iD4xT2cd4EyQFjpKbllkL9DuMKjwlWerzDYIlgJSxsvZMmhKPlj1Li2WnWTZ8rx1oiSvMj8MRCYKPNSJZDZu45BEr9PzVZ4km5aOa1fNf",
		"k7N4gfIdcJpFydPnl0iL3bYpj8iARYDQx6s/aPLXlFtgfR81dMdNwuo6AlXnx96hC+4ibCwaaPX8oRzG6LV5XUOHVEVqElLR4jnKAyOrBrSXBN3sXGsN6M3w1R0vF1qECrq6rxfFTUyj8E8WoBoq5A4yq7bxPoUIoJJE80DS5zQd/kgWQ/PrzZ9ELZ4U9Ia5pJ5yojgnjLePN4ywgnrwfu4g8YDbHa5KlgKlFlPsA64prakn",
		"11wsEnHSk9lV9NzBVi2e80XOV8IuKz0FOx+M8w+xGrUm2yzCSkemlj5BqJUGz4h5Pay6ABRa/0vXYcsPMiJn7C4ylkpFUAUewOmZKihuYLSPJRnnGepZdht6u/s8ajv6lXAXufutMz11/rpQfCGyaIUINyd4B4jqad9nh4VWPv9qXxKgxjbiielpVbxS7g3HSiT6AJl0s4Y3KdYbb7lLLmHU+QOYok7I5VMUJYNiQ4cXaiLs"
	]
};
