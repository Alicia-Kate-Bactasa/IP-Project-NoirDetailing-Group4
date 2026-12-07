# Noir Detailing: Project Overview

Live site: https://noir-detailing.dcism.org

## What it is

Noir Detailing is a full-stack auto detailing reservation and VIP membership web app for a car detailing studio in Cebu City.

- **Guests** browse detailing packages, pick a date and time slot (bay availability is checked in real time), and pay online.
- **VIP members** pay ₱1,500/month and book unlimited sessions at ₱0.00 per visit. They can reschedule or cancel, and their membership renews automatically.
- **Admins** manage services, walk-in bookings, payments and customer feedback, and can trigger billing runs.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | Vue 3, Vite, Vue Router, Tailwind CSS |
| Backend | Node.js, Express.js (REST API) |
| Database | MySQL with Prisma ORM |
| Validation / security | Zod, JWT, bcryptjs, Helmet, CORS, express-rate-limit |
| Scheduling | node-cron (daily billing job, Asia/Manila) |
| Email | Nodemailer (HTML booking, payment and reset emails) |
| API docs | OpenAPI 3.0 + Swagger UI (`/api-docs`, 49 operations) |
| Hosting | Apache serves `client/dist`, proxies `/api` to Express on port 5001; pm2 keeps the API running |

## Integrations

| Integration | What it does | Used by |
|---|---|---|
| **PayMongo** | Hosted checkout (GCash, Maya, card), saved-card charges, payment verification | `services/paymongo.js`, `routes/payments.js` |
| **Semaphore SMS** | Texts the customer on reschedule, cancel and complete | `services/sms.js` |
| **Nager.Date** | Public holiday lookup, used to block bookings and warn customers | `services/holidays.js`, `HolidayNotice.vue` |
| **Google Calendar** | "+ Calendar" button that prefills an event for upcoming bookings | `AddToCalendar.vue` |
| **Nodemailer (SMTP)** | Transactional emails | `services/mailer.js` |

## Architecture

```
Vue 3 SPA  ->  Apache (static + /api proxy)  ->  Express REST API  ->  Prisma  ->  MySQL
                                                      |-> PayMongo
                                                      |-> Semaphore
                                                      |-> Nager.Date
                                                      |-> SMTP
                          node-cron (daily) -> billing service -> PayMongo
```

- **Routes** (`server/routes`): auth, services, bookings, subscriptions, payments, feedback, admin.
- **Services** (`server/services`): one module per external concern (billing, paymongo, sms, holidays, mailer, settlement, scheduling).
- **Frontend views**: HomeView (guest booking), DashboardView (member hub), AdminView.

## Which kind of system is it? (ERP, CRM or something else)

It is mainly a **transactional booking and billing system with a light CRM side**, not an ERP.

- **Not an ERP.** It doesn't cover inventory, procurement, HR, payroll or general accounting. Its scope is one business process: reserve a service slot, then bill for it.
- **CRM elements.** It keeps customer records, membership tiers (Guest vs VIP), booking history, feedback and ratings, and customer notifications by email and SMS. That is customer relationship management, but there are no sales pipelines or leads.
- **Closest label:** an online reservation and subscription-billing platform (a "booking and membership management system"). If asked to choose, answer: *"It's a transaction-processing system with CRM features. It isn't an ERP, because it doesn't integrate multiple back-office departments."*

## Design questions and answers

### Does it demonstrate loose coupling?

**Yes.** Each external provider sits behind its own service module, and the routes call only a small function.

- Routes call `sendSms(phone, message)`. They don't know about Semaphore. The provider is chosen inside `services/sms.js` from environment variables, so swapping providers touches one file.
- PayMongo, holidays, mailer and billing are each separate modules with their own interface.
- Configuration (API keys, fees, timezone, retry days) comes from environment variables, not code.
- Failures are isolated. SMS and email are called with `.catch(...)`, so a provider outage never fails the booking request.
- The holiday lookup fails open. If Nager.Date is unreachable, bookings still go through.
- The frontend talks to the backend only through the REST API (documented in OpenAPI).

### Is it idempotent?

**Yes, for the money-critical paths.**

