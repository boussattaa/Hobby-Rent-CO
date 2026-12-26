import { NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';
import { sendBookingStatusEmail } from '@/utils/emailNotifications';

export async function POST(request) {
    try {
        const supabase = await createClient();
        const { data: { user }, error: authError } = await supabase.auth.getUser();

        if (authError || !user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await request.json().catch(() => null);
        const type = body?.type;
        const bookingId = body?.bookingId;

        if (!bookingId || !type) {
            return NextResponse.json({ error: 'Missing type or bookingId' }, { status: 400 });
        }

        const result = await sendBookingStatusEmail({
            bookingId,
            type,
            actorUserId: user.id,
        });

        if (!result.success) {
            return NextResponse.json({ error: result.error }, { status: result.status || 500 });
        }

        return NextResponse.json({ success: true, emailId: result.emailId });
    } catch (err) {
        console.error('API Error:', err);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
