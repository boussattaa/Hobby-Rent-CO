import { createClient } from '@/utils/supabase/server';
import { createAdminClient } from '@/utils/supabase/admin';
import { redirect } from 'next/navigation';
import AdminPaymentsClient from './AdminPaymentsClient';

export const dynamic = 'force-dynamic';

export default async function AdminPaymentsPage() {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
        redirect('/login');
    }

    const { data: profile } = await supabase
        .from('profiles')
        .select('is_admin')
        .eq('id', user.id)
        .single();

    if (!profile?.is_admin) {
        redirect('/');
    }

    const supabaseAdmin = createAdminClient();

    const { data: pendingPayouts, error } = await supabaseAdmin
        .from('rentals')
        .select(`
            *,
            items (name, owner_id, price)
        `)
        .eq('status', 'completed')
        .eq('paid_out', false)
        .order('end_date', { ascending: false });

    const { data: upcomingPayouts } = await supabaseAdmin
        .from('rentals')
        .select(`
            *,
            items (name, owner_id, price)
        `)
        .in('status', ['approved', 'active'])
        .order('end_date', { ascending: false });

    const { data: paidPayouts } = await supabaseAdmin
        .from('rentals')
        .select(`
            *,
            items (name, owner_id, price)
        `)
        .eq('paid_out', true)
        .order('end_date', { ascending: false })
        .limit(20);

    if (error) {
        return <div style={{ padding: '2rem', color: 'red' }}>Error loading payments: {error.message}</div>;
    }

    return (
        <AdminPaymentsClient
            pendingPayouts={pendingPayouts || []}
            upcomingPayouts={upcomingPayouts || []}
            paidPayouts={paidPayouts || []}
        />
    );
}
