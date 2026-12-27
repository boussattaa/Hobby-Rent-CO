import { sendEmail, welcomeEmailHtml, messageNotificationHtml } from '@/utils/resend';
import {
    authorizeBookingEmail,
    clipText,
    escapeHtml,
    safeEmailUrl,
} from '@/utils/emailSecurity';
import { createAdminClient } from '@/utils/supabase/admin';

function formatDisplayDate(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleDateString();
}

function itemTitleFromRecord(record, item) {
    return (
        item?.name ||
        item?.title ||
        record?.item_name ||
        'Gear Rental'
    );
}

async function loadItemTitle(admin, itemId, fallbackRecord) {
    if (!itemId) return itemTitleFromRecord(fallbackRecord);

    const { data: item } = await admin
        .from('items')
        .select('name')
        .eq('id', itemId)
        .maybeSingle();

    return itemTitleFromRecord(fallbackRecord, item);
}

async function loadRentalOrBooking(admin, bookingId) {
    const { data: rental } = await admin
        .from('rentals')
        .select('id, renter_id, owner_id, status, start_date, end_date, total_price, item_name, item_id')
        .eq('id', bookingId)
        .maybeSingle();

    if (rental) {
        return {
            id: rental.id,
            renterId: rental.renter_id,
            ownerId: rental.owner_id,
            status: rental.status,
            startDate: rental.start_date,
            endDate: rental.end_date,
            totalPrice: rental.total_price,
            itemTitle: await loadItemTitle(admin, rental.item_id, rental),
        };
    }

    const { data: booking } = await admin
        .from('bookings')
        .select('id, user_id, owner_id, status, start_date, end_date, total_price, item_id')
        .eq('id', bookingId)
        .maybeSingle();

    if (!booking) return null;

    return {
        id: booking.id,
        renterId: booking.user_id,
        ownerId: booking.owner_id,
        status: booking.status,
        startDate: booking.start_date,
        endDate: booking.end_date,
        totalPrice: booking.total_price,
        itemTitle: await loadItemTitle(admin, booking.item_id, booking),
    };
}

async function getRecipientEmail(admin, userId) {
    const { data: profile } = await admin
        .from('profiles')
        .select('email')
        .eq('id', userId)
        .maybeSingle();

    if (profile?.email) return profile.email;

    const { data: userData, error } = await admin.auth.admin.getUserById(userId);
    if (error || !userData?.user?.email) return null;
    return userData.user.email;
}

export async function sendWelcomeEmailForUser(user, firstName) {
    if (!user?.email) {
        return { success: false, error: 'Missing recipient email', status: 400 };
    }

    const displayName = clipText(firstName || user.user_metadata?.first_name || '', 80);
    const result = await sendEmail({
        to: user.email,
        subject: 'Welcome to HobbyRent! 🏔️',
        html: welcomeEmailHtml(displayName),
        idempotencyKey: `welcome-email/${user.id}`,
    });

    if (!result.success) {
        return { success: false, error: 'Failed to send email', status: 500 };
    }

    return { success: true };
}

function getAdminClient() {
    try {
        return createAdminClient();
    } catch (error) {
        console.error('Admin client unavailable:', error);
        return null;
    }
}

export async function sendBookingStatusEmail({ bookingId, type, actorUserId }) {
    const admin = getAdminClient();
    if (!admin) {
        return { success: false, error: 'Server configuration error', status: 500 };
    }

    if (!bookingId || !type) {
        return { success: false, error: 'Missing type or bookingId', status: 400 };
    }

    const booking = await loadRentalOrBooking(admin, bookingId);
    if (!booking) {
        return { success: false, error: 'Booking not found', status: 404 };
    }

    const authz = authorizeBookingEmail({
        userId: actorUserId,
        type,
        renterId: booking.renterId,
        ownerId: booking.ownerId,
    });

    if (!authz.ok) {
        return { success: false, error: authz.error, status: authz.status };
    }

    const recipientEmail = await getRecipientEmail(admin, authz.recipientId);
    if (!recipientEmail) {
        return { success: false, error: 'Recipient user not found', status: 404 };
    }

    const safeTitle = escapeHtml(booking.itemTitle);
    const safeStatus = escapeHtml(booking.status || 'updated');
    const safeTotal = escapeHtml(Number(booking.totalPrice || 0).toFixed(2));
    const safePayout = escapeHtml((Number(booking.totalPrice || 0) * 0.9).toFixed(2));
    const safeStart = escapeHtml(formatDisplayDate(booking.startDate));
    const safeEnd = escapeHtml(formatDisplayDate(booking.endDate));
    const dashboardUrl = escapeHtml(safeEmailUrl('/dashboard', '/dashboard'));
    const rentalsUrl = escapeHtml(safeEmailUrl('/rentals', '/rentals'));

    let subject;
    let htmlContent;

    if (type === 'new_request') {
        subject = `New Booking Request: ${booking.itemTitle || 'Gear Rental'}`;
        htmlContent = `
        <h1>New Booking Request!</h1>
        <p>You have received a request to rent <strong>${safeTitle}</strong>.</p>
        <p><strong>Total:</strong> $${safeTotal}</p>
        <p><strong>Dates:</strong> ${safeStart} - ${safeEnd}</p>
        <br/>
        <a href="${dashboardUrl}" style="background-color: #000; color: #fff; padding: 10px 20px; text-decoration: none; border-radius: 5px;">View Request</a>
      `;
    } else if (type === 'status_change') {
        subject = `Booking Update: ${String(booking.status || '').toUpperCase()}`;
        htmlContent = `
        <h1>Booking Update</h1>
        <p>Your booking for <strong>${safeTitle}</strong> is now <strong>${safeStatus}</strong>.</p>
        <br/>
        <a href="${rentalsUrl}" style="background-color: #000; color: #fff; padding: 10px 20px; text-decoration: none; border-radius: 5px;">View Booking</a>
      `;
    } else if (type === 'new_booking_confirmed') {
        subject = `New Booking Confirmed: ${booking.itemTitle || 'Gear Rental'}`;
        htmlContent = `
        <h1>New Booking Confirmed!</h1>
        <p>Great news! You have a new confirmed booking for <strong>${safeTitle}</strong>.</p>
        <p><strong>Total Payout:</strong> $${safePayout}</p>
        <p><strong>Dates:</strong> ${safeStart} - ${safeEnd}</p>
        <br/>
        <a href="${dashboardUrl}" style="background-color: #000; color: #fff; padding: 10px 20px; text-decoration: none; border-radius: 5px;">View Booking</a>
      `;
    } else {
        return { success: false, error: 'Invalid email type', status: 400 };
    }

    const result = await sendEmail({
        to: recipientEmail,
        subject,
        html: htmlContent,
        idempotencyKey: `hobbyrent-${type}-${booking.id}-${booking.status || 'na'}`,
    });

    if (!result.success) {
        return { success: false, error: 'Failed to send email notification', status: 500 };
    }

    return { success: true, emailId: result.data?.id };
}

