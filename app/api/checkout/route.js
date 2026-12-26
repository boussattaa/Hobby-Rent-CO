import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { createClient } from '@/utils/supabase/server';
import { isStripePaused } from '@/utils/stripeMode';
import {
    buildCheckoutLineItems,
    calculateRentalPricing,
    inferRentalType,
} from '@/utils/pricing';

const ITEM_PRICING_FIELDS = 'id, owner_id, name, price, hourly_rate, weekend_price, price_type, min_duration, instant_book';
function jsonError(message, status) {
    return NextResponse.json({ error: message }, { status });
}

function rentalDateFields(startDate, endDate, rentalType) {
    if (rentalType === 'hourly') {
        return {
            start_time: startDate,
            end_time: endDate,
            start_date: String(startDate).split('T')[0],
            end_date: String(endDate).split('T')[0],
        };
    }

    const startOnly = String(startDate).split('T')[0];
    const endOnly = String(endDate).split('T')[0];
    return {
        start_date: startOnly,
        end_date: endOnly,
        start_time: `${startOnly}T00:00:00Z`,
        end_time: `${endOnly}T23:59:59Z`,
    };
}

export async function POST(request) {
    const stripePaused = isStripePaused();
    const stripe = !stripePaused ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;

    try {
        const supabase = await createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
            return jsonError('Unauthorized', 401);
        }

        const body = await request.json();
        const {
            itemId,
            protectionPlan,
            startDate,
            endDate,
            rentalId,
            waiverSignature,
            requestOnly,
            rentalType,
        } = body || {};

        let rental;
        let item;
        let pricing;

        if (rentalId) {
            const { data: existingRental, error: fetchError } = await supabase
                .from('rentals')
                .select(`*, items(${ITEM_PRICING_FIELDS})`)
                .eq('id', rentalId)
                .single();

            if (fetchError || !existingRental) {
                return jsonError('Rental not found', 404);
            }
            if (existingRental.renter_id !== user.id) {
                return jsonError('Forbidden', 403);
            }
            item = existingRental.items;
            if (!item) {
                return jsonError('Listing not found', 404);
            }

            const canPayExisting =
                existingRental.status === 'awaiting_payment' ||
                (existingRental.status === 'pending' && item.instant_book);
            if (!requestOnly && !canPayExisting) {
                return jsonError('This rental is not awaiting payment', 400);
            }

            const selectedPlan = protectionPlan || existingRental.protection_plan_level || 'basic';
            pricing = calculateRentalPricing({
                item,
                startDate: existingRental.start_date,
                endDate: existingRental.end_date,
                startTime: existingRental.start_time,
                endTime: existingRental.end_time,
                rentalType: inferRentalType(item, {
                    startDate: existingRental.start_date,
                    endDate: existingRental.end_date,
                    startTime: existingRental.start_time,
                    endTime: existingRental.end_time,
                    rentalType,
                }),
                protectionPlan: selectedPlan,
            });

            const rentalUpdate = {
                protection_plan_level: pricing.protectionPlan,
                protection_fee: pricing.protectionFee,
                total_price: pricing.totalPrice,
            };

            if (waiverSignature) {
                rentalUpdate.waiver_signed = true;
                rentalUpdate.waiver_signature = waiverSignature;
                rentalUpdate.contract_signed = true;
            }

            const { error: updateError } = await supabase
                .from('rentals')
                .update(rentalUpdate)
                .eq('id', rentalId)
                .eq('renter_id', user.id);

            if (updateError) {
                throw new Error('Failed to update rental: ' + updateError.message);
            }

            rental = { ...existingRental, ...rentalUpdate };
        } else {
            if (!itemId) {
                return jsonError('Item ID is required', 400);
            }
            if (!startDate || !endDate) {
                return jsonError('Start and end dates are required', 400);
            }

            const { data: listing, error: itemError } = await supabase
                .from('items')
                .select(ITEM_PRICING_FIELDS)
                .eq('id', itemId)
                .single();

            if (itemError || !listing) {
                return jsonError('Item not found', 404);
            }
            if (listing.owner_id === user.id) {
                return jsonError('You cannot rent your own listing', 400);
            }

            item = listing;
            pricing = calculateRentalPricing({
                item,
                startDate,
                endDate,
                rentalType: rentalType || (String(startDate).includes('T') ? 'hourly' : 'daily'),
                protectionPlan,
            });

            const newRentalData = {
                item_id: itemId,
                item_name: item.name,
                renter_id: user.id,
                owner_id: item.owner_id,
                total_price: pricing.totalPrice,
                status: 'pending',
                waiver_signed: !!waiverSignature,
                waiver_signature: waiverSignature || null,
                contract_signed: !!waiverSignature,
                protection_plan_level: pricing.protectionPlan,
                protection_fee: pricing.protectionFee,
                ...rentalDateFields(startDate, endDate, pricing.rentalType),
            };

            const { data: newRental, error: rentalError } = await supabase
                .from('rentals')
                .insert(newRentalData)
                .select()
                .single();

            if (rentalError) {
                throw new Error('Failed to create rental: ' + rentalError.message);
            }
            rental = newRental;
        }

        const shouldCreateRequestOnly = Boolean(requestOnly) || (!rentalId && !item.instant_book);
        if (shouldCreateRequestOnly) {
            return NextResponse.json({ success: true, rentalId: rental.id });
        }

        let origin = request.headers.get('origin') || 'http://localhost:3000';
        if (process.env.STRIPE_SECRET_KEY && process.env.STRIPE_SECRET_KEY.startsWith('sk_live')) {
            origin = origin.replace('http://', 'https://');
        }

        if (stripePaused) {
            const successUrl = `${origin}/success?session_id=mock_session_${rental.id}`;
            return NextResponse.json({ url: successUrl });
        }

        const session = await stripe.checkout.sessions.create({
            payment_method_types: ['card'],
            line_items: buildCheckoutLineItems(item, pricing),
            mode: 'payment',
            metadata: {
                rentalId: rental.id,
                userId: user.id,
            },
            success_url: `${origin}/success?session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: item.id ? `${origin}/item/${item.id}` : `${origin}/rentals`,
        });

        return NextResponse.json({ url: session.url });
    } catch (err) {
        console.error(err);
        const message = err.message || 'Error creating checkout session';
        const status = /invalid|required|missing|must be|minimum/i.test(message) ? 400 : 500;
        return NextResponse.json({ error: message }, { status });
    }
}
