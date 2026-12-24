"use client";

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

const BUNDLES = [
  {
    id: 'owyhee-adventure',
    badge: 'Save $135 • Most Popular',
    title: 'Owyhee Trail UTV + Car Hauler Weekend Pack',
    items: '4-Seat RZR / Maverick UTV + Tandem Car Hauler Trailer + Tie-Down Straps',
    dailyTotal: 675,
    weekendPrice: 540,
    image: '/images/polaris-rzr.png',
    href: '/search?category=offroad',
  },
  {
    id: 'lucky-peak-lake',
    badge: 'Save $110 • Lake Day Ready',
    title: 'Lucky Peak & Lake Lowell Watersports Bundle',
    items: '3-Seater Jet Ski / PWC + 2 Inflatable Paddleboards + Vests & Dry Bag',
    dailyTotal: 590,
    weekendPrice: 480,
    image: '/images/seadoo-gtx.png',
    href: '/search?category=water',
  },
  {
    id: 'cinema-backyard',
    badge: 'Save $65 • Family Event Kit',
    title: 'Outdoor Backyard Cinema & Event Weekend Kit',
    items: '4K Projector & 120" Screen + Quiet Inverter Power Pack + Pro Audio',
    dailyTotal: 260,
    weekendPrice: 195,
    image: '/images/housing-hero.png',
    href: '/search?category=tools',
  },
  {
    id: 'diy-project-pack',
    badge: 'Save $85 • Homeowner Favorite',
    title: 'Weekend DIY Dump Trailer + Pro Tool Bundle',
    items: 'Hydraulic Dump Trailer + DeWalt 20V Cordless Combo & Heavy Duty Ramps',
    dailyTotal: 365,
    weekendPrice: 280,
    image: '/images/dump-trailer.png',
    href: '/search?category=trailers',
  },
];

const FINDER_GOALS = [
  { id: 'offroad', title: 'Hit Owyhee / Idaho Trails', sub: 'UTVs, dirt bikes & haulers' },
  { id: 'water', title: 'Lake Lowell / Lucky Peak Day', sub: 'Boats, jet skis & paddleboards' },
  { id: 'trailers', title: 'Haul Vehicles, Junk or Loads', sub: 'Dump, enclosed & flatbed trailers' },
  { id: 'tools', title: 'Knock Out a Home / Event Project', sub: 'Pro tools, cleaners & event gear' },
];

const FINDER_CITIES = ['Boise, ID', 'Meridian, ID', 'Nampa, ID', 'Eagle, ID'];

