import { createFileRoute } from "@tanstack/react-router";
import { Site } from "../components/Site";

export const Route = createFileRoute("/imprint")({
	head: () => ({ meta: [{ title: "Imprint and privacy | DChat" }] }),
	component: ImprintPage
});

function ImprintPage() {
	return (
		<Site>
			<article className="start-width max-w-176 py-[clamp(2.5rem,7vw,5rem)] text-[1.0625rem] leading-relaxed text-pretty wrap-anywhere">
				<h1 tabIndex={-1} className="display text-[clamp(min(2.375rem,12.5vw),4.8vw,4.25rem)]">
					Imprint
				</h1>
				<h2 className="mt-10 mb-2 room-title text-2xl">Responsible for content according to § 5 TMG:</h2>
				<p>Askrella Software Agency UG (haftungsbeschränkt)</p>
				<p>Senefelderstr. 3</p>
				<p>71638 Ludwigsburg</p>
				<p>Germany</p>

				<h2 className="mt-10 mb-2 room-title text-2xl">Contact:</h2>
				<p>Phone: +49 177 2686292</p>
				<p>E-Mail: kontakt@askrella.de</p>

				<h2 className="mt-10 mb-2 room-title text-2xl">VAT ID:</h2>
				<p>VAT Identification Number: DE349197234</p>

				<h2 className="mt-10 mb-2 room-title text-2xl">
					Responsible for content according to § 55 Abs. 2 RStV:
				</h2>
				<p>Stanislav Hetzel, Senefelderstr. 3, 71638 Ludwigsburg</p>

				<h2 className="mt-10 mb-2 room-title text-2xl">Data Privacy:</h2>
				<p>
					We take data privacy seriously and are committed to protecting your personal information. This data
					privacy disclaimer explains how we handle personal information when you use our decentralized e2e
					encrypted chat platform in accordance with German data protection laws.
				</p>
				<h3 className="mt-6 mb-1 text-[1.1875rem] font-bold">Decentralized and Independent</h3>
				<p>
					Our platform is completely decentralized and independent, which means that we do not use any
					third-party services. Your messages and data are securely encrypted and distributed across a network
					of peers, ensuring that your privacy is protected at all times.
				</p>
				<h3 className="mt-6 mb-1 text-[1.1875rem] font-bold">
					No Collection or Storage of Personal Information
				</h3>
				<p>
					As our platform is decentralized and independent, we do not collect, store or process any personal
					information. Your privacy is completely protected as we do not have access to any of your personal
					information. However, please note that as the data is decentralized and distributed across the
					network, it cannot be deleted.
				</p>
				<h3 className="mt-6 mb-1 text-[1.1875rem] font-bold">Changes to this Data Privacy Disclaimer</h3>
				<p>
					We may update this data privacy disclaimer from time to time to reflect changes in our practices or
					legal requirements. We encourage you to review this data privacy disclaimer periodically to stay
					informed about how we handle personal information on our decentralized e2e encrypted chat platform.
				</p>
			</article>
		</Site>
	);
}
