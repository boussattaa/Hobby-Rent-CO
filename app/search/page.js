"use client";

import { Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, useEffect, useRef, useMemo } from 'react';
import { createClient } from '@/utils/supabase/client';
import ListingCard from '@/components/ListingCard';
import SearchSidebar from '@/components/SearchSidebar';
import MapView from '@/components/MapView';
import SearchFilters from '@/components/SearchFilters';
import { geocodeLocation } from '@/utils/geocoding';
import { trackEvent } from '@/utils/analytics';

function SearchContent() {
    const searchParams = useSearchParams();
    const router = useRouter();
    const query = searchParams.get('q') || '';

    // Filters from URL
    const location = searchParams.get('location') || '';
    const category = searchParams.get('category') || '';
    const subcats = searchParams.get('subcat')?.split(',') || [];
    const maxPrice = searchParams.get('max_price') || '';

    // Direct Coords
    const latParam = searchParams.get('lat');
    const lngParam = searchParams.get('lng');

    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const supabase = useMemo(() => createClient(), []);

    // Mobile search state
    const [mobileQuery, setMobileQuery] = useState(query);
    const [mobileLocation, setMobileLocation] = useState(location);
    const [mobileCategory, setMobileCategory] = useState(category);
    const [mobileMaxPrice, setMobileMaxPrice] = useState(maxPrice);

    // Map Toggle State
    const [showMap, setShowMap] = useState(false);

    // Advanced Filters State
    const [instantBookOnly, setInstantBookOnly] = useState(false);
    const [verifiedOnly, setVerifiedOnly] = useState(false);
    const [tripStart, setTripStart] = useState('');
    const [tripEnd, setTripEnd] = useState('');

    const tripDays = useMemo(() => {
        if (!tripStart || !tripEnd) return 1;
        const diff = Math.ceil((new Date(tripEnd) - new Date(tripStart)) / (1000 * 3600 * 24));
        return diff > 0 ? diff : 1;
    }, [tripStart, tripEnd]);

    const applyQuickWeekend = () => {
        const now = new Date();
        const day = now.getDay();
        const daysToFri = (5 - day + 7) % 7;
        const fri = new Date(now);
        fri.setDate(now.getDate() + daysToFri);
        const sun = new Date(fri);
        sun.setDate(fri.getDate() + 2);
        setTripStart(fri.toISOString().split('T')[0]);
        setTripEnd(sun.toISOString().split('T')[0]);
    };

    const selectCategoryChip = (catVal) => {
        setMobileCategory(catVal);
        const params = new URLSearchParams();
        if (mobileQuery || query) params.set('q', mobileQuery || query);
        if (mobileLocation || location) params.set('location', mobileLocation || location);
        if (catVal) params.set('category', catVal);
        if (mobileMaxPrice || maxPrice) params.set('max_price', mobileMaxPrice || maxPrice);
        router.push(`/search?${params.toString()}`);
    };

    const categories = [
        { value: '', label: 'All Categories' },
        { value: 'offroad', label: '🏍️ Offroad' },
        { value: 'water', label: '🚤 Watersports' },
        { value: 'trailers', label: '🚛 Trailers' },
        { value: 'tools', label: '🔧 Tools' },
    ];

    const priceRanges = [
        { value: '', label: 'Any Price' },
        { value: '50', label: 'Under $50/day' },
        { value: '100', label: 'Under $100/day' },
        { value: '200', label: 'Under $200/day' },
        { value: '500', label: 'Under $500/day' },
    ];

    useEffect(() => {
        const fetchResults = async () => {
            setLoading(true);

            let queryBuilder = supabase.from('items').select('*');

            if (query) {
                queryBuilder = queryBuilder.or(`name.ilike.%${query}%,description.ilike.%${query}%`);
            }
            if (category === 'tools' || category === 'housing') {
                queryBuilder = queryBuilder.or('category.eq.tools,category.eq.housing');
            } else if (category === 'water' || category === 'watersports') {
                queryBuilder = queryBuilder.or('category.eq.water,category.eq.watersports');
            } else if (category) {
                queryBuilder = queryBuilder.eq('category', category);
            }
            if (subcats.length > 0) {
                queryBuilder = queryBuilder.in('subcategory', subcats);
            }
            if (maxPrice) {
                queryBuilder = queryBuilder.lte('price', maxPrice);
            }
            if (instantBookOnly) {
                queryBuilder = queryBuilder.eq('instant_book', true);
            }
            if (verifiedOnly) {
                // This requires a join filter which Supabase JS syntax makes tricky on one line
                // For now, we will filter in memory if needed, or assume we denormalized is_verified to items
                // Ideally: .filter('profiles.is_verified', 'eq', true)
                // Let's filter in memory after fetch for this prototype to avoid complex join syntax errors
            }

            // Location Filter with Geocoding or Direct Coords
            if (latParam && lngParam) {
                const lat = parseFloat(latParam);
                const lng = parseFloat(lngParam);
                const r = 0.7; // ~50 miles
                queryBuilder = queryBuilder
                    .gte('lat', lat - r)
                    .lte('lat', lat + r)
                    .gte('lng', lng - r)
                    .lte('lng', lng + r);
                console.log('Applying direct coordinate filter:', lat, lng);
            } else if (location) {
                console.log('Geocoding search location:', location);
                const coords = await geocodeLocation(location);

                if (coords) {
                    // Hybrid Search: Try Bounding Box first. If it misses legacy items, we might want text match too.
                    const r = 0.7;
                    const minLat = coords.lat - r;
                    const maxLat = coords.lat + r;
                    const minLng = coords.lng - r;
                    const maxLng = coords.lng + r;

                    const boxQuery = supabase.from('items').select('*')
                        .gte('lat', minLat).lte('lat', maxLat)
                        .gte('lng', minLng).lte('lng', maxLng);

                    // Fuzzy Text Match: Use the extracted City/Town name instead of full string
                    // "Meridian, Idaho" (input) -> "Meridian" (extracted) -> matches "Meridian ID" (DB)
                    const city = coords.address?.city || coords.address?.town || coords.address?.village || coords.address?.county;
                    const searchTerm = city || location; // Fallback to full string if no city found

                    console.log(`Hybrid Search: Box vs Text ("${searchTerm}")`);

                    const textQuery = supabase.from('items').select('*')
                        .ilike('location', `%${searchTerm}%`);

                    // Apply other filters to both
    const applyFiltersToQuery = (qb) => {
                        if (query) qb = qb.or(`name.ilike.%${query}%,description.ilike.%${query}%`);
                        if (category === 'tools' || category === 'housing') {
                            qb = qb.or('category.eq.tools,category.eq.housing');
                        } else if (category === 'water' || category === 'watersports') {
                            qb = qb.or('category.eq.water,category.eq.watersports');
                        } else if (category) {
                            qb = qb.eq('category', category);
                        }
                        if (subcats.length > 0) qb = qb.in('subcategory', subcats);
                        if (maxPrice) qb = qb.lte('price', maxPrice);
                        if (instantBookOnly) qb = qb.eq('instant_book', true);
                        return qb;
                    };

                    const [boxRes, textRes] = await Promise.all([
                        applyFiltersToQuery(boxQuery),
                        applyFiltersToQuery(textQuery)
                    ]);

                    const combined = [...(boxRes.data || []), ...(textRes.data || [])];
                    // Remove duplicates
                    const unique = Array.from(new Map(combined.map(item => [item.id, item])).values());

                    setItems(unique);
                    setLoading(false);
                    return; // Exit early since we handled data setting

                } else {
                    // Fallback to text match if geocoding fails
                    queryBuilder = queryBuilder.ilike('location', `%${location}%`);
                    console.log('Geocoding failed, falling back to text match');
                }
            }

            const { data, error } = await queryBuilder;

            if (data) {
                setItems(data);
                trackEvent('search_performed', {
                    query: query || undefined,
                    location: location || undefined,
                    category: category || undefined,
                    results_count: data.length
                });
            } else if (error) {
                console.error('Search error:', error.message, error.details, error.hint);
            }

            setLoading(false);
        };

        fetchResults();
    }, [query, location, category, subcats.join(','), maxPrice, instantBookOnly, verifiedOnly, latParam, lngParam]);

    // Keep mobile filter inputs in sync with browser navigation (back/forward)
    useEffect(() => {
        setMobileQuery(query);
        setMobileLocation(location);
        setMobileCategory(category);
        setMobileMaxPrice(maxPrice);
    }, [query, location, category, maxPrice]);

    const applyFilters = () => {
        const params = new URLSearchParams();
        if (mobileQuery) params.set('q', mobileQuery);
        if (mobileLocation) params.set('location', mobileLocation);
        if (mobileCategory) params.set('category', mobileCategory);
        if (mobileMaxPrice) params.set('max_price', mobileMaxPrice);
        router.push(`/search?${params.toString()}`);
    };

    const handleMobileSearch = (e) => {
        e.preventDefault();
        applyFilters();
    };

    // Auto-apply filter when dropdowns change (but NOT on initial mount)
    const hasMounted = useRef(false);
    useEffect(() => {
        if (!hasMounted.current) {
            hasMounted.current = true;
            return;
        }
        if (mobileCategory !== category || mobileMaxPrice !== maxPrice) {
            const params = new URLSearchParams();
            if (mobileQuery || query) params.set('q', mobileQuery || query);
            if (mobileLocation || location) params.set('location', mobileLocation || location);
            if (mobileCategory) params.set('category', mobileCategory);
            if (mobileMaxPrice) params.set('max_price', mobileMaxPrice);
            router.push(`/search?${params.toString()}`);
        }
    }, [mobileCategory, mobileMaxPrice]);

    return (
        <div className="search-page">
            <div className="container">
                {/* Airbnb-Style Instant Date-Range Picker + Category Filter Chips */}
                <div
                    className="airbnb-bar"
                    style={{
                        background: '#ffffff',
                        border: '1px solid #e2e8f0',
                        borderRadius: '18px',
                        padding: '1rem 1.25rem',
                        marginBottom: '1.5rem',
                        boxShadow: '0 8px 24px rgba(15,23,42,0.05)',
                    }}
                >
                    <div
                        style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '0.85rem',
                            paddingBottom: '0.9rem',
                            borderBottom: '1px solid #f1f5f9',
                        }}
                    >
                        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.6rem' }}>
                            <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155' }}>
                                Pickup{' '}
                                <input
                                    type="date"
                                    value={tripStart}
                                    min={new Date().toISOString().split('T')[0]}
                                    onChange={(e) => {
                                        setTripStart(e.target.value);
                                        if (!tripEnd || e.target.value > tripEnd) setTripEnd(e.target.value);
                                    }}
                                    style={{
                                        marginLeft: '0.35rem',
                                        padding: '0.4rem 0.6rem',
                                        borderRadius: '10px',
                                        border: '1px solid #cbd5e1',
                                        fontWeight: 600,
                                    }}
                                />
                            </label>
                            <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155' }}>
                                Return{' '}
                                <input
                                    type="date"
                                    value={tripEnd}
                                    min={tripStart || new Date().toISOString().split('T')[0]}
                                    onChange={(e) => setTripEnd(e.target.value)}
                                    style={{
                                        marginLeft: '0.35rem',
                                        padding: '0.4rem 0.6rem',
                                        borderRadius: '10px',
                                        border: '1px solid #cbd5e1',
                                        fontWeight: 600,
                                    }}
                                />
                            </label>
                            <button
                                type="button"
                                onClick={applyQuickWeekend}
                                style={{
                                    padding: '0.42rem 0.85rem',
                                    borderRadius: '999px',
                                    border: '1px solid #10b981',
                                    background: '#ecfdf5',
                                    color: '#047857',
                                    fontSize: '0.78rem',
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                }}
                            >
                                ⚡ This Weekend (Fri–Sun)
                            </button>
                            {(tripStart || tripEnd) && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setTripStart('');
                                        setTripEnd('');
                                    }}
                                    style={{
                                        background: 'transparent',
                                        border: 'none',
                                        color: '#64748b',
                                        fontSize: '0.76rem',
                                        textDecoration: 'underline',
                                        cursor: 'pointer',
                                    }}
                                >
                                    Clear dates
                                </button>
                            )}
                        </div>

                        <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0f172a' }}>
                            {tripStart && tripEnd
                                ? `📅 ${tripDays}-Day Trip Pricing Active`
                                : 'Select dates to preview full trip pricing'}
                        </div>
                    </div>

                    <div
                        role="group"
                        aria-label="Category filter chips"
                        style={{
                            display: 'flex',
                            gap: '0.5rem',
                            overflowX: 'auto',
                            paddingTop: '0.85rem',
                        }}
                    >
                        {categories.map((cat) => {
                            const active = category === cat.value;
                            return (
                                <button
                                    key={cat.value || 'all'}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => selectCategoryChip(cat.value)}
                                    style={{
                                        flexShrink: 0,
                                        padding: '0.5rem 1rem',
                                        borderRadius: '999px',
                                        border: active ? '1.5px solid #0f172a' : '1px solid #cbd5e1',
                                        background: active ? '#0f172a' : '#f8fafc',
                                        color: active ? '#ffffff' : '#334155',
                                        fontSize: '0.84rem',
                                        fontWeight: 700,
                                        cursor: 'pointer',
                                    }}
                                >
                                    {cat.label}
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>

            <div className="container search-layout">
                {/* Mobile Search & Filters */}
                <div className="mobile-controls">
                    <form onSubmit={handleMobileSearch} className="mobile-search-row">
                        <input
                            type="text"
                            placeholder="Search gear..."
                            value={mobileQuery}
                            onChange={(e) => setMobileQuery(e.target.value)}
                            className="mobile-search-input"
                        />
                        <button type="submit" className="mobile-search-btn">🔍</button>
                    </form>

                    <div className="mobile-filter-row">
                        <select
                            value={mobileCategory}
                            onChange={(e) => setMobileCategory(e.target.value)}
                            className="filter-dropdown"
                        >
                            {categories.map(cat => (
                                <option key={cat.value} value={cat.value}>{cat.label}</option>
                            ))}
                        </select>

                        <select
                            value={mobileMaxPrice}
                            onChange={(e) => setMobileMaxPrice(e.target.value)}
                            className="filter-dropdown"
                        >
                            {priceRanges.map(range => (
                                <option key={range.value} value={range.value}>{range.label}</option>
                            ))}
                        </select>
                    </div>
                </div>

                {/* Desktop Sidebar */}
                <div className="sidebar-area">
                    <SearchSidebar />
                </div>

                {/* Results Area */}
                <div className="results-area">
                    <header className="search-header">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                            <div>
                                <h1>Search Results</h1>
                                <p>
                                    {loading ? 'Searching...' : `Found ${items.length} items`}
                                    {query && <span> for "<strong>{query}</strong>"</span>}
                                </p>
                            </div>
                            <button
                                className={`btn ${showMap ? 'btn-primary' : 'btn-secondary'}`}
                                onClick={() => setShowMap(!showMap)}
                            >
                                {showMap ? 'Show List' : 'Show Map 🗺️'}
                            </button>
                        </div>
                    </header>

                    <SearchFilters
                        currentFilters={{ instantBook: instantBookOnly, verifiedOwner: verifiedOnly }}
                        onFilterChange={(f) => {
                            setInstantBookOnly(f.instantBook);
                            setVerifiedOnly(f.verifiedOwner);
                            // Trigger re-fetch or re-filter here via dependencies
                        }}
                    />

                    {loading ? (
                        <div className="loading-state">
                            <div className="spinner"></div>
                            <p>Finding the best gear...</p>
                        </div>
                    ) : showMap ? (
                        <div style={{ height: '600px', marginBottom: '2rem' }}>
                            <MapView listings={items} />
                        </div>
                    ) : items.length > 0 ? (
                        <div className="search-grid">
                            {items.map(item => (
                                <ListingCard key={item.id} item={item} tripDays={tripDays} />
                            ))}
                        </div>
                    ) : (
                        <div className="no-results">
                            <h3>No results yet!</h3>
                            <p>
                                {query
                                    ? <span>Be the first to list a <strong>{query}</strong> and earn cash.</span>
                                    : "Be the first to list an item and earn cash."
                                }
                            </p>
                            <div className="cta-container">
                                <Link href="/list-your-gear" className="btn btn-primary">
                                    List Your Item
                                </Link>
                            </div>
                            <div className="categories-mini">
                                <span style={{ fontSize: '0.9rem', color: '#666', marginRight: '0.5rem' }}>Or browse:</span>
                                <Link href="/offroad" className="pill">Offroad</Link>
                                <Link href="/water" className="pill">Watersports</Link>
                                <Link href="/trailers" className="pill">Trailers</Link>
                                <Link href="/tools" className="pill">Tools</Link>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            <style jsx>{`
        .search-page {
            padding: 8rem 0 4rem;
            min-height: 100vh;
            background: #f8fafc;
        }

        .search-layout {
            display: grid;
            grid-template-columns: 300px 1fr;
            gap: 3rem;
        }

        .mobile-controls {
            display: none;
        }

        @media (max-width: 900px) {
            .search-page {
                padding: 6rem 0 4rem;
            }

            .search-layout {
                grid-template-columns: 1fr;
                gap: 1rem;
            }

            .sidebar-area {
                display: none;
            }

            .mobile-controls {
                display: flex;
                flex-direction: column;
                gap: 0.75rem;
                margin-bottom: 1rem;
            }

            .mobile-search-row {
                display: flex;
                gap: 0.5rem;
            }

            .mobile-search-input {
                flex: 1;
                padding: 0.75rem 1rem;
                border: 1px solid var(--border-color);
                border-radius: 8px;
                font-size: 1rem;
            }

            .mobile-search-btn {
                padding: 0.75rem 1rem;
                background: var(--accent-color);
                color: white;
                border: none;
                border-radius: 8px;
                font-size: 1.1rem;
                cursor: pointer;
            }

            .mobile-filter-row {
                display: flex;
                gap: 0.5rem;
            }

            .filter-dropdown {
                flex: 1;
                padding: 0.6rem 0.75rem;
                border: 1px solid var(--border-color);
                border-radius: 8px;
                font-size: 0.9rem;
                background: white;
                cursor: pointer;
                appearance: none;
                background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%23666' d='M6 8L1 3h10z'/%3E%3C/svg%3E");
                background-repeat: no-repeat;
                background-position: right 10px center;
                padding-right: 30px;
            }
        }

        .search-header {
            margin-bottom: 2rem;
        }
        .search-header h1 {
            font-size: 2rem;
            margin-bottom: 0.5rem;
        }
        .search-header p {
            color: var(--text-secondary);
        }

        .search-grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
            gap: 1.5rem;
        }

        .loading-state {
            text-align: center;
            padding: 4rem;
            color: var(--text-secondary);
        }

        .no-results {
            text-align: center;
            padding: 4rem;
            background: white;
            border-radius: 12px;
            border: 1px solid #eee;
        }

        .cta-container {
            margin: 2rem 0;
        }
        
        .categories-mini {
            display: flex;
            gap: 1rem;
            justify-content: center;
            margin-top: 1.5rem;
            flex-wrap: wrap;
        }
        .pill {
            background: #f0f0f0;
            padding: 0.5rem 1rem;
            border-radius: 20px;
            text-decoration: none;
            color: var(--text-primary);
            font-size: 0.9rem;
            transition: background 0.2s;
        }
        .pill:hover {
            background: #e0e0e0;
        }
      `}</style>
        </div>
    );
}

export default function SearchPage() {
    return (
        <Suspense fallback={<div style={{ padding: '8rem' }}>Loading Search...</div>}>
            <SearchContent />
        </Suspense>
    );
}
