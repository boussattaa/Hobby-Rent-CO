'use server';

import { createClient } from '@/utils/supabase/server';
import { revalidatePath } from 'next/cache';

async function requireAdmin() {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Unauthorized');

    const { data: profile } = await supabase
        .from('profiles')
        .select('is_admin')
        .eq('id', user.id)
        .single();

    if (!profile?.is_admin) throw new Error('Unauthorized');
    return supabase;
}

export async function verifyUser(userId) {
    const supabase = await requireAdmin();

    const { error } = await supabase
        .from('profiles')
        .update({
            id_verified_status: 'verified',
            is_verified: true
        })
        .eq('id', userId);

    if (error) throw new Error(error.message);

    revalidatePath('/admin');
    return { success: true };
}

export async function rejectUser(userId) {
    const supabase = await requireAdmin();

    const { error } = await supabase
        .from('profiles')
        .update({
            id_verified_status: 'rejected',
            is_verified: false
        })
        .eq('id', userId);

    if (error) throw new Error(error.message);

    revalidatePath('/admin');
    return { success: true };
}
