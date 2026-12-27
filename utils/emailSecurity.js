const HTML_ESCAPE_MAP = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
};

export function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => HTML_ESCAPE_MAP[char]);
}

export function clipText(value, maxLength = 280) {
    const text = String(value ?? '').trim();
    if (text.length <= maxLength) return text;
    return `${text.slice(0, maxLength)}…`;
}

export function emailsEqual(a, b) {
    return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
}

export function getSiteBaseUrl() {
    const raw =
        process.env.NEXT_PUBLIC_SITE_URL ||
        process.env.NEXT_PUBLIC_BASE_URL ||
        'https://www.hobbyrent.com';

    try {
        const url = new URL(raw);
        if (url.protocol === 'http:' || url.protocol === 'https:') {
            return url.origin;
        }
    } catch {
        // Fall through to the production default.
    }

    return 'https://www.hobbyrent.com';
}

export function safeEmailUrl(value, fallbackPath = '/') {
    const fallback = `${getSiteBaseUrl()}${fallbackPath.startsWith('/') ? fallbackPath : `/${fallbackPath}`}`;

    if (typeof value !== 'string' || !value.trim()) {
        return fallback;
    }

    const trimmed = value.trim();

    if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
        return `${getSiteBaseUrl()}${trimmed}`;
    }

    try {
        const url = new URL(trimmed);
        if (url.protocol === 'http:' || url.protocol === 'https:') {
            return url.toString();
        }
    } catch {
        // Invalid URLs fall back to a known-safe site URL.
    }

    return fallback;
}

export function safePathSegment(value) {
    return encodeURIComponent(String(value ?? ''));
}

export function isLikelyEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
}

export function authorizeWelcomeRequest({ user, requestedEmail }) {
    if (!user) {
        return { ok: false, status: 401, error: 'Unauthorized' };
    }

    if (!user.email) {
        return { ok: false, status: 403, error: 'Forbidden' };
    }

    if (requestedEmail && !emailsEqual(requestedEmail, user.email)) {
        return { ok: false, status: 403, error: 'Forbidden' };
    }

    return { ok: true, to: user.email };
}

export function authorizeMessageNotification({ user, recipientId, isParticipant }) {
    if (!user) {
        return { ok: false, status: 401, error: 'Unauthorized' };
    }

    if (!recipientId) {
        return { ok: false, status: 400, error: 'Recipient ID required' };
    }

    if (recipientId === user.id || !isParticipant) {
        return { ok: false, status: 403, error: 'Forbidden' };
    }

    return { ok: true };
}

export function authorizeBookingEmail({ userId, type, renterId, ownerId }) {
    if (!userId) {
        return { ok: false, status: 401, error: 'Unauthorized' };
    }

    const isRenter = userId === renterId;
    const isOwner = userId === ownerId;

    if (!isRenter && !isOwner) {
        return { ok: false, status: 403, error: 'Forbidden' };
    }

    if (type === 'new_request' && !isRenter) {
        return { ok: false, status: 403, error: 'Forbidden' };
    }

    if (type === 'status_change') {
        return { ok: true, recipientId: renterId };
    }

    if (type === 'new_request' || type === 'new_booking_confirmed') {
        return { ok: true, recipientId: ownerId };
    }

    return { ok: false, status: 400, error: 'Invalid email type' };
}

export function shouldSendWelcomeEmail(user, profileJustCreated) {
    if (profileJustCreated) return true;
    if (!user?.created_at) return false;

    const now = Date.now();
    const createdAt = new Date(user.created_at).getTime();
    const confirmedAt = user.email_confirmed_at ? new Date(user.email_confirmed_at).getTime() : 0;
    const fifteenMinutes = 15 * 60 * 1000;
    const sevenDays = 7 * 24 * 60 * 60 * 1000;

    if (Number.isFinite(createdAt) && now - createdAt < fifteenMinutes) {
        return true;
    }

    if (
        Number.isFinite(confirmedAt) &&
        confirmedAt > 0 &&
        now - confirmedAt < fifteenMinutes &&
        Number.isFinite(createdAt) &&
        now - createdAt < sevenDays
    ) {
        return true;
    }

    return false;
}
