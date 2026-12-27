export const SERVICE_FEE_DOLLARS = 1;

export const PROTECTION_FEES = {
    basic: 0,
    standard: 20,
    premier: 59,
};

const MS_PER_HOUR = 1000 * 60 * 60;
const MS_PER_DAY = 1000 * 60 * 60 * 24;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * @param {unknown} value
 * @returns {number}
 */
export function roundMoney(value) {
    const amount = Number(value);
    if (!Number.isFinite(amount)) {
        throw new Error('Amount must be a finite number');
    }
    return Math.round((amount + Number.EPSILON) * 100) / 100;
}

/**
 * Convert a dollar amount to integer Stripe cents.
 * @param {unknown} amountInDollars
 * @returns {number}
 */
export function dollarsToCents(amountInDollars) {
    const amount = Number(amountInDollars);
    if (!Number.isFinite(amount)) {
        throw new Error('Amount must be a finite number');
    }
    return Math.round(amount * 100);
}

/**
 * @param {unknown} plan
 * @returns {'basic' | 'standard' | 'premier'}
 */
export function normalizeProtectionPlan(plan) {
    if (plan == null || plan === '') return 'basic';
    if (plan === 'basic' || plan === 'standard' || plan === 'premier') return plan;
    throw new Error('Invalid protection plan');
}

/**
 * @param {unknown} plan
 * @returns {number}
 */
export function getProtectionFee(plan) {
    return PROTECTION_FEES[normalizeProtectionPlan(plan)];
}

/**
 * @param {string} value
 * @returns {Date | null}
 */
function parseDateOnlyUtc(value) {
    if (typeof value !== 'string' || !DATE_ONLY.test(value)) return null;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
        date.getUTCFullYear() !== year ||
        date.getUTCMonth() !== month - 1 ||
        date.getUTCDate() !== day
    ) {
        return null;
    }
    return date;
}

/**
 * @param {unknown} value
 * @returns {string | null}
 */
function toDateOnly(value) {
    if (typeof value !== 'string' || !value) return null;
    if (DATE_ONLY.test(value)) return value;
    if (value.includes('T')) return value.split('T')[0];
    return null;
}

/**
 * @param {{ price_type?: string | null }} item
 * @param {{ startDate?: string | null, endDate?: string | null, startTime?: string | null, endTime?: string | null, rentalType?: string | null }} input
 * @returns {'hourly' | 'daily'}
 */
export function inferRentalType(item, input = {}) {
    if (input.rentalType === 'hourly' || input.rentalType === 'daily') {
        return input.rentalType;
    }
    if (typeof input.startDate === 'string' && input.startDate.includes('T')) {
        return 'hourly';
    }
    if (item?.price_type === 'hourly') return 'hourly';
    if (item?.price_type === 'daily' || !item?.price_type) return 'daily';

    if (input.startTime && input.endTime) {
        const start = new Date(input.startTime);
        const end = new Date(input.endTime);
        if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())) {
            const hours = (end.getTime() - start.getTime()) / MS_PER_HOUR;
            const looksDaily =
                start.getUTCHours() === 0 &&
                start.getUTCMinutes() === 0 &&
                hours >= 23;
            if (!looksDaily) return 'hourly';
        }
    }

    return 'daily';
}

/**
 * @param {{ price?: unknown, weekend_price?: unknown }} item
 * @param {string} startDate
 * @param {string} endDate
 */
export function calculateDailySubtotal(item, startDate, endDate) {
    const startOnly = toDateOnly(startDate);
    const endOnly = toDateOnly(endDate);
    const start = startOnly ? parseDateOnlyUtc(startOnly) : null;
    const end = endOnly ? parseDateOnlyUtc(endOnly) : null;

    if (!start || !end) {
        throw new Error('Invalid rental dates');
    }
    if (end < start) {
        throw new Error('End date must be on or after start date');
    }

    let days = Math.round((end.getTime() - start.getTime()) / MS_PER_DAY);
    if (days === 0) days = 1;

    const dailyRate = Number(item?.price);
    if (!Number.isFinite(dailyRate) || dailyRate < 0) {
        throw new Error('Listing daily price is missing');
    }

    const weekendRateRaw = item?.weekend_price;
    const weekendRate =
        weekendRateRaw == null || weekendRateRaw === ''
            ? null
            : Number(weekendRateRaw);

    let subtotal = 0;
    for (let i = 0; i < days; i++) {
        const day = new Date(start);
        day.setUTCDate(start.getUTCDate() + i);
        const dow = day.getUTCDay();
        if (
            weekendRate != null &&
            Number.isFinite(weekendRate) &&
            weekendRate >= 0 &&
            (dow === 5 || dow === 6)
        ) {
            subtotal += weekendRate;
        } else {
            subtotal += dailyRate;
        }
    }

    return {
        duration: days,
        durationUnit: 'day',
        subtotal: roundMoney(subtotal),
    };
}

