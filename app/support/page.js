import { createAdminClient } from '@/utils/supabase/admin';
import SupportClient from './SupportClient';

export default async function SupportPage() {
    let admin = null;

    try {
        const adminClient = createAdminClient();
        const { data } = await adminClient
            .from('profiles')
            .select('id, first_name, email')
            .eq('is_admin', true)
            .limit(1)
            .maybeSingle();
        admin = data;
    } catch (error) {
        console.error('Unable to load support agent:', error);
    }

    return <SupportClient supportAgent={admin} />;
}
