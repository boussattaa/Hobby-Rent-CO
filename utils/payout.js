import { dollarsToCents, roundMoney } from './pricing.js';

/** Owners receive 85% of the stored rental total; the platform keeps 15%. */
export const OWNER_PAYOUT_RATE = 0.85;

/**
 * Convert a stored dollar total into the owner's Stripe transfer amount in cents.
 * `total_price` is stored in dollars; Stripe Transfers require integer cents.
 *
 * @param {unknown} totalPriceDollars
 * @returns {{ ownerPayoutDollars: number, ownerPayoutCents: number, totalPriceCents: number }}
 */
export function calculateOwnerPayout(totalPriceDollars) {
    const totalPriceCents = dollarsToCents(totalPriceDollars);
    if (totalPriceCents < 0) {
        throw new Error('Rental total cannot be negative');
    }

    const ownerPayoutCents = Math.round(totalPriceCents * OWNER_PAYOUT_RATE);
    const ownerPayoutDollars = roundMoney(ownerPayoutCents / 100);

    return {
        totalPriceCents,
        ownerPayoutCents,
        ownerPayoutDollars,
    };
}
