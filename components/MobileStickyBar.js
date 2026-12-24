"use client";

import Link from 'next/link';

export default function MobileStickyBar() {
  return (
    <nav className="hr-mobile-sticky" aria-label="Quick mobile actions">
      <div className="hr-mobile-inner">
        <a
          href="tel:+12089654285"
          aria-label="Call Now at (208) 965-4285"
          className="hr-call-btn"
        >
          <span className="hr-btn-col">
            <span className="hr-btn-main">Call Now</span>
            <span className="hr-btn-sub">(208) 965-4285</span>
          </span>
        </a>
        <Link href="/search" className="hr-cta-btn">
          <span>Browse Rentals</span>
        </Link>
      </div>

      <style jsx>{`
        .hr-mobile-sticky {
          position: fixed;
          left: 0;
          right: 0;
          bottom: 0;
          z-index: 950;
          background: rgba(15, 23, 42, 0.96);
          backdrop-filter: blur(12px);
          border-top: 1px solid rgba(255, 255, 255, 0.12);
          padding: 0.6rem 0.75rem calc(0.65rem + env(safe-area-inset-bottom, 0px));
          box-shadow: 0 -8px 24px rgba(0, 0, 0, 0.25);
        }

        .hr-mobile-inner {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 0.6rem;
          max-width: 460px;
          margin: 0 auto;
        }

        .hr-call-btn,
        .hr-cta-btn {
          min-height: 48px;
          border-radius: 12px;
          display: flex;
          align-items: center;
          justify-content: center;
          text-decoration: none;
          font-weight: 800;
          padding: 0.5rem 0.75rem;
        }

        .hr-call-btn {
          background: #ffffff;
          color: #0f172a;
        }

        .hr-btn-col {
          display: flex;
          flex-direction: column;
          align-items: center;
          line-height: 1.15;
        }

        .hr-btn-main {
          font-size: 0.82rem;
          font-weight: 800;
        }

        .hr-btn-sub {
          font-size: 0.7rem;
          font-weight: 600;
          color: #475569;
        }

        .hr-cta-btn {
          background: var(--accent-color, #10b981);
          color: #ffffff;
          font-size: 0.88rem;
          box-shadow: 0 4px 14px rgba(16, 185, 129, 0.3);
        }

        @media (min-width: 768px) {
          .hr-mobile-sticky {
            display: none;
          }
        }
      `}</style>
    </nav>
  );
}
