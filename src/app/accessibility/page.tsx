import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, Mail } from "@/components/site/legal-page";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = { title: "Accessibility | Digital Crate DJs", description: "Digital Crate DJs' commitment to accessible websites, and how to get help." };

export default function AccessibilityPage() {
  return (
    <LegalPage title="Accessibility" intro={`${LEGAL.business} wants everyone to be able to book with us, plan their event and request songs, including people who use screen readers, keyboards, magnification or other assistive technology.`}>
      <section>
        <h2>Our goal</h2>
        <p>
          We aim for cratesdjs.com and digitalcratedjs.com to meet the Web Content Accessibility Guidelines (WCAG) 2.1 at level AA. We check our pages with automated accessibility tests and by hand, and fix problems as we find them.
        </p>
      </section>

      <section>
        <h2>What we do</h2>
        <ul>
          <li>Forms have labels, clear error messages and can be completed with a keyboard.</li>
          <li>Text and controls are designed to have enough colour contrast, and pages work when zoomed to 200%.</li>
          <li>Images that carry information have text alternatives.</li>
          <li>Moving effects can be paused, and pages respect your device&rsquo;s reduced-motion setting where we can.</li>
        </ul>
      </section>

      <section>
        <h2>Known limits</h2>
        <ul>
          <li>The flyer creator and animator are visual design tools and can&rsquo;t be fully used without sight. Our team can make a flyer for you on request.</li>
          <li>Some documents from other companies, such as venue paperwork, may not be fully accessible. Ask us and we&rsquo;ll provide the information another way.</li>
        </ul>
      </section>

      <section>
        <h2>Need help or found a problem?</h2>
        <p>
          Email <Mail /> and tell us the page and what got in the way. We can take your booking, send documents in another format or walk you through anything by phone or email. We aim to reply within 2 business days.
        </p>
      </section>

      <section>
        <h2>More</h2>
        <p>
          See our <Link href="/privacy">Privacy Policy</Link> and <Link href="/terms">Terms</Link>.
        </p>
      </section>
    </LegalPage>
  );
}
