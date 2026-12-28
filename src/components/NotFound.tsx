import { EXAMPLE } from "../lib/example";
import { DeadEnd, Frame } from "./Frame";

export const NotFound = () => (
	<Frame title="Page not found | DChat">
		<DeadEnd title="There’s no page here." link={{ room: "room-name", secret: EXAMPLE.secret }}>
			The address may have a typo. Links to rooms look like the one above.
		</DeadEnd>
	</Frame>
);
