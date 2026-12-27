import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    calculateRentalPricing,
    dollarsToCents,
    getProtectionFee,
} from '../../utils/pricing.js';

describe('server-side pricing calculation', () => {
    const dailyItem = {
        name: 'Kayak',
        price: 50,
        weekend_price: 70,
        price_type: 'daily',
        hourly_rate: null,
        min_duration: 4,
    };

    it('computes a weekday daily rental with service and protection fees', () => {
        // 2026-12-21 is a Monday, 2026-12-23 is a Wednesday: two charged days.
        const pricing = calculateRentalPricing({
            item: dailyItem,
            startDate: '2026-12-21',
            endDate: '2026-12-23',
            rentalType: 'daily',
            protectionPlan: 'standard',
        });

        assert.equal(pricing.duration, 2);
        assert.equal(pricing.subtotal, 100);
        assert.equal(pricing.serviceFee, 1);
        assert.equal(pricing.protectionFee, 20);
        assert.equal(pricing.totalPrice, 121);
        assert.equal(pricing.totalPriceCents, 12100);
    });

    it('uses weekend listing rates for Friday and Saturday', () => {
        // 2026-12-25 Friday through 2026-12-27 Sunday charges Fri + Sat.
        const pricing = calculateRentalPricing({
            item: dailyItem,
            startDate: '2026-12-25',
            endDate: '2026-12-27',
            rentalType: 'daily',
            protectionPlan: 'basic',
        });

        assert.equal(pricing.duration, 2);
        assert.equal(pricing.subtotal, 140);
        assert.equal(pricing.totalPrice, 141);
    });

    it('computes hourly rentals from the listing hourly rate', () => {
        const pricing = calculateRentalPricing({
            item: {
                name: 'Jet Ski',
                price: 200,
                hourly_rate: 40,
                price_type: 'hourly',
                min_duration: 2,
            },
            startDate: '2026-12-26T10:00:00.000Z',
            endDate: '2026-12-26T13:00:00.000Z',
            rentalType: 'hourly',
            protectionPlan: 'premier',
        });

        assert.equal(pricing.duration, 3);
        assert.equal(pricing.subtotal, 120);
        assert.equal(pricing.protectionFee, 59);
        assert.equal(pricing.totalPrice, 180);
        assert.equal(pricing.subtotalCents, 12000);
    });

    it('rejects hourly bookings shorter than the listing minimum', () => {
        assert.throws(
            () => calculateRentalPricing({
                item: {
                    hourly_rate: 40,
                    price_type: 'hourly',
                    min_duration: 4,
                },
                startDate: '2026-12-26T10:00:00.000Z',
                endDate: '2026-12-26T12:00:00.000Z',
                rentalType: 'hourly',
                protectionPlan: 'basic',
            }),
            /Minimum rental duration is 4 hours/
        );
    });

    it('ignores unknown protection plans', () => {
        assert.throws(() => getProtectionFee('gold'), /Invalid protection plan/);
    });

    it('converts dollars to integer cents', () => {
        assert.equal(dollarsToCents(10.1), 1010);
        assert.equal(dollarsToCents('19.99'), 1999);
    });
});
