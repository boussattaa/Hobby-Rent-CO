import { NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';
import { authorizeWelcomeRequest } from '@/utils/emailSecurity';
import { sendWelcomeEmailForUser } from '@/utils/emailNotifications';

export async function POST(request) {
    try {
        const supabase = await createClient();
        const { data: { user }, error: authError } = await supabase.auth.getUser();

        const body = await request.json().catch(() => ({}));
        const authz = authorizeWelcomeRequest({
            user: authError ? null : user,
            requestedEmail: body?.email,
        });

        if (!authz.ok) {
            return NextResponse.json({ error: authz.error }, { status: authz.status });
        }

        const { data: profile } = await supabase
            .from('profiles')
            .select('first_name')
            .eq('id', user.id)
            .maybeSingle();

        const result = await sendWelcomeEmailForUser(
            user,
            profile?.first_name || user.user_metadata?.first_name
        );

        if (result.success) {
            return NextResponse.json({ success: true });
        }

        return NextResponse.json({ error: result.error }, { status: result.status || 500 });
    } catch (error) {
        console.error('Welcome email error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
