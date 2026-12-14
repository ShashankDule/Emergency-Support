import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  Crosshair,
  ExternalLink,
  Hospital,
  MapPin,
  Navigation,
  Phone,
  RefreshCw,
  Route as RouteIcon,
} from 'lucide-react';
import { HospitalPlace, LatLngLiteral, Patient } from '../types';

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
const DEFAULT_CENTER: LatLngLiteral = { lat: 21.1458, lng: 79.0882 };

type FacilityFilter = 'hospital' | 'pharmacy';

interface RouteStepInfo {
  instruction: string;
  distanceText: string;
}

interface ComputedRouteInfo {
  distanceMeters: number;
  durationMillis: number;
  steps: RouteStepInfo[];
}

interface EmergencyMapViewProps {
  activePatient?: Patient | null;
  initialSearchAddress?: string | null;
  onClearInitialAddress?: () => void;
}

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('429') ||
    msg.includes('OverQuotaMapError')
  );
}

function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  const km = meters / 1000;
  return `${km.toFixed(1)} km`;
}

function formatDuration(millis: number): string {
  const mins = Math.max(1, Math.round(millis / 60000));
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return `${hrs}h ${rem}m`;
}

const AddressAutocompleteBox: React.FC<{
  onLocationPicked: (loc: LatLngLiteral, label: string) => void;
}> = ({ onLocationPicked }) => {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const containerRef = useRef<HTMLDivElement>(null);
  const onPickedRef = useRef(onLocationPicked);

  useEffect(() => {
    onPickedRef.current = onLocationPicked;
  }, [onLocationPicked]);

  useEffect(() => {
    if (!placesLib || !containerRef.current) return;
    const autocomplete = new placesLib.PlaceAutocompleteElement();
    autocomplete.style.width = '100%';
    containerRef.current.innerHTML = '';
    containerRef.current.appendChild(autocomplete);

    const handleSelect = (e: Event) => {
      const ev = e as google.maps.places.PlacePredictionSelectEvent;
      if (!ev.placePrediction) return;
      const place = ev.placePrediction.toPlace();
      void place
        .fetchFields({
          fields: ['location', 'viewport', 'displayName', 'formattedAddress'],
        })
        .then(() => {
          if (place.location) {
            const loc = {
              lat: place.location.lat(),
              lng: place.location.lng(),
            };
            if (map) {
              if (place.viewport) {
                map.fitBounds(place.viewport);
              } else {
                map.setCenter(loc);
                map.setZoom(13);
              }
            }
            onPickedRef.current(
              loc,
              place.formattedAddress || place.displayName || 'Selected location'
            );
          }
        })
        .catch((err: unknown) => {
          if (isQuotaError(err)) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          console.error('PlaceAutocomplete fetchFields failed:', err);
        });
    };

    autocomplete.addEventListener('gmp-select', handleSelect);
    return () => {
      autocomplete.removeEventListener('gmp-select', handleSelect);
      if (containerRef.current) {
        containerRef.current.innerHTML = '';
      }
    };
  }, [placesLib, map]);

  return (
    <div className="w-full min-h-[42px] bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div ref={containerRef} className="w-full" />
    </div>
  );
};