/**
 * @param {{ hourly_rate?: unknown, min_duration?: unknown }} item
 * @param {string} startDate
 * @param {string} endDate
 */
export function calculateHourlySubtotal(item, startDate, endDate) {
    const start = new Date(startDate);
    const end = new Date(endDate);

    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
        throw new Error('Invalid rental dates');
    }
    if (end <= start) {
        throw new Error('End time must be after start time');
    }

    const hours = (end.getTime() - start.getTime()) / MS_PER_HOUR;
    const minDuration = Number(item?.min_duration);
    if (Number.isFinite(minDuration) && minDuration > 0 && hours < minDuration) {
        throw new Error(`Minimum rental duration is ${minDuration} hours`);
    }

    const hourlyRate = Number(item?.hourly_rate);
    if (!Number.isFinite(hourlyRate) || hourlyRate < 0) {
        throw new Error('Listing hourly rate is missing');
    }

    return {
        duration: hours,
        durationUnit: 'hour',
        subtotal: roundMoney(hours * hourlyRate),
    };
}

/**
 * Compute rental totals from listing records and requested dates.
 * Client-supplied prices are ignored by callers; this is the source of truth.
 *
 * @param {{
 *   item: { price?: unknown, hourly_rate?: unknown, weekend_price?: unknown, price_type?: string | null, min_duration?: unknown },
 *   startDate?: string | null,
 *   endDate?: string | null,
 *   startTime?: string | null,
 *   endTime?: string | null,
 *   rentalType?: string | null,
 *   protectionPlan?: string | null,
 * }} params
 */
export function calculateRentalPricing(params) {
    const item = params?.item;
    if (!item) {
        throw new Error('Listing is required');
    }

    const startDate = params.startTime || params.startDate;
    const endDate = params.endTime || params.endDate;
    if (!startDate || !endDate) {
        throw new Error('Start and end dates are required');
    }

    const rentalType = inferRentalType(item, {
        startDate: params.startDate,
        endDate: params.endDate,
        startTime: params.startTime,
        endTime: params.endTime,
        rentalType: params.rentalType,
    });

    const durationResult =
        rentalType === 'hourly'
            ? calculateHourlySubtotal(item, String(startDate), String(endDate))
            : calculateDailySubtotal(item, String(params.startDate || startDate), String(params.endDate || endDate));

    const protectionPlan = normalizeProtectionPlan(params.protectionPlan);
    const protectionFee = getProtectionFee(protectionPlan);
    const serviceFee = SERVICE_FEE_DOLLARS;
    const subtotal = durationResult.subtotal;
    const totalPrice = roundMoney(subtotal + serviceFee + protectionFee);

    return {
        rentalType,
        duration: durationResult.duration,
        durationUnit: durationResult.durationUnit,
        subtotal,
        serviceFee,
        protectionPlan,
        protectionFee,
        totalPrice,
        subtotalCents: dollarsToCents(subtotal),
        serviceFeeCents: dollarsToCents(serviceFee),
        protectionFeeCents: dollarsToCents(protectionFee),
        totalPriceCents: dollarsToCents(totalPrice),
    };
}

/**
 * @param {{ name?: string | null }} item
 * @param {ReturnType<typeof calculateRentalPricing>} pricing
 */
export function buildCheckoutLineItems(item, pricing) {
    const durationLabel =
        pricing.durationUnit === 'hour'
            ? `${Number(pricing.duration).toFixed(1)} Hours`
            : `${pricing.duration} Day${pricing.duration === 1 ? '' : 's'}`;

    const lineItems = [
        {
            price_data: {
                currency: 'usd',
                product_data: {
                    name: `Rental: ${item?.name || 'Item'} (${durationLabel})`,
                },
                unit_amount: pricing.subtotalCents,
            },
            quantity: 1,
        },
        {
            price_data: {
                currency: 'usd',
                product_data: {
                    name: 'Service Fee',
                },
                unit_amount: pricing.serviceFeeCents,
            },
            quantity: 1,
        },
    ];

    if (pricing.protectionFeeCents > 0) {
        lineItems.push({
            price_data: {
                currency: 'usd',
                product_data: {
                    name: `Protection Plan (${pricing.protectionPlan})`,
                    description:
                        pricing.protectionPlan === 'premier'
                            ? '$0 Deductible, $1,500 max out of pocket'
                            : 'Standard Protection Plan',
                },
                unit_amount: pricing.protectionFeeCents,
            },
            quantity: 1,
        });
    }

    return lineItems;
}