export default function WeekendBundles() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [goalCat, setGoalCat] = useState('offroad');
  const [pickupCity, setPickupCity] = useState('Meridian, ID');
  const [tripLength, setTripLength] = useState('Fri–Sun Weekend (Save up to 20%)');
  const [contactEmail, setContactEmail] = useState('');
  const [submittedConcierge, setSubmittedConcierge] = useState(false);

  const launchMatchedSearch = () => {
    const cityShort = pickupCity.split(',')[0];
    router.push(`/search?category=${encodeURIComponent(goalCat)}&location=${encodeURIComponent(cityShort)}`);
  };

  return (
    <>
      <section className="bundles-section" aria-labelledby="bundles-heading">
        <div className="container">
          <div className="bundles-header">
            <span className="bundles-eyebrow">Curated Treasure Valley Packages</span>
            <h2 id="bundles-heading" className="section-title">
              Weekend Bundle Deals — Daily vs. Weekend Savings
            </h2>
            <p className="bundles-sub">
              Book Friday morning through Sunday evening and save up to 25% compared to separate
              single-day rentals across Boise, Meridian, Nampa, and Eagle.
            </p>
          </div>

          <div className="bundles-grid">
            {BUNDLES.map((b) => {
              const saved = b.dailyTotal - b.weekendPrice;
              const pct = Math.round((saved / b.dailyTotal) * 100);
              return (
                <article key={b.id} className="bundle-card">
                  <div className="bundle-img-box">
                    <Image
                      src={b.image}
                      alt={b.title}
                      fill
                      sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 25vw"
                      style={{ objectFit: 'cover' }}
                    />
                    <span className="bundle-badge">{b.badge}</span>
                  </div>

                  <div className="bundle-body">
                    <h3>{b.title}</h3>
                    <p className="bundle-items">{b.items}</p>

                    <div className="price-compare">
                      <div>
                        <span className="daily-strike">3-Day Daily Rate: ${b.dailyTotal}</span>
                        <div className="weekend-rate">
                          <strong>${b.weekendPrice}</strong>
                          <span> / full weekend</span>
                        </div>
                      </div>
                      <span className="pct-pill">-{pct}%</span>
                    </div>

                    <Link href={b.href} className="btn btn-primary bundle-cta">
                      Explore Bundle Gear &rarr;
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3-Step Tap-Card Gear Matcher & Trip Intake */}
      <section className="finder-section" aria-labelledby="gear-finder-heading">
        <div className="container">
          <div className="finder-card">
            <div className="finder-progress-head">
              <span>Step {step} of 3</span>
              <span>
                {step === 1
                  ? 'Select Trip or Project Goal'
                  : step === 2
                  ? 'Treasure Valley Pickup & Duration'
                  : 'Browse Matches or Request Custom Bundle'}
              </span>
            </div>
            <div
              className="finder-track"
              role="progressbar"
              aria-valuenow={step}
              aria-valuemin={1}
              aria-valuemax={3}
              aria-label={`Gear finder step ${step} of 3`}
            >
              <div className="finder-fill" style={{ width: `${(step / 3) * 100}%` }} />
            </div>

            {step === 1 && (
              <div>
                <h2 id="gear-finder-heading" className="finder-title">
                  1. Find the Right Gear in 3 Quick Taps
                </h2>
                <div className="tap-grid" role="radiogroup" aria-label="Trip or project goal">
                  {FINDER_GOALS.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      role="radio"
                      aria-checked={goalCat === g.id}
                      onClick={() => {
                        setGoalCat(g.id);
                        setStep(2);
                      }}
                      className={`tap-card ${goalCat === g.id ? 'active' : ''}`}
                    >
                      <strong>{g.title}</strong>
                      <span>{g.sub}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {step === 2 && (
              <div>
                <h2 className="finder-title">2. Preferred Pickup Area &amp; Duration</h2>
                <div className="city-pills" role="radiogroup" aria-label="Treasure Valley pickup city">
                  {FINDER_CITIES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={pickupCity === c}
                      onClick={() => setPickupCity(c)}
                      className={`city-pill ${pickupCity === c ? 'active' : ''}`}
                    >
                      {c}
                    </button>
                  ))}
                </div>

                <div className="city-pills" style={{ marginTop: '0.75rem' }} role="radiogroup" aria-label="Rental duration">
                  {[
                    'Single Day Rental',
                    'Fri–Sun Weekend (Save up to 20%)',
                    'Full Week Adventure',
                  ].map((d) => (
                    <button
                      key={d}
                      type="button"
                      role="radio"
                      aria-checked={tripLength === d}
                      onClick={() => setTripLength(d)}
                      className={`city-pill ${tripLength === d ? 'active' : ''}`}
                    >
                      {d}
                    </button>
                  ))}
                </div>

                <div className="finder-actions">
                  <button type="button" onClick={() => setStep(1)} className="back-btn">
                    &larr; Back
                  </button>
                  <button type="button" onClick={() => setStep(3)} className="btn btn-primary">
                    See Matched Rentals &rarr;
                  </button>
                </div>
              </div>
            )}

            {step === 3 && (
              <div>
                <h2 className="finder-title">
                  3. Ready! Matched {goalCat.toUpperCase()} Rentals Near {pickupCity}
                </h2>
                <p className="finder-note">
                  Selected Plan: <strong>{tripLength}</strong> &bull; Verified local owners with
                  AdventureAssure Damage Protection available at checkout.
                </p>

                <div className="finder-actions" style={{ marginBottom: '1.25rem' }}>
                  <button type="button" onClick={() => setStep(2)} className="back-btn">
                    &larr; Edit
                  </button>
                  <button type="button" onClick={launchMatchedSearch} className="btn btn-primary">
                    View Available Gear Now &rarr;
                  </button>
                </div>

                {submittedConcierge ? (
                  <p className="concierge-ok" role="status">
                    Custom bundle alert saved! Our local Boise concierge team will email{' '}
                    <strong>{contactEmail}</strong> if matching weekend kits open up.
                  </p>
                ) : (
                  <form
                    className="concierge-row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (contactEmail.includes('@')) setSubmittedConcierge(true);
                    }}
                  >
                    <input
                      type="email"
                      required
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="Optional: enter email for custom weekend bundle alerts"
                      aria-label="Email for custom weekend bundle alerts"
                    />
                    <button type="submit" className="btn btn-secondary">
                      Notify Me
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      <style jsx>{`
        .bundles-section {
          padding: 4.5rem 0;
          background: #f8fafc;
          border-top: 1px solid #e2e8f0;
        }
        .bundles-header {
          text-align: center;
          max-width: 720px;
          margin: 0 auto 2.5rem;
        }
        .bundles-eyebrow {
          display: inline-block;
          background: #ecfdf5;
          color: #047857;
          font-size: 0.75rem;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.1em;
          padding: 0.35rem 0.9rem;
          border-radius: 999px;
          margin-bottom: 0.75rem;
        }
        .bundles-sub {
          color: #475569;
          font-size: 1rem;
          line-height: 1.6;
        }
        .bundles-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(255px, 1fr));
          gap: 1.5rem;
        }
        .bundle-card {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 18px;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          box-shadow: 0 6px 20px rgba(15, 23, 42, 0.05);
          transition: transform 0.2s ease, box-shadow 0.2s ease;
        }
        @media (prefers-reduced-motion: no-preference) {
          .bundle-card:hover {
            transform: translateY(-5px);
            box-shadow: 0 16px 32px rgba(15, 23, 42, 0.1);
          }
        }
        .bundle-img-box {
          position: relative;
          height: 190px;
          background: #0f172a;
        }
        .bundle-badge {
          position: absolute;
          top: 12px;
          left: 12px;
          background: #0f172a;
          color: #34d399;
          font-size: 0.72rem;
          font-weight: 800;
          padding: 0.3rem 0.7rem;
          border-radius: 999px;
        }
        .bundle-body {
          padding: 1.25rem;
          display: flex;
          flex-direction: column;
          flex: 1;
        }
        .bundle-body h3 {
          font-size: 1.05rem;
          font-weight: 800;
          color: #0f172a;
          margin: 0 0 0.45rem;
          line-height: 1.35;
        }
        .bundle-items {
          font-size: 0.85rem;
          color: #64748b;
          line-height: 1.45;
          margin-bottom: 1rem;
          flex: 1;
        }
        .price-compare {
          background: #f1f5f9;
          border-radius: 12px;
          padding: 0.75rem 0.9rem;
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 1rem;
        }
        .daily-strike {
          display: block;
          font-size: 0.76rem;
          color: #64748b;
          text-decoration: line-through;
        }
        .weekend-rate strong {
          font-size: 1.3rem;
          font-weight: 900;
          color: #0f172a;
        }
        .weekend-rate span {
          font-size: 0.8rem;
          color: #475569;
        }
        .pct-pill {
          background: #10b981;
          color: #ffffff;
          font-weight: 800;
          font-size: 0.78rem;
          padding: 0.25rem 0.6rem;
          border-radius: 999px;
        }
        .bundle-cta {
          width: 100%;
          text-align: center;
          justify-content: center;
        }
        .finder-section {
          padding: 3.5rem 0 4.5rem;
          background: #ffffff;
        }
        .finder-card {
          max-width: 860px;
          margin: 0 auto;
          background: #0f172a;
          color: #ffffff;
          border-radius: 22px;
          padding: 2rem;
          box-shadow: 0 18px 40px rgba(15, 23, 42, 0.16);
        }
        .finder-progress-head {
          display: flex;
          justify-content: space-between;
          font-size: 0.75rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.08em;
          color: #94a3b8;
          margin-bottom: 0.5rem;
        }
        .finder-track {
          height: 7px;
          background: #1e293b;
          border-radius: 999px;
          overflow: hidden;
          margin-bottom: 1.5rem;
        }
        .finder-fill {
          height: 100%;
          background: #10b981;
          transition: width 0.25s ease;
        }
        .finder-title {
          font-size: 1.4rem;
          font-weight: 800;
          margin-bottom: 1rem;
          color: #ffffff;
        }
        .tap-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
          gap: 0.75rem;
        }
        .tap-card {
          background: #1e293b;
          border: 2px solid #334155;
          border-radius: 14px;
          padding: 1rem;
          text-align: left;
          color: #ffffff;
          cursor: pointer;
          display: flex;
          flex-direction: column;
          gap: 0.3rem;
        }
        .tap-card.active,
        .tap-card:hover {
          border-color: #10b981;
          background: rgba(16, 185, 129, 0.15);
        }
        .tap-card span {
          font-size: 0.8rem;
          color: #cbd5e1;
        }
        .city-pills {
          display: flex;
          flex-wrap: wrap;
          gap: 0.55rem;
        }
        .city-pill {
          background: #1e293b;
          border: 1px solid #334155;
          color: #e2e8f0;
          padding: 0.55rem 1rem;
          border-radius: 999px;
          font-size: 0.85rem;
          font-weight: 700;
          cursor: pointer;
        }
        .city-pill.active {
          background: #10b981;
          border-color: #10b981;
          color: #0f172a;
        }
        .finder-actions {
          margin-top: 1.35rem;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 1rem;
          flex-wrap: wrap;
        }
        .back-btn {
          background: transparent;
          border: 1px solid #475569;
          color: #e2e8f0;
          padding: 0.65rem 1.15rem;
          border-radius: 10px;
          font-weight: 700;
          cursor: pointer;
        }
        .finder-note {
          color: #cbd5e1;
          font-size: 0.92rem;
          margin-bottom: 0.5rem;
        }
        .concierge-row {
          display: flex;
          gap: 0.6rem;
          flex-wrap: wrap;
          padding-top: 1rem;
          border-top: 1px solid #1e293b;
        }
        .concierge-row input {
          flex: 1;
          min-width: 220px;
          padding: 0.7rem 0.9rem;
          border-radius: 10px;
          border: 1px solid #334155;
          background: #1e293b;
          color: #ffffff;
        }
        .concierge-ok {
          color: #34d399;
          font-size: 0.88rem;
          font-weight: 600;
        }
      `}</style>
    </>
  );
}
