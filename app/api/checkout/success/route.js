import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { createClient } from '@/utils/supabase/server';
import { createAdminClient } from '@/utils/supabase/admin';
import { isStripePaused } from '@/utils/stripeMode';
import { dollarsToCents } from '@/utils/pricing';
import {
    authorizeMockSessionApproval,
    isMockSessionId,
    parseMockRentalId,
    verifyPaidCheckoutSession,
} from '@/utils/checkoutVerification';

function jsonError(message, status) {
    return NextResponse.json({ error: message }, { status });
}

async function approveRental(supabaseAdmin, rentalId, paymentIntentId) {
    const { data: currentRental } = await supabaseAdmin
        .from('rentals')
        .select('status')
        .eq('id', rentalId)
        .single();

    if (currentRental?.status === 'approved' || currentRental?.status === 'active') {
        return { alreadyUpdated: true };
    }

    const { error: updateError } = await supabaseAdmin
        .from('rentals')
        .update({
            status: 'approved',
            waiver_signed: true,
            contract_signed: true,
            stripe_payment_intent_id: paymentIntentId,
        })
        .eq('id', rentalId);

    if (updateError) {
        console.error('Database Update Error:', updateError);
        throw updateError;
    }

    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000';
    fetch(`${baseUrl}/api/send-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'status_change', bookingId: rentalId }),
    }).catch(err => console.error('Renter Email Failed:', err));

    fetch(`${baseUrl}/api/send-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'new_booking_confirmed', bookingId: rentalId }),
    }).catch(err => console.error('Owner Email Failed:', err));

    return { alreadyUpdated: false };
}

export async function POST(request) {
    try {
        const { sessionId } = await request.json();
        if (!sessionId || typeof sessionId !== 'string') {
            return jsonError('Session ID required', 400);
        }

        const supabase = await createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
            return jsonError('Unauthorized', 401);
        }

        const supabaseAdmin = createAdminClient();
        const stripePaused = isStripePaused();

        if (isMockSessionId(sessionId)) {
            const rentalId = parseMockRentalId(sessionId);
            const { data: rental } = rentalId
                ? await supabaseAdmin
                    .from('rentals')
                    .select('id, renter_id, status')
                    .eq('id', rentalId)
                    .maybeSingle()
                : { data: null };

            const mockAuth = authorizeMockSessionApproval({
                sessionId,
                stripePaused,
                user,
                rental,
            });

            if (!mockAuth.ok) {
                return jsonError(mockAuth.error, mockAuth.status);
            }

            const result = await approveRental(
                supabaseAdmin,
                mockAuth.rentalId,
                'mock_payment_intent_' + mockAuth.rentalId
            );

            return NextResponse.json({
                success: true,
                rentalId: mockAuth.rentalId,
                alreadyUpdated: result.alreadyUpdated,
            });
        }

        if (stripePaused || !process.env.STRIPE_SECRET_KEY) {
            return jsonError('Stripe Secret Key missing', 500);
        }

        const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
        const session = await stripe.checkout.sessions.retrieve(sessionId);

        const rentalId = session?.metadata?.rentalId;
        const { data: rental } = rentalId
            ? await supabaseAdmin
                .from('rentals')
                .select('id, renter_id, status, total_price')
                .eq('id', rentalId)
                .maybeSingle()
            : { data: null };

        const verification = verifyPaidCheckoutSession({
            session,
            user,
            rental,
            expectedAmountCents: rental ? dollarsToCents(rental.total_price) : null,
        });

        if (!verification.ok) {
            return jsonError(verification.error, verification.status);
        }

        const result = await approveRental(
            supabaseAdmin,
            verification.rentalId,
            session.payment_intent
        );

        return NextResponse.json({
            success: true,
            rentalId: verification.rentalId,
            alreadyUpdated: result.alreadyUpdated,
        });
    } catch (err) {
        console.error('Payment Verification Error:', err);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
