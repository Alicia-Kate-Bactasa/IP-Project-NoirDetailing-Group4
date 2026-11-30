/**
 * Single place that applies "this invoice has been paid", shared by verified
 * PayMongo checkouts and admin approval of manual payment proofs.
 */

const { todayInTimezone, startOfDate, nextCycle } = require('./scheduling');
const { AUTO_BILLING } = require('../config');
const paymongo = require('./paymongo');

/** Moves a paid member onto the cycle that this invoice covers. */
const advanceSubscription = async (tx, invoice) => {
  const subscription = await tx.subscription.findUnique({
    where: { subscription_id: invoice.subscription_id }
  });
  if (!subscription) return;

  const period = await tx.billingPeriod.findFirst({
    where: { invoice_id: invoice.invoice_id },
    orderBy: { period_start: 'desc' }
  });

  const today = todayInTimezone(AUTO_BILLING.timezone);
  const currentDue = startOfDate(subscription.next_billing_date ?? NaN);

  // A running membership keeps its own schedule, however late the payment is
  // approved. A first purchase or a lapsed plan starts a fresh cycle today.
  const lapsed = subscription.plan_status === 'Expired' || !currentDue;
  const cycleStart = lapsed ? today : startOfDate(period?.period_start || currentDue);

  const { nextBillingDate, anchorDay } = nextCycle(
    cycleStart,
    lapsed ? null : subscription.billing_anchor_day
  );

  // An old invoice for an already-covered cycle must not move dates backwards.
  const stale = !lapsed && nextBillingDate <= currentDue;

  await tx.subscription.update({
    where: { subscription_id: subscription.subscription_id },
    data: {
      plan_status: 'Active',
      retry_count: 0,
      grace_period_start: null,
      reminder_sent_at: null,
      ...(stale
        ? {}
        : {
            last_billing_date: cycleStart > today ? today : cycleStart,
            next_billing_date: nextBillingDate,
            billing_anchor_day: anchorDay
          })
    }
  });
};

/** Booking / subscription / ledger side effects of a paid invoice. */
const applyPaidInvoice = async (tx, invoice) => {
  if (invoice.booking_id) {
    // Never revive a cancelled booking: its bay may belong to someone else now.
    await tx.booking.updateMany({
      where: {
        booking_id: invoice.booking_id,
        booking_status: { in: ['Pending', 'Pending_Verification', 'Scheduled'] }
      },
      data: { booking_status: 'Confirmed', status_updated_at: new Date() }
    });
  }

  if (invoice.subscription_id) {
    await advanceSubscription(tx, invoice);
    await tx.billingPeriod.updateMany({
      where: { invoice_id: invoice.invoice_id, status: { not: 'Paid' } },
      data: { status: 'Paid', last_error: null, last_attempt_at: new Date() }
    });
  }
};

/**
 * Flips an invoice to Paid exactly once and applies its side effects.
 * Returns false when it was already settled (or voided).
 */
const settleInvoice = async (tx, invoice) => {
  const claimed = await tx.invoice.updateMany({
    where: { invoice_id: invoice.invoice_id, invoice_status: 'Pending' },
    data: { invoice_status: 'Paid' }
  });
  if (claimed.count !== 1) return false;

  await applyPaidInvoice(tx, invoice);
  return true;
};

/**
 * Asks PayMongo whether any checkout session of this invoice has been paid.
 * @param {object} invoice  Invoice including `checkout_sessions`.
 * @returns {Promise<{payment: object|null, lookupFailed: boolean}>}
 */
const findCheckoutPayment = async (invoice) => {
  let lookupFailed = false;
  for (const session of invoice.checkout_sessions || []) {
    const check = await paymongo.getCheckoutPayment(session.session_id, invoice.total_amount);
    if (check.paid) return { payment: check, lookupFailed: false };
    if (!check.ok) lookupFailed = true;
  }
  return { payment: null, lookupFailed };
};

/** Settles a confirmed checkout once. Returns the Payment row, or null if already settled. */
const recordCheckoutPayment = (db, invoice, confirmed, paymentMethod) =>
  db.$transaction(async (tx) => {
    if (!(await settleInvoice(tx, invoice))) return null;

    return tx.payment.create({
      data: {
        invoice_id: invoice.invoice_id,
        amount: invoice.total_amount,
        payment_method: String(paymentMethod || 'PayMongo (GCash/Maya/Card)').slice(0, 30),
        proof_of_payment: 'PAYMONGO_VERIFIED_CHECKOUT',
        payment_status: 'Paid',
        provider: 'paymongo',
        provider_payment_id: confirmed.paymentId || null
      }
    });
  });

module.exports = { settleInvoice, findCheckoutPayment, recordCheckoutPayment };
