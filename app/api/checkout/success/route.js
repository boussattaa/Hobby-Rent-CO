import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { sendBookingStatusEmail } from '@/utils/emailNotifications';

export async function POST(request) {
    try {
        const { sessionId } = await request.json();
        const isStripePaused = !process.env.STRIPE_SECRET_KEY || process.env.STRIPE_SECRET_KEY.startsWith('sk_test_dummy');

        // Use Admin Client to bypass RLS for status update
        const supabaseAdmin = createAdminClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL,
            process.env.SUPABASE_SERVICE_ROLE_KEY,
            {
                auth: {
                    autoRefreshToken: false,
                    persistSession: false
                }
            }
        );

        if (sessionId && sessionId.startsWith('mock_session_')) {
            const rentalId = sessionId.replace('mock_session_', '');

            // 2. Update Rental Status if not already updated
            const { data: currentRental } = await supabaseAdmin
                .from('rentals')
                .select('status, renter_id')
                .eq('id', rentalId)
                .single();

            if (currentRental?.status === 'approved' || currentRental?.status === 'active') {
                return NextResponse.json({ success: true, rentalId, alreadyUpdated: true });
            }

            const { error: updateError } = await supabaseAdmin
                .from('rentals')
                .update({
                    status: 'approved',
                    waiver_signed: true,
                    contract_signed: true,
                    stripe_payment_intent_id: 'mock_payment_intent_' + rentalId
                })
                .eq('id', rentalId);

            if (updateError) {
                console.error("Database Update Error:", updateError);
                throw updateError;
            }

            console.log("Rental successfully approved via Stripe mock standby mode:", rentalId);

            sendBookingStatusEmail({
                bookingId: rentalId,
                type: 'status_change',
                actorUserId: currentRental?.renter_id,
            }).catch(err => console.error("Renter Email Failed:", err));

            sendBookingStatusEmail({
                bookingId: rentalId,
                type: 'new_booking_confirmed',
                actorUserId: currentRental?.renter_id,
            }).catch(err => console.error("Owner Email Failed:", err));

            return NextResponse.json({ success: true, rentalId });
        }

        if (!process.env.STRIPE_SECRET_KEY) {
            return NextResponse.json({ error: 'Stripe Secret Key missing' }, { status: 500 });
        }

        const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

        // 1. Verify Session
        const session = await stripe.checkout.sessions.retrieve(sessionId);
        console.log("Stripe Session Status:", session.payment_status, session.status);

        if (!session || (session.payment_status !== 'paid' && session.status !== 'complete')) {
            console.error("Payment not successful:", session.payment_status);
            return NextResponse.json({ error: `Payment not successful: ${session.payment_status}` }, { status: 400 });
        }

        const rentalId = session.metadata?.rentalId;
        if (!rentalId) {
            console.error("No rental ID in session metadata:", session.metadata);
            return NextResponse.json({ error: 'No rental ID in metadata' }, { status: 400 });
        }

        // 2. Update Rental Status if not already updated
        // First check current status to avoid redundant triggers
        const { data: currentRental } = await supabaseAdmin
            .from('rentals')
            .select('status, renter_id')
            .eq('id', rentalId)
            .single();

        if (currentRental?.status === 'approved' || currentRental?.status === 'active') {
            return NextResponse.json({ success: true, rentalId, alreadyUpdated: true });
        }

        const { error: updateError } = await supabaseAdmin
            .from('rentals')
            .update({
                status: 'approved',
                waiver_signed: true,
                contract_signed: true,
                stripe_payment_intent_id: session.payment_intent // Save for refunds
            })
            .eq('id', rentalId);

        if (updateError) {
            console.error("Database Update Error:", updateError);
            throw updateError;
        }

        console.log("Rental successfully updated to approved:", rentalId);

        sendBookingStatusEmail({
            bookingId: rentalId,
            type: 'status_change',
            actorUserId: currentRental?.renter_id,
        }).catch(err => console.error("Renter Email Failed:", err));

        sendBookingStatusEmail({
            bookingId: rentalId,
            type: 'new_booking_confirmed',
            actorUserId: currentRental?.renter_id,
        }).catch(err => console.error("Owner Email Failed:", err));

        return NextResponse.json({ success: true, rentalId });

    } catch (err) {
        console.error("Payment Verification Error:", err);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
