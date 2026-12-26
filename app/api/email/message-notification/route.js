import { NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';
import { authorizeMessageNotification } from '@/utils/emailSecurity';
import {
    sendMessageNotificationEmail,
    userSharesConversationOrRental,
} from '@/utils/emailNotifications';

export async function POST(request) {
    try {
        const supabase = await createClient();
        const { data: { user }, error: authError } = await supabase.auth.getUser();

        if (authError || !user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await request.json().catch(() => ({}));
        const recipientId = body?.recipientId;
        const rentalId = body?.rentalId;

        const isParticipant = recipientId
            ? await userSharesConversationOrRental(supabase, user.id, recipientId)
            : false;

        const authz = authorizeMessageNotification({
            user,
            recipientId,
            isParticipant,
        });

        if (!authz.ok) {
            return NextResponse.json({ error: authz.error }, { status: authz.status });
        }

        const result = await sendMessageNotificationEmail({
            supabase,
            user,
            recipientId,
            rentalId,
        });

        if (result.success) {
            return NextResponse.json({ success: true });
        }

        return NextResponse.json({ error: result.error }, { status: result.status || 500 });
    } catch (error) {
        console.error('Message notification error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
