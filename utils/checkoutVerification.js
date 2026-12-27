const MOCK_SESSION_PREFIX = 'mock_session_';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * @param {unknown} sessionId
 * @returns {boolean}
 */
export function isMockSessionId(sessionId) {
    return typeof sessionId === 'string' && sessionId.startsWith(MOCK_SESSION_PREFIX);
}

/**
 * @param {unknown} sessionId
 * @returns {string | null}
 */
export function parseMockRentalId(sessionId) {
    if (!isMockSessionId(sessionId)) return null;
    const rentalId = String(sessionId).slice(MOCK_SESSION_PREFIX.length);
    return UUID_REGEX.test(rentalId) ? rentalId : null;
}

/**
 * Mock checkout approvals are allowed only when Stripe is paused and the
 * authenticated renter owns the pending rental.
 *
 * @param {{
 *   sessionId?: unknown,
 *   stripePaused?: boolean,
 *   user?: { id?: string } | null,
 *   rental?: { id?: string, renter_id?: string, status?: string } | null,
 * }} params
 */
export function authorizeMockSessionApproval(params) {
    const { sessionId, stripePaused, user, rental } = params || {};

    if (!isMockSessionId(sessionId)) {
        return { ok: false, status: 400, error: 'Invalid mock session' };
    }

    if (!stripePaused) {
        return { ok: false, status: 400, error: 'Mock checkout sessions are not accepted' };
    }

    if (!user?.id) {
        return { ok: false, status: 401, error: 'Unauthorized' };
    }

    const rentalId = parseMockRentalId(sessionId);
    if (!rentalId) {
        return { ok: false, status: 400, error: 'Invalid mock session' };
    }

    if (!rental) {
        return { ok: false, status: 404, error: 'Rental not found' };
    }

    if (rental.id !== rentalId) {
        return { ok: false, status: 400, error: 'Mock session does not match rental' };
    }

    if (rental.renter_id !== user.id) {
        return { ok: false, status: 403, error: 'Forbidden' };
    }

    return { ok: true, rentalId };
}

/**
 * @param {{
 *   session?: {
 *     payment_status?: string | null,
 *     amount_total?: number | null,
 *     metadata?: { rentalId?: string, userId?: string } | null,
 *   } | null,
 *   user?: { id?: string } | null,
 *   rental?: { id?: string, renter_id?: string, total_price?: unknown } | null,
 *   expectedAmountCents?: number | null,
 * }} params
 */
export function verifyPaidCheckoutSession(params) {
    const { session, user, rental, expectedAmountCents } = params || {};

    if (!user?.id) {
        return { ok: false, status: 401, error: 'Unauthorized' };
    }

    if (!session) {
        return { ok: false, status: 400, error: 'Checkout session not found' };
    }

    if (session.payment_status !== 'paid') {
        return { ok: false, status: 400, error: 'Payment not successful' };
    }

    const rentalId = session.metadata?.rentalId;
    if (!rentalId) {
        return { ok: false, status: 400, error: 'No rental ID in metadata' };
    }

    if (session.metadata?.userId && session.metadata.userId !== user.id) {
        return { ok: false, status: 403, error: 'Checkout session does not belong to this user' };
    }

    if (!rental) {
        return { ok: false, status: 404, error: 'Rental not found' };
    }

    if (rental.id !== rentalId) {
        return { ok: false, status: 400, error: 'Checkout session does not match rental' };
    }

    if (rental.renter_id !== user.id) {
        return { ok: false, status: 403, error: 'Forbidden' };
    }

    if (
        expectedAmountCents != null &&
        session.amount_total != null &&
        session.amount_total !== expectedAmountCents
    ) {
        return { ok: false, status: 400, error: 'Checkout amount does not match rental total' };
    }

    return { ok: true, rentalId };
}
