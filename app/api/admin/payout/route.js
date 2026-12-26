import { createClient } from '@/utils/supabase/server';
import { createAdminClient } from '@/utils/supabase/admin';
import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { isStripePaused } from '@/utils/stripeMode';
import { calculateOwnerPayout } from '@/utils/payout';

export async function POST(request) {
    const stripePaused = isStripePaused();
    const stripe = !stripePaused ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;

    try {
        const supabase = await createClient();

        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { data: profile } = await supabase
            .from('profiles')
            .select('is_admin')
            .eq('id', user.id)
            .single();

        if (!profile?.is_admin) {
            return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
        }

        const { rentalId } = await request.json();
        if (!rentalId) {
            return NextResponse.json({ error: 'Rental ID required' }, { status: 400 });
        }

        const supabaseAdmin = createAdminClient();

        const { data: rental, error: rentalError } = await supabaseAdmin
            .from('rentals')
            .select(`
                *,
                items (owner_id, name)
            `)
            .eq('id', rentalId)
            .single();

        if (rentalError || !rental) {
            return NextResponse.json({ error: 'Rental not found' }, { status: 404 });
        }

        if (rental.paid_out) {
            return NextResponse.json({ error: 'Already paid out' }, { status: 400 });
        }

        if (rental.status !== 'completed') {
            return NextResponse.json({ error: 'Rental must be completed before payout' }, { status: 400 });
        }

        const ownerId = rental.items?.owner_id || rental.owner_id;
        const { data: ownerProfile } = await supabaseAdmin
            .from('profiles')
            .select('stripe_account_id, email')
            .eq('id', ownerId)
            .single();

        if (!ownerProfile?.stripe_account_id) {
            return NextResponse.json({
                error: 'Owner has not connected Stripe. They need to complete onboarding at /earnings first.'
            }, { status: 400 });
        }

        const payout = calculateOwnerPayout(rental.total_price);
        if (payout.ownerPayoutCents <= 0) {
            return NextResponse.json({ error: 'Payout amount must be greater than zero' }, { status: 400 });
        }

        if (stripePaused) {
            await supabaseAdmin
                .from('rentals')
                .update({ paid_out: true })
                .eq('id', rentalId);

            return NextResponse.json({
                success: true,
                transferId: 'mock_transfer_' + rentalId,
                amount: payout.ownerPayoutDollars,
            });
        }

        const transfer = await stripe.transfers.create({
            amount: payout.ownerPayoutCents,
            currency: 'usd',
            destination: ownerProfile.stripe_account_id,
            metadata: {
                rental_id: rentalId,
                item_name: rental.items?.name || rental.item_name || '',
                owner_email: ownerProfile.email || '',
            },
        });

        await supabaseAdmin
            .from('rentals')
            .update({ paid_out: true })
            .eq('id', rentalId);

        return NextResponse.json({
            success: true,
            transferId: transfer.id,
            amount: payout.ownerPayoutDollars,
        });
    } catch (error) {
        console.error('Payout error:', error);
        return NextResponse.json({
            error: error.message || 'Payout failed'
        }, { status: 500 });
    }
}
