/**
 * A starting agreement for projects when the office hasn't written its own:
 * every section a DJ booking needs, with the package, price lines, deposit
 * and balance due filled in from the project's invoice. It's saved to the
 * Library the first time it's used, so the office can edit the wording there.
 * It's a starting point, not legal advice: have it reviewed for your state.
 */
export const STANDARD_AGREEMENT_TITLE = "Standard DJ Services Agreement";

export const STANDARD_AGREEMENT_BODY = `DJ SERVICES AGREEMENT
{{event_title}} · Invoice {{invoice_number}}

This agreement is between {{company_name}} ("DJ Company") and {{client_full_name}} ("Client") for the event below.

1. EVENT DETAILS
Event: {{event_title}} ({{event_type}})
Date: {{event_date}}
Time: {{event_time}} to {{event_end_time}}
Venue: {{venue_name}}
Expected guests: {{guest_count}}
DJ: {{dj_name}}

2. SERVICES AND PACKAGE
Package: {{package_name}} ({{package_hours}})
The package includes:
{{package_includes}}

Add-ons:
{{addons_list}}

3. FEES
{{line_items}}

4. PAYMENT SCHEDULE
Deposit: {{deposit_due}}. The deposit reserves the date and is non-refundable except as stated in sections 6 and 11.
Remaining balance: {{balance_amount}}, due {{balance_due_date}} ({{balance_due_terms}}).
Payments can be made by card from the client portal: {{portal_link}}
The date is reserved only once this agreement is signed and the deposit is received.

5. OVERTIME
If the Client asks for more time than booked and the DJ and the venue agree, the extra time is billed at the DJ Company's current hourly rate and added to the final invoice.

6. CANCELLATION AND RESCHEDULING
If the Client cancels, the deposit is kept. If the Client cancels within 30 days of the event, the full balance is owed. The Client may move the event once to an available date within 12 months, and payments made carry over to the new date. If the DJ Company cannot perform, it will provide a comparable DJ or refund all payments made.

7. VENUE AND SETUP
The Client will confirm the venue allows the DJ and will arrange: a level space of about 8 by 6 feet near the dance floor; at least one dedicated standard power outlet within 25 feet; access for load-in at least 90 minutes before the start time; and parking for the DJ's vehicle. Delays in venue access do not extend the end time unless agreed.

8. MUSIC
The Client can share must-play and do-not-play songs, special dances and announcements through the client portal. The DJ will follow them where possible and use professional judgment for everything else. Guest requests are at the DJ's discretion.

9. EQUIPMENT, SAFETY AND CONDUCT
The DJ Company provides and maintains its equipment. The Client is responsible for damage to that equipment caused by the Client's guests. The DJ may pause the performance if conditions become unsafe (for example weather at an outdoor event, unsafe power, or harassment of the DJ) until the problem is resolved.

10. LIMITATION OF LIABILITY
The DJ Company's total liability under this agreement is limited to the amount the Client has paid.

11. EVENTS OUTSIDE ANYONE'S CONTROL
Neither party is responsible for failing to perform because of events beyond reasonable control, such as severe weather, serious illness, natural disaster or government orders. The parties will try to reschedule first; if that isn't possible, payments beyond the deposit are refunded.

12. PHOTOS AND VIDEO
The DJ Company may use photos or video of its setup at the event to promote its services, without naming guests, unless the Client opts out in writing.

13. CHANGES AND ENTIRE AGREEMENT
This agreement and invoice {{invoice_number}} are the whole agreement between the parties. Changes must be in writing, including change orders accepted in the client portal.

14. SIGNATURES
By signing, the Client agrees to these terms.
Client: {{client_full_name}}
For the DJ Company: {{company_name}}`;
