/**
 * Stripe is paused when the secret key is missing or is the local dummy placeholder.
 * @param {string | undefined} [secretKey]
 * @returns {boolean}
 */
export function isStripePaused(secretKey = process.env.STRIPE_SECRET_KEY) {
    return !secretKey || secretKey.startsWith('sk_test_dummy');
}
