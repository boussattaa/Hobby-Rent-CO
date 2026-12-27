import { NextResponse } from 'next/server';
import { sendEmail, messageNotificationHtml } from '@/utils/resend';
import { createClient } from '@/utils/supabase/server';
import { createAdminClient } from '@/utils/supabase/admin';

export async function POST(request) {
    try {
        const supabase = await createClient();
        const { data: { user } } = await supabase.auth.getUser();

        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { recipientId, senderName, itemName, messagePreview } = await request.json();

        if (!recipientId) {
            return NextResponse.json({ error: 'Recipient ID required' }, { status: 400 });
        }

        const adminClient = createAdminClient();
        const { data: recipient } = await adminClient
            .from('profiles')
            .select('email')
            .eq('id', recipientId)
            .single();

        if (!recipient?.email) {
            return NextResponse.json({ error: 'Recipient not found' }, { status: 404 });
        }

        const result = await sendEmail({
            to: recipient.email,
            subject: `New message from ${senderName} on HobbyRent`,
            html: messageNotificationHtml(senderName, itemName, messagePreview)
        });

        if (result.success) {
            return NextResponse.json({ success: true });
        } else {
            return NextResponse.json({ error: result.error }, { status: 500 });
        }
    } catch (error) {
        console.error('Message notification error:', error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
