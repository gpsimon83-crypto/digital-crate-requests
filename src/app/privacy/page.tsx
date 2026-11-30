import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, Mail } from "@/components/site/legal-page";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = { title: "Privacy Policy | Digital Crate DJs", description: "What Digital Crate DJs collects, why, who it's shared with, how long it's kept and your choices." };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" intro={`This policy explains what ${LEGAL.business} ("we", "us") collects when you use cratesdjs.com (our booking portal, client portal, song requests and DJ tools) and digitalcratedjs.com, why we collect it, who we share it with, how long we keep it and the choices you have.`}>
      <section>
        <h2>What we collect</h2>
        <ul>
          <li>
            <strong>Booking requests:</strong>{" "}your name, email, phone number, event date, event type, venue, guest count, budget, the package you&rsquo;re interested in and anything you tell us about your event.
          </li>
          <li>
            <strong>Client portal accounts:</strong>{" "}your name and email. Passwords are handled by our sign-in provider and stored only in scrambled (hashed) form; we never see them.
          </li>
          <li>
            <strong>Event planning:</strong>{" "}questionnaire answers, timelines, song choices and do-not-play lists, contacts for the day of your event, and files or messages you send us.
          </li>
          <li>
            <strong>Contracts and signatures:</strong>{" "}when you sign electronically we record the name you type, the date and time, your IP address and your browser or device, so the signature can be verified later.
          </li>
          <li>
            <strong>Payments:</strong>{" "}card payments are processed by Stripe. We never see or store your full card number; we receive the payment amount, status and a receipt.
          </li>
          <li>
            <strong>Guests at our events:</strong>{" "}if you create a guest profile to request songs or tip, your name and, if you choose to give them, your phone, email, birthday and favourite genres, plus whether you want news about future events. You must be 13 or older to create
            a profile.
          </li>
          <li>
            <strong>DJs and staff:</strong>{" "}profile, availability, assignments and the payout and tax details needed to pay contractors.
          </li>
          <li>
            <strong>Technical and security information:</strong> IP address, browser and device type, and records of sign-ins and form submissions, used to keep accounts secure and stop spam and fraud.
          </li>
        </ul>
      </section>

      <section>
        <h2>How we use it</h2>
        <ul>
          <li>To answer your request, quote, plan and perform your event, and keep you updated about it.</li>
          <li>To prepare, send and store contracts and invoices, and to take payments and refunds.</li>
          <li>To run the client portal, song requests and our DJs&rsquo; tools.</li>
          <li>To keep our sites secure, prevent spam and fraud, and meet legal and tax obligations.</li>
          <li>To send you news about future events and offers only if you ticked the box asking for them. You can stop them at any time.</li>
        </ul>
        <p className="mt-3">
          We don&rsquo;t sell your personal information, we don&rsquo;t share it for targeted advertising, and we don&rsquo;t use facial recognition or other biometric scanning on photos.
        </p>
      </section>

      <section>
        <h2>Who we share it with</h2>
        <p>Only with the people and services needed to run your event and our business:</p>
        <ul>
          <li>The DJs and staff working on your event see the details they need for it.</li>
          <li>
            Service providers that work for us under their own privacy and security terms: Supabase (database, sign-in and file storage), Vercel (website hosting), Stripe (payments), Resend (email delivery), Twilio (text alerts to our own staff), Google (calendar
            scheduling for our staff), SignWell (document signing, when used) and Cloudflare (website security and spam protection).
          </li>
          <li>Authorities or others when the law requires it, or to protect someone&rsquo;s safety or our legal rights.</li>
          <li>A buyer or successor if our business is sold or reorganised; this policy would continue to apply to your information.</li>
        </ul>
      </section>

      <section>
        <h2>Text messages</h2>
        <p>
          We text you only if you agree to it, for example by ticking the texting box on a booking form. Message and data rates may apply. Reply STOP to stop or HELP for help. Mobile numbers and texting consent are never sold or shared with third parties or affiliates
          for marketing. Our staff booking-alert texts are described in our{" "}
          <a href="https://digitalcratedjs.com/sms-terms/" target="_blank" rel="noreferrer">
            SMS Terms
          </a>
          .
        </p>
      </section>

      <section>
        <h2>Cookies and browser storage</h2>
        <p>
          We use only the cookies and browser storage the sites need to work: keeping you signed in, protecting forms from bots and remembering choices such as a selected tab. We don&rsquo;t use advertising or cross-site tracking cookies.
        </p>
      </section>

      <section>
        <h2>How long we keep it</h2>
        <ul>
          <li>Personal details from booking requests that never become bookings are deleted automatically after about {LEGAL.inquiryDays} days.</li>
          <li>Booked events, contracts, invoices and payment records are kept for {LEGAL.recordsYears} years for tax and legal reasons, then deleted.</li>
          <li>Security records are kept for up to one year.</li>
          <li>Portal accounts stay open until you ask us to close them; we then delete what we&rsquo;re not required to keep.</li>
        </ul>
      </section>

      <section>
        <h2>How we protect it</h2>
        <p>
          Everything is sent over encrypted connections. Access is limited to the people who need it, staff sign-ins support two-factor authentication, card details stay with Stripe, and our forms are protected against bots. No system is perfectly secure, so if a breach ever affects
          your personal information we will tell you as the law requires (in {LEGAL.state}, within 45 days).
        </p>
      </section>

      <section>
        <h2>Children</h2>
        <p>
          Our sites are for adults planning events. We don&rsquo;t knowingly collect personal information from children under 13. For school and youth events, booking details come from the adult organiser or a parent or guardian, and guest profiles can&rsquo;t be created by anyone under 13.
          If you believe a child has given us personal information, contact us and we&rsquo;ll delete it.
        </p>
      </section>

      <section>
        <h2>Your choices</h2>
        <ul>
          <li>Ask for a copy of the personal information we hold about you, or ask us to correct or delete it (we may keep what the law requires, such as invoices).</li>
          <li>Stop event news and offers at any time by replying to one or emailing us.</li>
          <li>Close your portal account by contacting us.</li>
        </ul>
        <p className="mt-3">
          Email <Mail /> and we&rsquo;ll reply within 30 days. We may need to confirm it&rsquo;s you first.
        </p>
      </section>

      <section>
        <h2>Changes</h2>
        <p>We&rsquo;ll post any changes here with a new date. If a change is significant, we&rsquo;ll also email clients with an active booking.</p>
      </section>

      <section>
        <h2>Contact</h2>
        <p>
          {LEGAL.business}, {LEGAL.state}. Email <Mail />. See also our <Link href="/terms">Terms</Link> and <Link href="/accessibility">Accessibility statement</Link>.
        </p>
      </section>
    </LegalPage>
  );
}
