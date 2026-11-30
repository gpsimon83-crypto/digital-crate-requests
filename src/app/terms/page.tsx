import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, Mail } from "@/components/site/legal-page";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = { title: "Terms | Digital Crate DJs", description: "The terms for booking Digital Crate DJs and using cratesdjs.com and digitalcratedjs.com." };

export default function TermsPage() {
  return (
    <LegalPage title="Terms" intro={`These terms apply when you use cratesdjs.com or digitalcratedjs.com: sending a booking request, using the client portal, requesting songs at an event or using our DJ tools. By using the sites you agree to them. Your event itself is governed by the contract you sign with ${LEGAL.business}; if the contract and these terms disagree, the contract wins.`}>
      <section>
        <h2>Booking</h2>
        <ul>
          <li>A booking request is not a booking. Your date is reserved only once you&rsquo;ve signed our contract and paid any deposit it asks for.</li>
          <li>Quotes and package prices can change until your booking is confirmed.</li>
          <li>Deposits, payment dates, cancellations, refunds, rescheduling, overtime and what happens if an event can&rsquo;t go ahead are set out in your contract.</li>
          <li>You must be 18 or older to request a booking or sign a contract.</li>
        </ul>
      </section>

      <section>
        <h2>Electronic signatures and records</h2>
        <p>
          You agree to receive contracts, invoices and notices electronically and that signing electronically on our sites is as binding as signing on paper. We record the name you type, the time, your IP address and your device to verify a signature. You can ask for a paper
          copy at any time by emailing <Mail />.
        </p>
      </section>

      <section>
        <h2>Payments</h2>
        <p>Card payments, deposits and tips are processed by Stripe under its own terms. We don&rsquo;t see or store your full card number. Tips are voluntary and go to the DJ performing.</p>
      </section>

      <section>
        <h2>Accounts</h2>
        <ul>
          <li>Give accurate information and keep your password to yourself. You&rsquo;re responsible for what happens in your account.</li>
          <li>Tell us straight away at <Mail /> if you think someone else has used it.</li>
          <li>Guest profiles for song requests are for people 13 or older.</li>
          <li>DJ and staff accounts are for people working with {LEGAL.business} and end when that work ends.</li>
        </ul>
      </section>

      <section>
        <h2>Song requests</h2>
        <p>Requests are suggestions. The DJ decides what to play and may skip any request, for example for the venue&rsquo;s rules, explicit lyrics, the mood of the room or timing.</p>
      </section>

      <section>
        <h2>Text messages</h2>
        <p>
          We text you only if you agree to it, for example by ticking the texting box on a booking form. Message frequency depends on your request. Message and data rates may apply. Reply STOP to stop or HELP for help. Agreeing to texts is not a condition of booking. See
          our <Link href="/privacy">Privacy Policy</Link> and{" "}
          <a href="https://digitalcratedjs.com/sms-terms/" target="_blank" rel="noreferrer">
            SMS Terms
          </a>
          .
        </p>
      </section>

      <section>
        <h2>What you upload</h2>
        <p>
          You keep ownership of photos, files, song lists and messages you give us. You allow us to use them to plan and perform your event and run our services. Only upload things you have the right to share. We use event photos or videos of you in our marketing only with
          your permission, as set out in your contract.
        </p>
      </section>

      <section>
        <h2>Our content and DJ tools</h2>
        <p>
          The sites, our logos, the sample images and the flyer templates belong to {LEGAL.business} or our licensors. DJs and staff may use the flyer creator, its templates and sample assets to promote {LEGAL.business} events, not for other businesses.
        </p>
      </section>

      <section>
        <h2>Please don&rsquo;t</h2>
        <ul>
          <li>Use the sites for anything unlawful, harassing or misleading, or send spam.</li>
          <li>Try to get into accounts or areas that aren&rsquo;t yours, test or break our security, or overload the sites.</li>
          <li>Copy the sites&rsquo; data with automated tools, or upload viruses or harmful code.</li>
        </ul>
        <p className="mt-3">We may suspend or close accounts that break these terms.</p>
      </section>

      <section>
        <h2>Availability and liability</h2>
        <p>
          We work to keep the sites running and accurate, but they&rsquo;re provided as they are and may sometimes be unavailable. To the extent the law allows, {LEGAL.business} isn&rsquo;t liable for indirect or consequential losses from using the sites, and our total
          liability for any claim about the sites is limited to the amount you paid us for the service the claim relates to. Liability for your event is set out in your contract. Nothing here limits rights you have under the law that can&rsquo;t be limited.
        </p>
      </section>

      <section>
        <h2>Law and disputes</h2>
        <p>
          These terms are governed by the laws of {LEGAL.state}. If there&rsquo;s a problem, please contact us first at <Mail /> and we&rsquo;ll try to sort it out. Any dispute that can&rsquo;t be settled that way will be handled by the state or federal courts located in{" "}
          {LEGAL.state}.
        </p>
      </section>

      <section>
        <h2>Changes</h2>
        <p>We may update these terms and will post the new version here with a new date. Changes don&rsquo;t affect contracts you&rsquo;ve already signed.</p>
      </section>

      <section>
        <h2>Contact</h2>
        <p>
          {LEGAL.business}, {LEGAL.state}. Email <Mail />. See also our <Link href="/privacy">Privacy Policy</Link> and <Link href="/accessibility">Accessibility statement</Link>.
        </p>
      </section>
    </LegalPage>
  );
}
