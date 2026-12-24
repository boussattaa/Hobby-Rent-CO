"use client";

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useEffect } from 'react';
import { createClient } from '@/utils/supabase/client';
import DeleteButton from '@/components/DeleteButton';
import ChatWindow from '@/components/ChatWindow';
import ReviewList from '@/components/ReviewList';
import AvailabilityCalendar from '@/components/AvailabilityCalendar';
import { trackEvent } from '@/utils/analytics';

// Mock database (legacy/demo items)
const ITEMS_DB = {
  // Dirt
  'd1': { name: 'KTM 450 SX-F', price: 150, image: '/images/dirt-hero.png', location: 'Moab, UT', description: 'Championship winning motocross bike. Perfect for the dunes or the track. Well maintained and ready to rip.' },
  'd2': { name: 'Polaris RZR XP', price: 350, image: '/images/dirt-hero.png', location: 'Sand Hollow, UT', description: 'The ultimate side-by-side experience. 4 seats, turbo charged, plenty of suspension travel.' },
  'd3': { name: 'Honda CRF250R', price: 120, image: '/images/dirt-hero.png', location: 'St. George, UT', description: 'Reliable and fun. Great for intermediate riders looking to explore the trails.' },
  'd4': { name: 'Can-Am Maverick', price: 400, image: '/images/dirt-hero.png', location: 'Dumont Dunes, CA', description: 'High performance beast. Conquer any dune with this machine.' },
  // Water
  'w1': { name: 'Sea-Doo GTX', price: 250, image: '/images/water-hero.png', location: 'Miami, FL', description: 'Luxury personal watercraft. Stable, fast, and comfortable for 3 riders.' },
  'w2': { name: 'MasterCraft NXT', price: 800, image: '/images/water-hero.png', location: 'Lake Powell, AZ', description: 'Premium wakeboard boat. Create the perfect wave for surfing or boarding.' },
  'w3': { name: 'Inflatable Paddleboard', price: 40, image: '/images/water-hero.png', location: 'Austin, TX', description: 'Portable fun. easy to carry and inflate. Includes paddle and pump.' },
  'w4': { name: 'Yamaha Waverunner', price: 220, image: '/images/water-hero.png', location: 'San Diego, CA', description: 'Reliable jet ski for cruising the bay or jumping waves.' },
  // Housing
  'h1': { name: 'DeWalt 20V Drill Set', price: 25, image: '/images/housing-hero.png', location: 'Seattle, WA', description: 'Complete drill and impact driver set. Batteries included.' },
  'h2': { name: 'Industrial Carpet Cleaner', price: 60, image: '/images/housing-hero.png', location: 'Portland, OR', description: 'Deep clean your carpets like a pro. Removes tough stains and odors.' },
  'h3': { name: 'Pressure Washer 3000PSI', price: 45, image: '/images/housing-hero.png', location: 'Vancouver, BC', description: 'Blast away dirt and grime from driveways, decks, and siding.' },
  'h4': { name: 'Tile Saw', price: 35, image: '/images/housing-hero.png', location: 'Surrey, BC', description: 'Precision cutting for ceramic and stone tiles. Water cooled blade.' },
};