export async function userSharesConversationOrRental(supabase, userId, recipientId) {
    const { data: messages } = await supabase
        .from('messages')
        .select('id')
        .or(`and(sender_id.eq.${userId},receiver_id.eq.${recipientId}),and(sender_id.eq.${recipientId},receiver_id.eq.${userId})`)
        .limit(1);

    if (messages?.length) return true;

    const { data: rentals } = await supabase
        .from('rentals')
        .select('id')
        .or(`and(renter_id.eq.${userId},owner_id.eq.${recipientId}),and(owner_id.eq.${userId},renter_id.eq.${recipientId})`)
        .limit(1);

    if (rentals?.length) return true;

    const { data: bookings, error: bookingsError } = await supabase
        .from('bookings')
        .select('id')
        .or(`and(user_id.eq.${userId},owner_id.eq.${recipientId}),and(owner_id.eq.${userId},user_id.eq.${recipientId})`)
        .limit(1);

    if (bookingsError) return false;

    return Boolean(bookings?.length);
}

export async function sendMessageNotificationEmail({ supabase, user, recipientId, rentalId }) {
    const admin = getAdminClient();
    if (!admin) {
        return { success: false, error: 'Server configuration error', status: 500 };
    }
    const profileClient = admin;

    const { data: senderProfile } = await profileClient
        .from('profiles')
        .select('first_name, email')
        .eq('id', user.id)
        .maybeSingle();

    const { data: recipientProfile } = await profileClient
        .from('profiles')
        .select('email')
        .eq('id', recipientId)
        .maybeSingle();

    let recipientEmail = recipientProfile?.email || null;
    if (!recipientEmail && admin) {
        recipientEmail = await getRecipientEmail(admin, recipientId);
    }

    if (!recipientEmail) {
        return { success: false, error: 'Recipient not found', status: 404 };
    }

    const { data: latestMessages } = await supabase
        .from('messages')
        .select('content, rental_id, created_at')
        .or(`and(sender_id.eq.${user.id},receiver_id.eq.${recipientId}),and(sender_id.eq.${recipientId},receiver_id.eq.${user.id})`)
        .order('created_at', { ascending: false })
        .limit(1);

    const latestMessage = latestMessages?.[0];
    const messagePreview = clipText(latestMessage?.content || 'You have a new message.', 280);
    const senderName = clipText(
        senderProfile?.first_name || user.user_metadata?.first_name || 'A HobbyRent user',
        80
    );

    let itemName = '';
    const effectiveRentalId = rentalId || latestMessage?.rental_id;
    if (effectiveRentalId) {
        const { data: rental } = await supabase
            .from('rentals')
            .select('id, renter_id, owner_id, item_name, item_id')
            .eq('id', effectiveRentalId)
            .maybeSingle();

        if (rental && (rental.renter_id === user.id || rental.owner_id === user.id)) {
            itemName = clipText(itemTitleFromRecord(rental), 120);
        }
    }

    const result = await sendEmail({
        to: recipientEmail,
        subject: `New message from ${senderName} on HobbyRent`,
        html: messageNotificationHtml(senderName, itemName, messagePreview),
    });

    if (!result.success) {
        return { success: false, error: 'Failed to send email', status: 500 };
    }

    return { success: true };
}