const RouteLayer: React.FC<{
  origin: LatLngLiteral;
  destination: LatLngLiteral | null;
  onRouteComputed: (info: ComputedRouteInfo | null, error: string | null, loading: boolean) => void;
}> = ({ origin, destination, onRouteComputed }) => {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{
    key: string;
    promise: ReturnType<typeof google.maps.routes.Route.computeRoutes>;
  } | null>(null);
  const callbackRef = useRef(onRouteComputed);

  useEffect(() => {
    callbackRef.current = onRouteComputed;
  }, [onRouteComputed]);

  const originKey = `${origin.lat.toFixed(5)},${origin.lng.toFixed(5)}`;
  const destKey = destination
    ? `${destination.lat.toFixed(5)},${destination.lng.toFixed(5)}`
    : '';

  useEffect(() => {
    if (!destKey || !destination) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;
      inFlightRef.current = null;
      callbackRef.current(null, null, false);
      return;
    }

    if (!routesLib || !map) return;

    const requestKey = `${originKey}->${destKey}`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    let activePromise: ReturnType<typeof google.maps.routes.Route.computeRoutes>;

    if (inFlightRef.current?.key === requestKey) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      activePromise = routesLib.Route.computeRoutes({
        origin: { lat: origin.lat, lng: origin.lng },
        destination: { lat: destination.lat, lng: destination.lng },
        travelMode: 'DRIVING' as google.maps.TravelModeString,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
      });
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    callbackRef.current(null, null, true);

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastFetchedKeyRef.current = requestKey;

        if (!routes || routes.length === 0) {
          callbackRef.current(null, 'No driving route available to this facility.', false);
          return;
        }

        const primaryRoute = routes[0];
        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((poly: google.maps.Polyline) => {
          poly.setOptions({
            strokeColor: '#dc2626',
            strokeWeight: 5,
            strokeOpacity: 0.9,
          });
          poly.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport, 60);
        }

        const firstLeg = primaryRoute.legs?.[0];
        const steps: RouteStepInfo[] = (firstLeg?.steps ?? [])
          .slice(0, 12)
          .map((step) => ({
            instruction: step.instructions || 'Continue along route',
            distanceText: step.distanceMeters ? formatDistance(step.distanceMeters) : '',
          }));

        callbackRef.current(
          {
            distanceMeters: primaryRoute.distanceMeters ?? 0,
            durationMillis: primaryRoute.durationMillis ?? 0,
            steps,
          },
          null,
          false
        );
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastFetchedKeyRef.current = requestKey;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        callbackRef.current(
          null,
          err instanceof Error ? err.message : 'Unable to compute route.',
          false
        );
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originKey, destKey, origin.lat, origin.lng, destination]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
};