- **Auto-billing.** Each billing cycle has exactly one `BillingPeriod` row, enforced by a unique `(subscription_id, period_start)` constraint. An optimistic claim on `last_attempt_at` stops two runs from working on the same cycle. Running the job twice cannot double-charge.
- **Card charges** send a stable PayMongo `Idempotency-Key` (`sub-<id>-<period>-a<attempt>`), so a retried request returns the same result instead of charging again.
- **Interrupted charges.** The PaymentIntent id is saved before the card is attached. The next run checks it with PayMongo before charging again.
- **Payment settlement.** `settlement.js` is the single place that marks an invoice as paid. An already-paid invoice returns 409 instead of being applied twice.
- **Server-side pricing.** The amount comes from the database or `SUBSCRIPTION_MONTHLY_FEE`, never from the client.
- **Not idempotent:** a plain `POST /bookings` creates a new booking on each call. Slot-overlap checks prevent double-booking the same bay and time, but there is no idempotency key on that endpoint.

### Synchronous or asynchronous?

**Both, depending on the part.**

| Part | Style | Why |
|---|---|---|
| Booking creation, auth, payments verify | **Synchronous** request/response | The user needs the result immediately |
| Booking + invoice creation | Synchronous, in one DB transaction | Booking and invoice must exist together or not at all |
| Email and SMS notifications | **Asynchronous** (fire-and-forget) | The user's request returns without waiting for the provider |
| Daily auto-billing | **Asynchronous / scheduled** (node-cron) | Runs in the background with no user request |
| External API calls | Non-blocking (`async/await`, `fetch`) | Node's event loop is not blocked while waiting |

Not used: a message queue or webhooks. PayMongo payments are confirmed when the customer returns to the site (`POST /payments/verify`). A payer who never returns isn't confirmed automatically, so a webhook receiver is a known open item.

## Team contributions

| Member | Contribution |
|---|---|
| **Hailey** | Auto billing: the daily recurring VIP billing job (node-cron), dunning and grace-period flow, retries, idempotent billing periods |
| **Josh** | SMS: Semaphore SMS notifications on reschedule, cancel and complete |
| **Ishie** | System REST APIs and PayMongo integration (checkout, verification, saved-card charges) |
| **Furl** | Google Calendar: "+ Calendar" button on upcoming bookings |
| **Carmela** | Holiday notification: Philippine holiday notice, booking block and "Closed for Holiday" modal |

## Likely Q&A for each contribution

**Auto billing (Hailey).** *Idempotent?* Yes: a unique constraint per billing cycle, an optimistic claim, and PayMongo idempotency keys. *Sync or async?* Async, scheduled by cron. *Safety:* it starts in dry-run mode, which logs without charging. *Limits:* GCash and Maya can't be charged unattended, so those members get an invoice by email.

**SMS (Josh).** *Loose coupling?* Yes: routes call `sendSms`, and the provider is picked from environment variables (Semaphore by default, Twilio optional). *Async?* Yes: fire-and-forget with error logging, so SMS failure never blocks a booking. *Limits:* Semaphore needs a verified account and credits, and its sender name needs approval.

**REST APIs and PayMongo (Ishie).** *Sync?* The API is synchronous request/response and documented in OpenAPI 3.0 (49 operations), with Zod validation and JWT auth. *Payment safety:* prices are computed server-side. Payments are verified against PayMongo before an invoice is marked paid. *Limit:* there is no webhook yet, so payment confirmation relies on the customer returning.

**Google Calendar (Furl).** *Loose coupling?* Very loose: it only builds a URL to Google's event template, so there is no API key, no OAuth and no backend. *Sync?* Pure client-side and synchronous. *Limits:* it's a one-time snapshot, so a later reschedule doesn't update the calendar event, and it's Google-only (no `.ics` download).

**Holiday notification (Carmela).** *Loose coupling?* Yes: `services/holidays.js` wraps Nager.Date, and the frontend shows a notice via a small component. *Sync/async?* An async external call, cached for 24 hours. *Failure mode:* it fails open, so bookings still work if the holiday API is down. *Enforcement:* the block is applied on the server in the booking, reschedule and admin routes, so it can't be bypassed from the browser.

## Known limitations and open items

- No PayMongo webhook yet (payments are confirmed on customer return).
- Saved-card autopay is not yet proven end to end.
- Expired members' old invoices stay payable.
- Semaphore account verification is pending, so no real SMS has been sent through it yet.
