import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

async function loadSecurity() {
    return import('../../utils/emailSecurity.js');
}

async function loadTemplates() {
    return import('../../utils/resend.js');
}

describe('escapeHtml', () => {
    it('escapes markup in user-controlled fields', async () => {
        const { escapeHtml } = await loadSecurity();
        assert.equal(
            escapeHtml(`<img src=x onerror=alert(1)>"'`),
            '&lt;img src=x onerror=alert(1)&gt;&quot;&#39;'
        );
    });
});

describe('safeEmailUrl', () => {
    it('rejects javascript URLs and keeps http(s) links', async () => {
        const { safeEmailUrl } = await loadSecurity();
        process.env.NEXT_PUBLIC_SITE_URL = 'https://www.hobbyrent.com';

        assert.equal(safeEmailUrl('javascript:alert(1)', '/inbox'), 'https://www.hobbyrent.com/inbox');
        assert.equal(safeEmailUrl('https://www.hobbyrent.com/inbox', '/'), 'https://www.hobbyrent.com/inbox');
        assert.equal(safeEmailUrl('/dashboard', '/'), 'https://www.hobbyrent.com/dashboard');
    });
});

describe('authorizeWelcomeRequest', () => {
    it('returns 401 when no user is present', async () => {
        const { authorizeWelcomeRequest } = await loadSecurity();
        const result = authorizeWelcomeRequest({ user: null, requestedEmail: 'a@example.com' });
        assert.equal(result.ok, false);
        assert.equal(result.status, 401);
    });

    it('returns 403 when the requested email is not the signed-in user', async () => {
        const { authorizeWelcomeRequest } = await loadSecurity();
        const result = authorizeWelcomeRequest({
            user: { id: 'user-1', email: 'owner@example.com' },
            requestedEmail: 'other@example.com',
        });
        assert.equal(result.ok, false);
        assert.equal(result.status, 403);
    });

    it('allows sending only to the authenticated user email', async () => {
        const { authorizeWelcomeRequest } = await loadSecurity();
        const result = authorizeWelcomeRequest({
            user: { id: 'user-1', email: 'Owner@Example.com' },
            requestedEmail: 'owner@example.com',
        });
        assert.equal(result.ok, true);
        assert.equal(result.to, 'Owner@Example.com');
    });
});

describe('authorizeMessageNotification', () => {
    it('returns 401 for unauthenticated requests', async () => {
        const { authorizeMessageNotification } = await loadSecurity();
        const result = authorizeMessageNotification({
            user: null,
            recipientId: 'user-2',
            isParticipant: true,
        });
        assert.equal(result.status, 401);
    });

    it('returns 403 when the signed-in user is not a participant', async () => {
        const { authorizeMessageNotification } = await loadSecurity();
        const result = authorizeMessageNotification({
            user: { id: 'user-1' },
            recipientId: 'user-2',
            isParticipant: false,
        });
        assert.equal(result.status, 403);
    });
});

describe('authorizeBookingEmail', () => {
    it('returns 401 without a signed-in user', async () => {
        const { authorizeBookingEmail } = await loadSecurity();
        const result = authorizeBookingEmail({
            userId: null,
            type: 'status_change',
            renterId: 'renter',
            ownerId: 'owner',
        });
        assert.equal(result.status, 401);
    });

    it('returns 403 when the user is not a booking participant', async () => {
        const { authorizeBookingEmail } = await loadSecurity();
        const result = authorizeBookingEmail({
            userId: 'stranger',
            type: 'status_change',
            renterId: 'renter',
            ownerId: 'owner',
        });
        assert.equal(result.status, 403);
    });

    it('lets the renter trigger a confirmation email to the owner', async () => {
        const { authorizeBookingEmail } = await loadSecurity();
        const result = authorizeBookingEmail({
            userId: 'renter',
            type: 'new_booking_confirmed',
            renterId: 'renter',
            ownerId: 'owner',
        });
        assert.equal(result.ok, true);
        assert.equal(result.recipientId, 'owner');
    });

    it('blocks the owner from sending a new_request email', async () => {
        const { authorizeBookingEmail } = await loadSecurity();
        const result = authorizeBookingEmail({
            userId: 'owner',
            type: 'new_request',
            renterId: 'renter',
            ownerId: 'owner',
        });
        assert.equal(result.status, 403);
    });
});

describe('email templates', () => {
    it('escapes welcome names', async () => {
        const { welcomeEmailHtml } = await loadTemplates();
        const html = welcomeEmailHtml('<script>alert(1)</script>');
        assert.equal(html.includes('<script>alert(1)</script>'), false);
        assert.equal(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), true);
    });

    it('escapes message notification fields', async () => {
        const { messageNotificationHtml } = await loadTemplates();
        const html = messageNotificationHtml(
            '<b>Eve</b>',
            'Boat "special"',
            '<img src=x onerror=alert(1)>'
        );
        assert.equal(html.includes('<b>Eve</b>'), false);
        assert.equal(html.includes('<img src=x onerror=alert(1)>'), false);
        assert.equal(html.includes('&lt;b&gt;Eve&lt;/b&gt;'), true);
        assert.equal(html.includes('Boat &quot;special&quot;'), true);
    });
});