const NearbyHospitalSearchEffect: React.FC<{
  center: LatLngLiteral;
  facilityFilter: FacilityFilter;
  searchTrigger: number;
  onResults: (places: HospitalPlace[], error: string | null, loading: boolean) => void;
}> = ({ center, facilityFilter, searchTrigger, onResults }) => {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const geometryLib = useMapsLibrary('geometry');
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{
    key: string;
    promise: Promise<{ places: google.maps.places.Place[] }>;
  } | null>(null);
  const callbackRef = useRef(onResults);

  useEffect(() => {
    callbackRef.current = onResults;
  }, [onResults]);

  const centerLat = Number(center.lat.toFixed(4));
  const centerLng = Number(center.lng.toFixed(4));

  useEffect(() => {
    if (!placesLib || !geometryLib) return;

    const requestKey = `${centerLat},${centerLng}:${facilityFilter}:${searchTrigger}`;
    if (lastFetchedKeyRef.current === requestKey) return;

    let cancelled = false;
    let activePromise: Promise<{ places: google.maps.places.Place[] }>;

    if (inFlightRef.current?.key === requestKey) {
      activePromise = inFlightRef.current.promise;
    } else {
      const originObj = { lat: centerLat, lng: centerLng };
      activePromise = placesLib.Place.searchNearby({
        fields: [
          'id',
          'displayName',
          'location',
          'formattedAddress',
          'nationalPhoneNumber',
          'regularOpeningHours',
          'businessStatus',
          'googleMapsURI',
        ],
        locationRestriction: {
          center: originObj,
          radius: 15000,
        },
        includedPrimaryTypes: [facilityFilter],
        maxResultCount: 10,
        rankPreference: placesLib.SearchNearbyRankPreference.DISTANCE,
        language: 'en',
        region: 'in',
      });
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    callbackRef.current([], null, true);

    activePromise
      .then(({ places }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastFetchedKeyRef.current = requestKey;

        const mapped: HospitalPlace[] = [];
        for (const place of places) {
          if (!place.location) continue;
          const loc = {
            lat: place.location.lat(),
            lng: place.location.lng(),
          };
          const dist = geometryLib.spherical.computeDistanceBetween(
            { lat: centerLat, lng: centerLng },
            loc
          );
          mapped.push({
            id: place.id,
            displayName: place.displayName || 'Medical Facility',
            formattedAddress: place.formattedAddress || 'Address unavailable',
            location: loc,
            nationalPhoneNumber: place.nationalPhoneNumber || undefined,
            openNow: null,
            businessStatus: place.businessStatus || undefined,
            googleMapsURI: place.googleMapsURI || undefined,
            distanceMeters: dist,
          });
        }

        mapped.sort((a, b) => (a.distanceMeters ?? 0) - (b.distanceMeters ?? 0));

        if (map && mapped.length > 0 && mapped[0]) {
          map.panTo({ lat: centerLat, lng: centerLng });
        }

        callbackRef.current(mapped, null, false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastFetchedKeyRef.current = requestKey;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        callbackRef.current(
          [],
          err instanceof Error ? err.message : 'Unable to locate nearby facilities.',
          false
        );
      });

    return () => {
      cancelled = true;
    };
  }, [placesLib, geometryLib, map, centerLat, centerLng, facilityFilter, searchTrigger]);

  return null;
};

const PatientAddressResolver: React.FC<{
  addressQuery: string | null;
  onResolved: (loc: LatLngLiteral, formatted: string) => void;
  onError: (msg: string) => void;
}> = ({ addressQuery, onResolved, onError }) => {
  const placesLib = useMapsLibrary('places');
  const map = useMap();
  const lastResolvedRef = useRef<string | null>(null);
  const onResolvedRef = useRef(onResolved);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onResolvedRef.current = onResolved;
    onErrorRef.current = onError;
  }, [onResolved, onError]);

  useEffect(() => {
    if (!addressQuery || !placesLib) return;
    if (lastResolvedRef.current === addressQuery) return;
    lastResolvedRef.current = addressQuery;

    let cancelled = false;
    void placesLib.Place.searchByText({
      textQuery: addressQuery,
      fields: ['location', 'formattedAddress', 'displayName'],
      maxResultCount: 1,
      language: 'en',
      region: 'in',
    })
      .then(({ places }) => {
        if (cancelled) return;
        const first = places?.[0];
        if (first?.location) {
          const loc = {
            lat: first.location.lat(),
            lng: first.location.lng(),
          };
          map?.panTo(loc);
          map?.setZoom(13);
          onResolvedRef.current(loc, first.formattedAddress || addressQuery);
        } else {
          onErrorRef.current('Could not locate coordinates for patient address.');
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onErrorRef.current('Unable to resolve patient address.');
      });

    return () => {
      cancelled = true;
    };
  }, [addressQuery, placesLib, map]);

  return null;
};

const EmergencyMapWorkspace: React.FC<EmergencyMapViewProps> = ({
  activePatient,
  initialSearchAddress,
  onClearInitialAddress,
}) => {
  const [origin, setOrigin] = useState<LatLngLiteral>(DEFAULT_CENTER);
  const [originLabel, setOriginLabel] = useState<string>('Nagpur, Maharashtra, India (Default)');
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'locating' | 'active' | 'denied'>('idle');
  const [liveTracking, setLiveTracking] = useState(false);
  const [facilityFilter, setFacilityFilter] = useState<FacilityFilter>('hospital');
  const [searchTrigger, setSearchTrigger] = useState(0);

  const [hospitals, setHospitals] = useState<HospitalPlace[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [selectedHospital, setSelectedHospital] = useState<HospitalPlace | null>(null);
  const [routeInfo, setRouteInfo] = useState<ComputedRouteInfo | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [pendingAddressQuery, setPendingAddressQuery] = useState<string | null>(
    initialSearchAddress ?? null
  );

  const [markerRef, infoMarker] = useAdvancedMarkerRef();
  const watchIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (initialSearchAddress) {
      setPendingAddressQuery(initialSearchAddress);
      onClearInitialAddress?.();
    }
  }, [initialSearchAddress, onClearInitialAddress]);

  const requestGpsPosition = useCallback(() => {
    if (!navigator.geolocation) {
      setGpsStatus('denied');
      setSearchError('Geolocation is not supported by this browser.');
      return;
    }
    setGpsStatus('locating');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        setOrigin(loc);
        setOriginLabel(
          `Current GPS (${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)})`
        );
        setGpsStatus('active');
        setSelectedHospital(null);
      },
      () => {
        setGpsStatus('denied');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
    );
  }, []);

  // Attempt one-shot GPS detection when opening Emergency view (unless patient address explicitly requested)
  useEffect(() => {
    if (!initialSearchAddress && navigator.geolocation) {
      requestGpsPosition();
    }
  }, [initialSearchAddress, requestGpsPosition]);

  // Optional live GPS watch toggle for active ambulance/car transport
  useEffect(() => {
    if (!liveTracking || !navigator.geolocation) {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setOrigin({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setGpsStatus('active');
      },
      () => {
        setLiveTracking(false);
      },
      { enableHighAccuracy: true, maximumAge: 5000 }
    );

    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [liveTracking]);

  const handleSearchResults = useCallback(
    (places: HospitalPlace[], error: string | null, loading: boolean) => {
      setSearchLoading(loading);
      setSearchError(error);
      if (!loading && !error) {
        setHospitals(places);
        if (places.length > 0 && !selectedHospital) {
          setSelectedHospital(places[0]);
        }
      }
    },
    [selectedHospital]
  );

  const handleRouteComputed = useCallback(
    (info: ComputedRouteInfo | null, error: string | null, loading: boolean) => {
      setRouteInfo(info);
      setRouteError(error);
      setRouteLoading(loading);
    },
    []
  );

  return (
    <div className="space-y-4">
      {/* Emergency Action Strip */}
      <div className="bg-red-50/80 border border-red-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900">
              Emergency Hospital Locator &amp; GPS Routing
            </h2>
          </div>
          <p className="text-xs text-slate-700">
            Nagpur, Maharashtra emergency response: Dial 112 (National Emergency) or 108 (Medical Ambulance) immediately for critical care. Location is only requested with your permission.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href="tel:112"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Phone className="w-3.5 h-3.5" />
            Call 112 (Emergency)
          </a>
          <a
            href="tel:108"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Phone className="w-3.5 h-3.5" />
            Call 108 (Ambulance)
          </a>
          {activePatient?.emergencyContactPhone && (
            <a
              href={`tel:${activePatient.emergencyContactPhone}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Phone className="w-3.5 h-3.5 text-teal-700" />
              Call {activePatient.emergencyContactName?.split(' ')[0] || 'Emergency Contact'}
            </a>
          )}
        </div>
      </div>

      {/* Location Controls & Facility Filter */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
        <div className="lg:col-span-5">
          <AddressAutocompleteBox
            onLocationPicked={(loc, label) => {
              setOrigin(loc);
              setOriginLabel(label);
              setSelectedHospital(null);
            }}
          />
        </div>

        <div className="lg:col-span-7 flex flex-wrap items-center gap-2 lg:justify-end">
          <button
            type="button"
            onClick={requestGpsPosition}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Crosshair className="w-3.5 h-3.5 text-teal-700" />
            {gpsStatus === 'locating' ? 'Locating GPS...' : 'Use My GPS'}
          </button>

          <button
            type="button"
            onClick={() => setLiveTracking((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              liveTracking
                ? 'bg-teal-50 border-teal-200 text-teal-800'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Navigation className="w-3.5 h-3.5" />
            {liveTracking ? 'Live GPS On' : 'Live Follow'}
          </button>

          {activePatient?.address && (
            <button
              type="button"
              onClick={() => setPendingAddressQuery(activePatient.address ?? null)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <MapPin className="w-3.5 h-3.5 text-teal-700" />
              Patient Home
            </button>
          )}

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setFacilityFilter('hospital');
                setSelectedHospital(null);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                facilityFilter === 'hospital'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Hospitals
            </button>
            <button
              type="button"
              onClick={() => {
                setFacilityFilter('pharmacy');
                setSelectedHospital(null);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                facilityFilter === 'pharmacy'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Pharmacies
            </button>
          </div>

          <button
            type="button"
            onClick={() => setSearchTrigger((n) => n + 1)}
            aria-label="Refresh nearby facilities"
            className="p-2 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            <RefreshCw className={`w-4 h-4 ${searchLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Origin Metadata Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 px-1">
        <span>
          Origin: <span className="font-medium text-slate-900">{originLabel}</span>
          <span className="mx-1.5" aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            {origin.lat.toFixed(4)}, {origin.lng.toFixed(4)}
          </span>
        </span>
        {gpsStatus === 'denied' && (
          <span className="text-amber-700 font-medium">
            GPS permission unavailable — search an address above to center the map.
          </span>
        )}
      </div>

      {/* Split Map & Hospital Directory */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left List + Route Steps */}
        <div className="lg:col-span-5 flex flex-col gap-4">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex-1 flex flex-col max-h-[600px]">
            <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-800">
                Nearest {facilityFilter === 'hospital' ? 'Hospitals & Emergency Centers' : 'Pharmacies'}
              </h3>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                {hospitals.length} found
              </span>
            </div>

            {searchError && (
              <div className="p-4 text-xs text-red-700 bg-red-50 border-b border-red-200">
                {searchError}
              </div>
            )}

            <div className="divide-y divide-slate-100 overflow-y-auto flex-1">
              {searchLoading ? (
                <div className="p-4 space-y-3 animate-pulse">
                  {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="h-16 bg-slate-100 rounded-lg" />
                  ))}
                </div>
              ) : hospitals.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  No facilities found within 15 km. Try searching another location.
                </div>
              ) : (
                hospitals.map((place, index) => {
                  const isSelected = selectedHospital?.id === place.id;
                  return (
                    <button
                      key={place.id}
                      type="button"
                      onClick={() => setSelectedHospital(place)}
                      className={`w-full text-left p-4 transition-colors space-y-1.5 ${
                        isSelected ? 'bg-teal-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            <span className="font-mono tabular-nums text-red-700 mr-1.5">
                              {index + 1}.
                            </span>
                            {place.displayName}
                          </p>
                          <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">
                            {place.formattedAddress}
                          </p>
                        </div>
                        {place.distanceMeters !== undefined && (
                          <span className="text-xs font-mono tabular-nums font-medium text-slate-700 whitespace-nowrap shrink-0">
                            {formatDistance(place.distanceMeters)}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 pt-1">
                        {place.nationalPhoneNumber && (
                          <span className="font-mono tabular-nums text-teal-800">
                            {place.nationalPhoneNumber}
                          </span>
                        )}
                        {place.businessStatus === 'OPERATIONAL' && (
                          <span>Operational</span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Active Route Details Card */}
          {selectedHospital && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-red-700">
                    <RouteIcon className="w-3.5 h-3.5 shrink-0" />
                    Selected Emergency Route
                  </div>
                  <h4 className="text-sm font-semibold text-slate-900 mt-1 truncate">
                    {selectedHospital.displayName}
                  </h4>
                </div>
                {routeInfo && (
                  <div className="text-right shrink-0">
                    <p className="text-sm font-semibold text-slate-900 font-mono tabular-nums">
                      {formatDuration(routeInfo.durationMillis)}
                    </p>
                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                      {formatDistance(routeInfo.distanceMeters)}
                    </p>
                  </div>
                )}
              </div>

              {routeLoading && (
                <p className="text-xs text-slate-500">Calculating fastest driving route...</p>
              )}
              {routeError && (
                <p className="text-xs text-red-700">{routeError}</p>
              )}

              {routeInfo && routeInfo.steps.length > 0 && (
                <ol className="max-h-36 overflow-y-auto space-y-1.5 text-xs text-slate-600 border-t border-slate-100 pt-2.5">
                  {routeInfo.steps.map((step, idx) => (
                    <li key={idx} className="flex items-baseline justify-between gap-2">
                      <span className="truncate">
                        <span className="font-mono tabular-nums text-slate-400 mr-1.5">
                          {idx + 1}.
                        </span>
                        {step.instruction}
                      </span>
                      {step.distanceText && (
                        <span className="font-mono tabular-nums text-slate-400 shrink-0">
                          {step.distanceText}
                        </span>
                      )}
                    </li>
                  ))}
                </ol>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                {selectedHospital.nationalPhoneNumber && (
                  <a
                    href={`tel:${selectedHospital.nationalPhoneNumber}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    Call Facility
                  </a>
                )}
                {selectedHospital.googleMapsURI && (
                  <a
                    href={selectedHospital.googleMapsURI}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open in Google Maps
                  </a>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Interactive Google Map Viewport */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden h-[500px] lg:h-[600px]">
          <Map
            defaultCenter={origin}
            defaultZoom={13}
            mapId="DEMO_MAP_ID"
            gestureHandling="greedy"
            disableDefaultUI={false}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            style={{ width: '100%', height: '100%' }}
          >
            <NearbyHospitalSearchEffect
              center={origin}
              facilityFilter={facilityFilter}
              searchTrigger={searchTrigger}
              onResults={handleSearchResults}
            />

            <PatientAddressResolver
              addressQuery={pendingAddressQuery}
              onResolved={(loc, formatted) => {
                setOrigin(loc);
                setOriginLabel(`Patient Address · ${formatted}`);
                setSelectedHospital(null);
              }}
              onError={(msg) => setSearchError(msg)}
            />

            <RouteLayer
              origin={origin}
              destination={selectedHospital?.location ?? null}
              onRouteComputed={handleRouteComputed}
            />

            {/* Patient / Caregiver Origin Marker */}
            <AdvancedMarker position={origin} title={originLabel}>
              <div className="w-8 h-8 rounded-full bg-teal-700 border-2 border-white shadow-md flex items-center justify-center text-white">
                <MapPin className="w-4 h-4" />
              </div>
            </AdvancedMarker>

            {/* Nearby Hospital / Pharmacy Markers */}
            {hospitals.map((place, index) => {
              const isSelected = selectedHospital?.id === place.id;
              return (
                <AdvancedMarker
                  key={place.id}
                  ref={isSelected ? markerRef : undefined}
                  position={place.location}
                  title={place.displayName}
                  onClick={() => setSelectedHospital(place)}
                >
                  <div
                    className={`px-2 py-1 rounded-lg border-2 border-white shadow-md flex items-center gap-1 text-xs font-semibold transition-transform ${
                      isSelected
                        ? 'bg-red-700 text-white scale-110'
                        : 'bg-red-600 text-white hover:scale-105'
                    }`}
                  >
                    <Hospital className="w-3.5 h-3.5 shrink-0" />
                    <span className="font-mono tabular-nums">{index + 1}</span>
                  </div>
                </AdvancedMarker>
              );
            })}

            {selectedHospital && infoMarker && (
              <InfoWindow
                anchor={infoMarker}
                onCloseClick={() => setSelectedHospital(null)}
              >
                <div className="p-1 max-w-xs space-y-1 text-slate-900">
                  <p className="font-semibold text-sm">{selectedHospital.displayName}</p>
                  <p className="text-xs text-slate-600">{selectedHospital.formattedAddress}</p>
                  {selectedHospital.nationalPhoneNumber && (
                    <p className="text-xs font-mono tabular-nums text-teal-800">
                      {selectedHospital.nationalPhoneNumber}
                    </p>
                  )}
                  {selectedHospital.googleMapsURI && (
                    <a
                      href={selectedHospital.googleMapsURI}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block text-xs font-medium text-teal-700 underline pt-0.5"
                    >
                      View on Google Maps
                    </a>
                  )}
                </div>
              </InfoWindow>
            )}
          </Map>
        </div>
      </div>
    </div>
  );
};

export const EmergencyMapView: React.FC<EmergencyMapViewProps> = (props) => {
  if (!MAPS_API_KEY) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
        <AlertTriangle className="w-8 h-8 text-amber-600 mx-auto" />
        <h2 className="text-base font-semibold text-slate-900">
          Google Maps API Key Not Configured
        </h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          Configure <span className="font-mono">VITE_GOOGLE_MAPS_API_KEY</span> to enable live GPS hospital mapping and emergency route calculation.
        </p>
      </div>
    );
  }

  return (
    <APIProvider
      apiKey={MAPS_API_KEY}
      language="en"
      region="IN"
    >
      <EmergencyMapWorkspace {...props} />
    </APIProvider>
  );
};
