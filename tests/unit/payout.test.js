import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculateOwnerPayout } from '../../utils/payout.js';

describe('dollars-to-cents payout conversion', () => {
    it('converts a dollar rental total into Stripe cents at the 85% owner rate', () => {
        const payout = calculateOwnerPayout(100);

        assert.equal(payout.totalPriceCents, 10000);
        assert.equal(payout.ownerPayoutCents, 8500);
        assert.equal(payout.ownerPayoutDollars, 85);
    });

    it('rounds fractional dollar totals to the nearest cent', () => {
        const payout = calculateOwnerPayout(10.1);

        assert.equal(payout.totalPriceCents, 1010);
        assert.equal(payout.ownerPayoutCents, 859);
        assert.equal(payout.ownerPayoutDollars, 8.59);
    });

    it('does not treat stored dollar totals as if they were already cents', () => {
        const payout = calculateOwnerPayout(121);

        // The previous bug sent Math.round(121 * 0.85) = 103 as the Stripe amount.
        assert.notEqual(payout.ownerPayoutCents, 103);
        assert.equal(payout.ownerPayoutCents, 10285);
    });
});