export default function ItemClient({ id, initialItem, similarItems = [] }) {
  const router = useRouter();
  const supabase = createClient();

  // Use passed initialItem or fallback to Mock DB
  const [item, setItem] = useState(initialItem || ITEMS_DB[id] || null);
  const [itemsOwnerId, setItemsOwnerId] = useState(initialItem?.owner_id || null);
  const [currentUser, setCurrentUser] = useState(null);

  // Initialize loading state: false if we have an item, true otherwise
  const [loading, setLoading] = useState(!item);

  // Photo gallery state
  const [selectedImage, setSelectedImage] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const [blockedDates, setBlockedDates] = useState(new Set());
  const [availabilityError, setAvailabilityError] = useState('');
  const [isChatOpen, setIsChatOpen] = useState(false);

  const handleMessageOwner = () => {
    if (!currentUser) {
      router.push('/login');
      return;
    }
    setIsChatOpen(true);
  };

  // Date/Time state management
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('17:00');

  // Booking Mode State (Daily vs Hourly)
  const [bookingMode, setBookingMode] = useState('daily');
  const [includeProtection, setIncludeProtection] = useState(true);
  const [protectionTier, setProtectionTier] = useState('standard'); // 'standard' ($20) | 'premier' ($59)
  const [existingRentals, setExistingRentals] = useState([]);
  const [isRenterVerified, setIsRenterVerified] = useState(false);

  // Track listing viewed conversion event
  useEffect(() => {
    if (item?.name) {
      trackEvent('listing_viewed', {
        item_id: item.id || id,
        item_name: item.name,
        category: item.category,
        price: item.price
      });
    }
  }, [item?.id, item?.name]);

  useEffect(() => {
    const checkAuth = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      setCurrentUser(user);

      // Check if renter is verified
      if (user) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('is_verified')
          .eq('id', user.id)
          .single();
        setIsRenterVerified(!!profile?.is_verified);
      }
    };
    checkAuth();

    // If we already have the item from Server (initialItem) or Mock DB, don't fetch
    if (item) return;

    const fetchItem = async () => {
      setLoading(true);
      const { data, error } = await supabase
        .from('items')
        .select('*, profiles:owner_id(email)')
        .eq('id', id)
        .single();

      if (data) {
        setItem({
          ...data,
          price: Number(data.price || 0),
          hourly_rate: Number(data.hourly_rate || 0),
          weekend_price: data.weekend_price ? Number(data.weekend_price) : null,
          ownerEmail: data.profiles?.email
        });
        setItemsOwnerId(data.owner_id);

        // Set initial Booking Mode
        if (data.price_type === 'hourly') setBookingMode('hourly');
        else setBookingMode('daily');

        // Fetch Availability (Manual Blocks + Paid Rentals)
        const [availRes, rentalsRes] = await Promise.all([
          supabase
            .from('item_availability')
            .select('date')
            .eq('item_id', id),
          supabase
            .from('rentals')
            .select('start_date, end_date')
            .eq('item_id', id)
            .in('status', ['approved', 'active', 'completed'])
        ]);

        const blockedSet = new Set();

        // 1. Add Manual Blocks
        if (availRes.data) {
          availRes.data.forEach(r => blockedSet.add(r.date));
        }

        // 2. Add Rental Blocks (Approved/Paid only)
        if (rentalsRes.data) {
          rentalsRes.data.forEach(rental => {
            let current = new Date(rental.start_date);
            const end = new Date(rental.end_date);

            // Iterate through dates (naive UTC/Date handling safe for YYYY-MM-DD in JS if consistent)
            while (current <= end) {
              blockedSet.add(current.toISOString().split('T')[0]);
              current.setDate(current.getDate() + 1);
            }
          });
        }

        setBlockedDates(blockedSet);
      }
      if (error) console.error('Error fetching item:', error);
      setLoading(false);
    };

    fetchItem();
  }, [id, supabase, item]); // Check dependency on 'item' to prevent loop

  // Get all media (images + video)
  const getMedia = () => {
    if (!item) return [];

    const mediaList = [];

    // Main Image
    const mainImage = item.image_url || item.image || '/images/dirt-hero.png';
    mediaList.push({ type: 'image', url: mainImage });

    // Additional Images
    if (item.additional_images && Array.isArray(item.additional_images)) {
      item.additional_images.forEach(img => mediaList.push({ type: 'image', url: img }));
    }

    // Video
    if (item.video_url) {
      mediaList.push({ type: 'video', url: item.video_url });
    }

    return mediaList;
  };

  // Helper to generate time options
  const timeOptions = [];
  for (let i = 6; i <= 22; i++) {
    const hour = i < 10 ? `0${i}` : i;
    timeOptions.push(`${hour}:00`);
    timeOptions.push(`${hour}:30`);
  }

  const protectionFee = includeProtection ? (protectionTier === 'premier' ? 59 : 20) : 0;

  // Cost and Link Calculation
  const calculateSubtotal = () => {
    if (bookingMode === 'hourly') {
      if (!startDate || !startTime || !endTime) return ((item.hourly_rate || 0) * (item.min_duration || 4)) + 1;
      const start = new Date(`${startDate}T${startTime}`);
      let end = new Date(`${startDate}T${endTime}`);
      let hours = (end - start) / (1000 * 60 * 60);
      if (hours <= 0) hours = 0;
      return (hours * (item.hourly_rate || 0)) + 1;
    } else {
      if (!startDate || !endDate) return (item.price || 0) + 1;
      let s = new Date(startDate);
      const e = new Date(endDate);
      let diff = Math.ceil((e - s) / (1000 * 3600 * 24));
      if (diff <= 0) diff = 1;

      let est = 0;
      for (let i = 0; i < diff; i++) {
        let d = new Date(s);
        d.setDate(s.getDate() + i);
        let dow = d.getDay();
        if (item.weekend_price && (dow === 5 || dow === 6)) {
          est += item.weekend_price;
        } else {
          est += (item.price || 0);
        }
      }
      return est + 1;
    }
  };

  const calculateTotal = () => calculateSubtotal() + protectionFee;

  const getCheckoutLink = () => {
    if (!startDate || availabilityError) return '#';
    const planParam = includeProtection ? protectionTier : 'basic';
    if (bookingMode === 'hourly') {
      if (!startTime || !endTime) return '#';
      const s = new Date(`${startDate}T${startTime}`).toISOString();
      const e = new Date(`${startDate}T${endTime}`).toISOString();
      return `/checkout?itemId=${id}&start=${s}&end=${e}&type=hourly&plan=${planParam}`;
    } else {
      if (!endDate) return '#';
      return `/checkout?itemId=${id}&start=${startDate}&end=${endDate}&type=daily&plan=${planParam}`;
    }
  };

  const mediaItems = getMedia();
  const activeMedia = mediaItems[selectedImage] || mediaItems[0];

  // Get today's date string for min attribute
  const today = new Date().toISOString().split('T')[0];

  if (loading) {
    return (
      <div className="container" style={{ padding: '8rem 2rem', textAlign: 'center' }}>
        <h2>Loading gear...</h2>
      </div>
    );
  }

  if (!item) {
    return (
      <div className="container" style={{ padding: '8rem 2rem', textAlign: 'center' }}>
        <h1>Item not found</h1>
        <Link href="/" className="btn btn-primary" style={{ marginTop: '1rem' }}>Return Home</Link>
      </div>
    );
  }

  return (
    <div className="item-page">
      {/* Photo Gallery */}
      <div className="gallery-section">
        <div className="main-image-container" onClick={() => activeMedia.type === 'image' && setLightboxOpen(true)}>
          {activeMedia.type === 'video' ? (
            <video
              src={activeMedia.url}
              controls
              style={{ width: '100%', height: '100%', objectFit: 'contain', background: '#000' }}
            />
          ) : (
            <>
              <Image
                src={activeMedia.url}
                alt={item.name}
                fill
                style={{ objectFit: 'cover' }}
                priority
              />
              <div className="image-zoom-hint">
                <span>🔍 Tap to enlarge</span>
              </div>
            </>
          )}
        </div>

        {/* Thumbnail Strip */}
        {mediaItems.length > 1 && (
          <div className="thumbnail-strip">
            {mediaItems.map((media, index) => (
              <button
                key={index}
                className={`thumbnail ${selectedImage === index ? 'active' : ''}`}
                onClick={() => setSelectedImage(index)}
              >
                {media.type === 'video' ? (
                  <div style={{ width: '100%', height: '100%', background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontSize: '1.5rem' }}>
                    ▶
                  </div>
                ) : (
                  <Image src={media.url} alt={`${item.name} ${index + 1}`} fill style={{ objectFit: 'cover' }} />
                )}
              </button>
            ))}
          </div>
        )}

        {/* Image Counter */}
        <div className="image-counter">
          {selectedImage + 1} / {mediaItems.length}
        </div>
      </div>

      {/* Lightbox Modal */}
      {lightboxOpen && activeMedia.type === 'image' && (
        <div className="lightbox" onClick={() => setLightboxOpen(false)}>
          <button className="lightbox-close" onClick={() => setLightboxOpen(false)}>✕</button>
          <div className="lightbox-content" onClick={(e) => e.stopPropagation()}>
            <Image
              src={activeMedia.url}
              alt={item.name}
              fill
              style={{ objectFit: 'contain' }}
            />
          </div>
          {mediaItems.length > 1 && (
            <>
              <button
                className="lightbox-prev"
                onClick={(e) => { e.stopPropagation(); setSelectedImage(prev => prev === 0 ? mediaItems.length - 1 : prev - 1); }}
              >
                ‹
              </button>
              <button
                className="lightbox-next"
                onClick={(e) => { e.stopPropagation(); setSelectedImage(prev => prev === mediaItems.length - 1 ? 0 : prev + 1); }}
              >
                ›
              </button>
            </>
          )}
        </div>
      )}

      <div className="container item-content">
        <div className="content-wrapper">
          <div className="item-header">
            <div>
              <h1>{item.name}</h1>
              <p className="location">📍 {item.location}</p>
            </div>
            <div className="price-tag">
              {item.price_type === 'both' ? (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                  <div>
                    <span className="currency">$</span>
                    <span className="amount">{item.price}</span>
                    <span className="per">/day</span>
                  </div>
                  <div style={{ fontSize: '1rem', color: '#64748b' }}>
                    or <span style={{ fontWeight: 700, color: '#334155' }}>${item.hourly_rate}</span>/hr
                  </div>
                </div>
              ) : item.price_type === 'hourly' ? (
                <>
                  <span className="currency">$</span>
                  <span className="amount">{item.hourly_rate}</span>
                  <span className="per">/hour</span>
                  {item.min_duration && <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '4px' }}>Min. {item.min_duration} hrs</div>}
                </>
              ) : (
                <>
                  <span className="currency">$</span>
                  <span className="amount">{item.price}</span>
                  <span className="per">/day</span>
                  {item.weekend_price && <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '4px' }}>Weekend: ${item.weekend_price}</div>}
                </>
              )}
            </div>
          </div>

          <div className="grid-layout">
            <div className="details-column">
              <h3>Description</h3>
              <p className="description">{item.description}</p>

              <div className="features">
                <div className="feature-item">⭐ 4.9 Star Equipment</div>
                <div className="feature-item">✅ Verified Owner</div>
              </div>

              <ReviewList itemId={item.id} />



              {/* Owner/Admin Controls */}
              {currentUser && currentUser.id === item.owner_id && (
                <div className="admin-controls">
                  <h4>Admin Controls</h4>
                  <div className="controls-row">
                    <Link href={`/edit-listing/${item.id}`} className="btn-edit">✏️ Edit</Link>
                    <Link href={`/manage-availability/${item.id}`} className="btn-edit">📅 Calendar</Link>
                    <DeleteButton itemId={item.id} />
                  </div>
                </div>
              )}
            </div>

            <div className="booking-column">
              <div className="booking-card">
                <h3>{bookingMode === 'hourly' ? 'Reserve Time Slot' : 'Book this Item'}</h3>

                {item.price_type === 'both' && (
                  <div className="booking-tabs" style={{ display: 'flex', background: '#e2e8f0', borderRadius: '8px', padding: '4px', marginBottom: '1.5rem' }}>
                    <button
                      onClick={() => { setBookingMode('daily'); setAvailabilityError(''); }}
                      style={{ flex: 1, padding: '0.5rem', borderRadius: '6px', border: 'none', cursor: 'pointer', fontWeight: 600, background: bookingMode === 'daily' ? 'white' : 'transparent', color: bookingMode === 'daily' ? 'black' : '#64748b', boxShadow: bookingMode === 'daily' ? '0 2px 4px rgba(0,0,0,0.1)' : 'none' }}>
                      Daily (${item.price}/day)
                    </button>
                    <button
                      onClick={() => { setBookingMode('hourly'); setAvailabilityError(''); }}
                      style={{ flex: 1, padding: '0.5rem', borderRadius: '6px', border: 'none', cursor: 'pointer', fontWeight: 600, background: bookingMode === 'hourly' ? 'white' : 'transparent', color: bookingMode === 'hourly' ? 'black' : '#64748b', boxShadow: bookingMode === 'hourly' ? '0 2px 4px rgba(0,0,0,0.1)' : 'none' }}>
                      Hourly (${item.hourly_rate}/hr)
                    </button>
                  </div>
                )}

                {bookingMode === 'daily' && (
                  <div className="calendar-wrapper" style={{ marginBottom: '1.5rem' }}>
                    <AvailabilityCalendar
                      blockedDates={Array.from(blockedDates)}
                      onDateSelect={({ start, end }) => {
                        setStartDate(start);
                        setEndDate(end);

                        // Check if any date in the selected range is blocked/booked
                        let current = new Date(start);
                        const endObj = new Date(end);
                        let hasConflict = false;
                        while (current <= endObj) {
                          const dateStr = current.toISOString().split('T')[0];
                          if (blockedDates.has(dateStr)) {
                            hasConflict = true;
                            break;
                          }
                          current.setDate(current.getDate() + 1);
                        }

                        if (hasConflict) {
                          setAvailabilityError('Selected dates include days that are already booked or unavailable.');
                        } else {
                          setAvailabilityError('');
                        }
                      }}
                    />
                  </div>
                )}

                {bookingMode === 'hourly' && (
                  <div className="time-picker-mock">
                    {/* Minimum Duration Notice */}
                    <div style={{
                      background: '#fef3c7',
                      border: '1px solid #fcd34d',
                      borderRadius: '8px',
                      padding: '0.75rem',
                      marginBottom: '1rem',
                      fontSize: '0.9rem',
                      color: '#92400e',
                      textAlign: 'center'
                    }}>
                      ⏱️ <strong>{item.min_duration || 4} hour minimum</strong> required
                    </div>

                    <div className="form-group" style={{ marginBottom: '1rem' }}>
                      <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: 4 }}>Date</label>
                      <input
                        type="date"
                        min={today}
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        style={{ width: '100%', padding: '0.5rem', border: '1px solid #e2e8f0', borderRadius: '6px' }}
                      />
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
                      <div className="date-field">
                        <label>Start Time</label>
                        <select
                          value={startTime}
                          onChange={(e) => {
                            const newStartTime = e.target.value;
                            setStartTime(newStartTime);

                            // Auto-calculate minimum end time
                            if (newStartTime) {
                              const minDuration = item.min_duration || 4;
                              const [startHour, startMin] = newStartTime.split(':').map(Number);
                              let endHour = startHour + minDuration;

                              // Cap at 22:00 (10 PM)
                              if (endHour > 22) endHour = 22;

                              const newEndTime = `${endHour < 10 ? '0' : ''}${endHour}:${startMin === 0 ? '00' : '30'}`;
                              setEndTime(newEndTime);
                              setAvailabilityError('');
                            }
                          }}
                          style={{ width: '100%', padding: '0.5rem', border: '1px solid #e2e8f0', borderRadius: '6px' }}
                        >
                          <option value="">Select</option>
                          {timeOptions.filter(t => {
                            // Filter out times that wouldn't allow minimum duration
                            const [hour] = t.split(':').map(Number);
                            const minDuration = item.min_duration || 4;
                            return hour + minDuration <= 22; // Must end by 10 PM
                          }).map(t => <option key={t} value={t}>{t}</option>)}
                        </select>
                      </div>
                      <div className="date-field">
                        <label>End Time</label>
                        <select
                          value={endTime}
                          onChange={(e) => {
                            const newEndTime = e.target.value;
                            setEndTime(newEndTime);

                            // Validate minimum duration
                            if (startTime && newEndTime) {
                              const [startH, startM] = startTime.split(':').map(Number);
                              const [endH, endM] = newEndTime.split(':').map(Number);
                              const startMinutes = startH * 60 + startM;
                              const endMinutes = endH * 60 + endM;
                              const durationHours = (endMinutes - startMinutes) / 60;
                              const minDuration = item.min_duration || 4;

                              if (durationHours < minDuration) {
                                setAvailabilityError(`Minimum booking is ${minDuration} hours`);
                              } else if (endMinutes <= startMinutes) {
                                setAvailabilityError('End time must be after start time');
                              } else {
                                setAvailabilityError('');
                              }
                            }
                          }}
                          style={{ width: '100%', padding: '0.5rem', border: '1px solid #e2e8f0', borderRadius: '6px' }}
                        >
                          <option value="">Select</option>
                          {timeOptions.filter(t => {
                            if (!startTime) return true;
                            // Only show times that are after start time
                            const [startH, startM] = startTime.split(':').map(Number);
                            const [optH, optM] = t.split(':').map(Number);
                            const startMinutes = startH * 60 + startM;
                            const optMinutes = optH * 60 + optM;
                            const minDuration = item.min_duration || 4;
                            // Must be at least min_duration hours after start
                            return optMinutes >= startMinutes + (minDuration * 60);
                          }).map(t => <option key={t} value={t}>{t}</option>)}
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {availabilityError && <p style={{ color: '#ef4444', fontSize: '0.9rem', marginBottom: '1rem', fontWeight: 'bold' }}>{availabilityError}</p>}

                {/* High-Visibility Damage Protection Plan Toggle */}
                <div
                  style={{
                    background: includeProtection ? '#ecfdf5' : '#f8fafc',
                    border: includeProtection ? '2px solid #10b981' : '1px solid #cbd5e1',
                    borderRadius: '14px',
                    padding: '0.9rem',
                    marginBottom: '1rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                    <div>
                      <div style={{ fontSize: '0.88rem', fontWeight: 800, color: '#0f172a' }}>
                        🛡️ Damage Protection Plan
                      </div>
                      <div style={{ fontSize: '0.76rem', color: '#475569' }}>
                        {includeProtection
                          ? `Active (+$${protectionFee}) • Up to $3,000 accidental coverage`
                          : 'Off ($0) • Renter responsible for 100% of repair costs'}
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={includeProtection}
                      aria-label="Toggle Damage Protection Plan"
                      onClick={() => setIncludeProtection((prev) => !prev)}
                      style={{
                        width: '48px',
                        height: '28px',
                        borderRadius: '999px',
                        border: 'none',
                        background: includeProtection ? '#10b981' : '#cbd5e1',
                        position: 'relative',
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                    >
                      <span
                        style={{
                          position: 'absolute',
                          top: '3px',
                          left: includeProtection ? '23px' : '3px',
                          width: '22px',
                          height: '22px',
                          borderRadius: '50%',
                          background: '#ffffff',
                          transition: 'left 0.18s ease',
                          boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
                        }}
                      />
                    </button>
                  </div>

                  {includeProtection && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem', marginTop: '0.65rem' }}>
                      <button
                        type="button"
                        aria-pressed={protectionTier === 'standard'}
                        onClick={() => setProtectionTier('standard')}
                        style={{
                          padding: '0.4rem 0.5rem',
                          borderRadius: '8px',
                          border: protectionTier === 'standard' ? '1.5px solid #047857' : '1px solid #cbd5e1',
                          background: protectionTier === 'standard' ? '#ffffff' : 'transparent',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          color: '#0f172a',
                        }}
                      >
                        Standard (+$20)
                      </button>
                      <button
                        type="button"
                        aria-pressed={protectionTier === 'premier'}
                        onClick={() => setProtectionTier('premier')}
                        style={{
                          padding: '0.4rem 0.5rem',
                          borderRadius: '8px',
                          border: protectionTier === 'premier' ? '1.5px solid #047857' : '1px solid #cbd5e1',
                          background: protectionTier === 'premier' ? '#ffffff' : 'transparent',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          color: '#0f172a',
                        }}
                      >
                        Premier $0 Dep (+$59)
                      </button>
                    </div>
                  )}
                </div>

                <div className="summary-row">
                  <span>Rental + $1 Service Fee</span>
                  <span>${calculateSubtotal().toFixed(2)}</span>
                </div>
                <div className="summary-row" style={{ color: includeProtection ? '#047857' : '#64748b', fontWeight: 600 }}>
                  <span>Damage Protection ({includeProtection ? protectionTier : 'waived'})</span>
                  <span>+${protectionFee.toFixed(2)}</span>
                </div>
                <div className="summary-row total">
                  <span>Total (est)</span>
                  <span>${calculateTotal().toFixed(2)}</span>
                </div>

                <button
                  onClick={() => {
                    if (!currentUser) {
                      router.push('/login');
                      return;
                    }
                    if (!isRenterVerified) {
                      router.push('/verify?message=Please verify your identity before renting');
                      return;
                    }

                    // Redirect to Standardized Checkout Logic
                    const checkoutUrl = getCheckoutLink();
                    if (checkoutUrl && checkoutUrl !== '#') {
                      trackEvent('checkout_initiated', {
                        item_id: item.id || id,
                        item_name: item.name,
                        price: item.price,
                        booking_mode: bookingMode,
                        instant_book: item.instant_book || false
                      });
                      router.push(checkoutUrl);
                    }
                  }}
                  className="btn btn-primary full-width"
                  disabled={!startDate || availabilityError || (item.price_type === 'daily' && !endDate) || (item.price_type === 'hourly' && (!startTime || !endTime))}
                  style={{
                    textAlign: 'center',
                    opacity: (!startDate || availabilityError || (item.price_type === 'daily' && !endDate) || (item.price_type === 'hourly' && (!startTime || !endTime))) ? 0.5 : 1,
                    cursor: (!startDate || availabilityError || (item.price_type === 'daily' && !endDate) || (item.price_type === 'hourly' && (!startTime || !endTime))) ? 'not-allowed' : 'pointer'
                  }}
                >
                  {item.instant_book ? '⚡ Book Now' : 'Request to Rent'}
                </button>
                <button
                  onClick={handleMessageOwner}
                  className="btn btn-secondary full-width"
                  style={{ marginTop: '0.75rem', textAlign: 'center', justifyContent: 'center', display: 'flex', alignItems: 'center', gap: '8px' }}
                >
                  💬 Message {item.profiles?.first_name || 'Owner'}
                </button>
              </div>

              {/* Owner Profile Card (Moved to Sidebar) */}
              {item.profiles && (
                <div className="owner-card sidebar-card">
                  <h4>Meet the Owner</h4>
                  <Link href={`/user/${item.profiles.id}`} className="owner-info">
                    <div className="owner-avatar">
                      {(item.profiles.first_name?.[0] || 'O').toUpperCase()}
                    </div>
                    <div className="owner-details">
                      <span className="owner-name">
                        {item.profiles.first_name || 'Owner'}
                        {item.profiles.is_verified && <span className="verified-tick">✓</span>}
                      </span>
                      <span className="view-profile">View Profile →</span>
                    </div>
                  </Link>
                </div>
              )}
            </div>
          </div>

          {/* Similar Listings Collage - Moved here for mobile ordering */}
          {similarItems && similarItems.length > 0 && (
            <div className="similar-section">
              <h3>You Might Also Like</h3>
              <div className="similar-collage">
                {similarItems.map(sim => (
                  <Link href={`/item/${sim.id}`} key={sim.id} className="similar-card">
                    <div className="similar-image-box">
                      <Image
                        src={sim.image_url || '/images/dirt-hero.png'}
                        alt={sim.name}
                        fill
                        style={{ objectFit: 'cover' }}
                        sizes="(max-width: 768px) 100vw, 33vw"
                      />
                    </div>
                    <div className="similar-info">
                      <span className="sim-name">{sim.name}</span>
                      <span className="sim-price">${sim.price}/day</span>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <ChatWindow
        currentUser={currentUser}
        receiverId={itemsOwnerId}
        receiverName={item.profiles?.first_name || 'Owner'}
        receiverEmail={item.profiles?.email || item.ownerEmail}
        rentalId={null}
        isOpen={isChatOpen}
        onClose={() => setIsChatOpen(false)}
      />


      <style jsx>{`
        .item-page {
          min-height: 100vh;
          padding-top: 80px;
        }

        /* Gallery Section */
        .gallery-section {
          position: relative;
          background: #000;
        }

        .main-image-container {
          position: relative;
          height: 50vh;
          min-height: 300px;
          max-height: 500px;
          cursor: zoom-in;
        }

        .image-zoom-hint {
          position: absolute;
          bottom: 1rem;
          left: 50%;
          transform: translateX(-50%);
          background: rgba(0,0,0,0.7);
          color: white;
          padding: 0.5rem 1rem;
          border-radius: 50px;
          font-size: 0.85rem;
          opacity: 0.8;
        }

        .thumbnail-strip {
          display: flex;
          gap: 0.5rem;
          padding: 1rem;
          overflow-x: auto;
          background: #111;
        }

        .thumbnail {
          position: relative;
          width: 60px;
          height: 60px;
          border: 2px solid transparent;
          border-radius: 8px;
          overflow: hidden;
          cursor: pointer;
          flex-shrink: 0;
          padding: 0;
          background: none;
        }

        .thumbnail.active {
          border-color: var(--accent-color);
        }

        .image-counter {
          position: absolute;
          top: 1rem;
          right: 1rem;
          background: rgba(0,0,0,0.7);
          color: white;
          padding: 0.25rem 0.75rem;
          border-radius: 50px;
          font-size: 0.85rem;
          font-weight: 600;
        }

        /* Lightbox */
        .lightbox {
          position: fixed;
          inset: 0;
          background: rgba(0,0,0,0.95);
          z-index: 9999;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .lightbox-content {
          position: relative;
          width: 90vw;
          height: 80vh;
        }

        .lightbox-close {
          position: absolute;
          top: 1rem;
          right: 1rem;
          background: rgba(255,255,255,0.2);
          border: none;
          color: white;
          font-size: 1.5rem;
          width: 44px;
          height: 44px;
          border-radius: 50%;
          cursor: pointer;
          z-index: 10001;
        }

        .lightbox-prev,
        .lightbox-next {
          position: absolute;
          top: 50%;
          transform: translateY(-50%);
          background: rgba(255,255,255,0.2);
          border: none;
          color: white;
          font-size: 2.5rem;
          width: 60px;
          height: 60px;
          border-radius: 50%;
          cursor: pointer;
          z-index: 10001;
        }

        .lightbox-prev { left: 1rem; }
        .lightbox-next { right: 1rem; }

        .lightbox-prev:hover,
        .lightbox-next:hover,
        .lightbox-close:hover {
          background: rgba(255,255,255,0.3);
        }

        /* Content Section */
        .item-content {
          padding: 2rem 0 4rem;
        }

        .content-wrapper {
          padding: 2rem;
          border-radius: 16px;
          background: white;
          box-shadow: 0 4px 20px rgba(0,0,0,0.08);
        }

        .item-header {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          border-bottom: 1px solid var(--border-color);
          padding-bottom: 1.5rem;
          margin-bottom: 1.5rem;
          flex-wrap: wrap;
          gap: 1rem;
        }

        .item-header h1 {
          font-size: 1.75rem;
          margin-bottom: 0.25rem;
        }

        .location {
          color: var(--text-secondary);
          font-size: 1rem;
        }

        .price-tag {
          text-align: right;
        }
        .currency { font-size: 1.25rem; vertical-align: top; font-weight: 600; }
        .amount { font-size: 2.5rem; font-weight: 800; line-height: 1; letter-spacing: -2px; }
        .per { color: var(--text-secondary); font-size: 1rem; margin-left: 4px; }

        .grid-layout {
          display: grid;
          grid-template-columns: 1fr 350px;
          gap: 2rem;
        }

        .description {
          font-size: 1rem;
          line-height: 1.7;
          color: var(--text-secondary);
          margin-bottom: 1.5rem;
        }

        .features {
          display: flex;
          gap: 0.75rem;
          flex-wrap: wrap;
        }

        .feature-item {
          background: #f0f9ff;
          color: #0369a1;
          padding: 0.5rem 1rem;
          border-radius: 8px;
          font-weight: 600;
          font-size: 0.85rem;
        }

        .owner-card {
          margin-top: 2rem;
          padding: 1.5rem;
          background: #f8fafc;
          border-radius: 12px;
          border: 1px solid var(--border-color);
        }
        .owner-card h4 {
          margin: 0 0 1rem 0;
          font-size: 0.9rem;
          text-transform: uppercase;
          color: var(--text-secondary);
        }
        .owner-info {
          display: flex;
          align-items: center;
          gap: 1rem;
          text-decoration: none;
          color: inherit;
          transition: opacity 0.2s;
        }
        .owner-info:hover { opacity: 0.8; }
        .owner-avatar {
          width: 50px;
          height: 50px;
          border-radius: 50%;
          background: linear-gradient(135deg, #6366f1, #8b5cf6);
          display: flex;
          align-items: center;
          justify-content: center;
          color: white;
          font-size: 1.25rem;
          font-weight: 600;
        }
        .owner-details {
          display: flex;
          flex-direction: column;
        }
        .owner-name {
          font-weight: 600;
          font-size: 1.1rem;
          display: flex;
          align-items: center;
          gap: 0.5rem;
        }
        .verified-tick {
          color: #16a34a;
          background: #dcfce7;
          padding: 0.1rem 0.4rem;
          border-radius: 50%;
          font-size: 0.8rem;
        }
        .view-profile {
          font-size: 0.85rem;
          color: var(--text-secondary);
        }
        
        .admin-controls {
            margin-top: 2rem;
            padding-top: 1.5rem;
            border-top: 1px solid var(--border-color);
        }
        .admin-controls h4 { margin-bottom: 1rem; font-size: 0.9rem; text-transform: uppercase; color: var(--text-secondary); }
        .controls-row { display: flex; gap: 1rem; }
        .btn-edit {
            padding: 0.5rem 1rem;
            border: 1px solid var(--border-color);
            border-radius: 6px;
            text-decoration: none;
            color: var(--text-primary);
            font-weight: 600;
            font-size: 0.9rem;
            flex: 1;
            text-align: center;
        }
        .btn-edit:hover { background: #f5f5f5; }

        .booking-card {
          background: #f8fafc;
          padding: 1.5rem;
          border-radius: 16px;
          border: 1px solid var(--border-color);
          position: sticky;
          top: 100px;
        }

        .booking-card h3 {
          margin-bottom: 1.5rem;
        }

        .date-picker-mock {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 1rem;
          margin-bottom: 1.5rem;
        }
        
        .date-field label { display: block; font-size: 0.8rem; margin-bottom: 4px; font-weight: 600; }
        .date-field input { width: 100%; padding: 0.5rem; border: 1px solid var(--border-color); border-radius: 6px; }

        .summary-row {
          display: flex;
          justify-content: space-between;
          margin-bottom: 0.75rem;
          color: var(--text-secondary);
        }
        .summary-row.total {
          color: var(--text-primary);
          font-weight: 700;
          border-top: 1px solid var(--border-color);
          padding-top: 1rem;
          margin-top: 1rem;
          margin-bottom: 1.5rem;
          font-size: 1.1rem;
        }

        .full-width { width: 100%; }

        @media (max-width: 900px) {
          .grid-layout { grid-template-columns: 1fr; }
          
          .main-image-container {
            height: 40vh;
            min-height: 250px;
          }

          .booking-card {
            position: static;
          }

          .item-header h1 {
            font-size: 1.5rem;
          }

          .amount {
            font-size: 2rem;
          }

          .lightbox-prev,
          .lightbox-next {
            width: 44px;
            height: 44px;
            font-size: 1.5rem;
          }
        }

        /* Similar Listings Styles */
        .similar-section {
          margin-top: 3rem;
          padding-top: 2rem;
          border-top: 1px solid var(--border-color);
        }
        .similar-section h3 { font-size: 1.25rem; margin-bottom: 1.5rem; }
        
        .similar-collage {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
          gap: 1rem;
        }

        .similar-card {
          display: block;
          text-decoration: none;
          color: inherit;
          background: #f8fafc;
          border-radius: 12px;
          overflow: hidden;
          transition: transform 0.2s;
          border: 1px solid transparent;
        }
        .similar-card:hover {
          transform: translateY(-4px);
          border-color: var(--border-color);
          box-shadow: 0 4px 12px rgba(0,0,0,0.05);
        }

        .similar-image-box {
          position: relative;
          height: 140px;
          width: 100%;
        }
        .similar-info {
          padding: 0.75rem;
        }
        .sim-name {
          display: block;
          font-weight: 600;
          font-size: 0.95rem;
          margin-bottom: 0.25rem;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .sim-price {
          color: #10b981;
          font-weight: 700;
          font-size: 0.9rem;
        }

        .sidebar-card {
           margin-top: 1.5rem;
           background: white;
           border: 1px solid var(--border-color);
        }
      `}</style>
    </div >
  );
}
