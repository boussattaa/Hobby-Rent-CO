"use client";
import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';

export default function ListingCard({ item, tripDays = 1 }) {
    // Ensure numeric price
    const price = Number(item.price);
    const days = Math.max(1, Number(tripDays) || 1);
    const weekendDiscount = days >= 3 ? 0.12 : 0;
    const tripEst = Math.round(price * days * (1 - weekendDiscount));

    // Dynamic image source with fallback if URL fails to load
    const initialImage = item.image_url || item.image || '/images/hero-main.jpg';
    const [imgSrc, setImgSrc] = useState(initialImage);

    return (
        <Link href={`/item/${item.id}`} className="listing-card">
            <div className="card-image-wrapper">
                <Image
                    src={imgSrc}
                    alt={item.name}
                    fill
                    sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                    className="card-img"
                    style={{ objectFit: 'cover' }}
                    onError={() => setImgSrc('/images/hero-main.jpg')}
                />
                {item.instant_book && (
                    <div className="instant-badge">
                        <span>⚡ Instant Book</span>
                    </div>
                )}
                <div className="verified-pill">✓ ID-Verified</div>
            </div>
            <div className="card-details">
                <div className="card-header">
                    <h3 className="card-title">{item.name}</h3>
                    <span className="price">${price}<span className="unit">/day</span></span>
                </div>
                <p className="location">📍 {item.location || 'Meridian, ID'}</p>
                {days > 1 && (
                    <p className="trip-est">
                        {days}-day trip est: <strong>${tripEst}</strong>
                        {weekendDiscount > 0 ? ' (Weekend savings!)' : ''}
                    </p>
                )}
                <div className="card-footer">
                    <span className="btn btn-primary full-width" style={{ display: 'inline-flex', justifyContent: 'center' }}>
                        View &amp; Book
                    </span>
                </div>
            </div>

            <style jsx>{`
                .listing-card {
                    background: white;
                    border: 1px solid var(--border-color);
                    border-radius: 18px;
                    overflow: hidden;
                    text-decoration: none;
                    color: var(--text-primary);
                    transition: transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1), box-shadow 0.22s ease, border-color 0.22s ease;
                    display: flex;
                    flex-direction: column;
                    height: 100%;
                }
                @media (prefers-reduced-motion: no-preference) {
                    .listing-card:hover {
                        transform: translateY(-6px);
                        box-shadow: 0 18px 34px rgba(15, 23, 42, 0.11);
                        border-color: #10b981;
                    }
                    .listing-card:hover :global(.card-img) {
                        transform: scale(1.04);
                    }
                }
                :global(.card-img) {
                    transition: transform 0.35s ease;
                }

                .card-image-wrapper {
                    position: relative;
                    height: 205px;
                    background: #f0f0f0;
                    overflow: hidden;
                }

                .verified-pill {
                    position: absolute;
                    bottom: 10px;
                    right: 10px;
                    background: rgba(15, 23, 42, 0.82);
                    color: #e2e8f0;
                    font-size: 0.7rem;
                    font-weight: 700;
                    padding: 3px 8px;
                    border-radius: 999px;
                    z-index: 5;
                }

                .trip-est {
                    font-size: 0.82rem;
                    color: #047857;
                    background: #ecfdf5;
                    padding: 0.35rem 0.6rem;
                    border-radius: 8px;
                    margin: -0.75rem 0 1rem;
                }

                .instant-badge {
                    position: absolute;
                    top: 12px;
                    left: 12px;
                    background: white;
                    color: #10b981;
                    padding: 4px 10px;
                    border-radius: 20px;
                    font-size: 0.75rem;
                    font-weight: 800;
                    display: flex;
                    align-items: center;
                    gap: 4px;
                    box-shadow: 0 4px 10px rgba(0,0,0,0.1);
                    z-index: 5;
                }

                .card-details {
                    padding: 1.25rem;
                    display: flex;
                    flex-direction: column;
                    flex-grow: 1;
                }

                .card-header {
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-start;
                    margin-bottom: 0.5rem;
                }

                .card-title {
                    font-size: 1.1rem;
                    margin: 0;
                    font-weight: 700;
                    line-height: 1.4;
                    padding-right: 0.5rem;
                }

                .price {
                    font-weight: 800;
                    font-size: 1.1rem;
                    white-space: nowrap;
                }
                .unit {
                    font-size: 0.8rem;
                    color: var(--text-secondary);
                    font-weight: 500;
                }

                .location {
                    color: var(--text-secondary);
                    font-size: 0.9rem;
                    margin-bottom: 1.5rem;
                }

                .card-footer {
                    margin-top: auto;
                }

                .full-width {
                    width: 100%;
                }
            `}</style>
        </Link>
    );
}
