import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    authorizeMockSessionApproval,
    parseMockRentalId,
    verifyPaidCheckoutSession,
} from '../../utils/checkoutVerification.js';
import { isStripePaused } from '../../utils/stripeMode.js';

const RENTER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222';
const RENTAL_ID = '33333333-3333-4333-8333-333333333333';
const MOCK_SESSION = `mock_session_${RENTAL_ID}`;

describe('mock-session rejection', () => {
    const rental = {
        id: RENTAL_ID,
        renter_id: RENTER_ID,
        status: 'pending',
        total_price: 121,
    };

    it('rejects unauthenticated mock session approvals', () => {
        const result = authorizeMockSessionApproval({
            sessionId: MOCK_SESSION,
            stripePaused: true,
            user: null,
            rental,
        });

        assert.equal(result.ok, false);
        assert.equal(result.status, 401);
    });

    it('rejects mock sessions when Stripe is not paused', () => {
        const result = authorizeMockSessionApproval({
            sessionId: MOCK_SESSION,
            stripePaused: false,
            user: { id: RENTER_ID },
            rental,
        });

        assert.equal(result.ok, false);
        assert.equal(result.status, 400);
        assert.match(result.error, /not accepted/);
    });

    it('rejects mock sessions for a different authenticated user', () => {
        const result = authorizeMockSessionApproval({
            sessionId: MOCK_SESSION,
            stripePaused: true,
            user: { id: OTHER_USER_ID },
            rental,
        });

        assert.equal(result.ok, false);
        assert.equal(result.status, 403);
    });

    it('rejects mock session IDs that are not rental UUIDs', () => {
        assert.equal(parseMockRentalId('mock_session_not-a-rental'), null);

        const result = authorizeMockSessionApproval({
            sessionId: 'mock_session_abc',
            stripePaused: true,
            user: { id: RENTER_ID },
            rental,
        });

        assert.equal(result.ok, false);
        assert.equal(result.status, 400);
    });

    it('allows a paused mock session only for the authenticated renter', () => {
        const result = authorizeMockSessionApproval({
            sessionId: MOCK_SESSION,
            stripePaused: true,
            user: { id: RENTER_ID },
            rental,
        });

        assert.equal(result.ok, true);
        assert.equal(result.rentalId, RENTAL_ID);
    });

    it('treats missing or dummy Stripe keys as paused', () => {
        assert.equal(isStripePaused(undefined), true);
        assert.equal(isStripePaused(''), true);
        assert.equal(isStripePaused('sk_test_dummy_key_for_build_purposes_only'), true);
        assert.equal(isStripePaused('sk_test_real_looking_key'), false);
        assert.equal(isStripePaused('sk_live_real_looking_key'), false);
    });
});

describe('Stripe checkout session verification', () => {
    const rental = {
        id: RENTAL_ID,
        renter_id: RENTER_ID,
        total_price: 121,
    };

    it('requires payment_status paid and matching rental metadata', () => {
        const unpaid = verifyPaidCheckoutSession({
            session: {
                payment_status: 'unpaid',
                amount_total: 12100,
                metadata: { rentalId: RENTAL_ID, userId: RENTER_ID },
            },
            user: { id: RENTER_ID },
            rental,
            expectedAmountCents: 12100,
        });
        assert.equal(unpaid.ok, false);

        const mismatch = verifyPaidCheckoutSession({
            session: {
                payment_status: 'paid',
                amount_total: 12100,
                metadata: { rentalId: RENTAL_ID, userId: OTHER_USER_ID },
            },
            user: { id: RENTER_ID },
            rental,
            expectedAmountCents: 12100,
        });
        assert.equal(mismatch.ok, false);
        assert.equal(mismatch.status, 403);

        const paid = verifyPaidCheckoutSession({
            session: {
                payment_status: 'paid',
                amount_total: 12100,
                metadata: { rentalId: RENTAL_ID, userId: RENTER_ID },
            },
            user: { id: RENTER_ID },
            rental,
            expectedAmountCents: 12100,
        });
        assert.equal(paid.ok, true);
        assert.equal(paid.rentalId, RENTAL_ID);
    });
});
