import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { io } from 'socket.io-client';
import { RefreshCw } from 'lucide-react';

const API_BASE = `${process.env.REACT_APP_API_BASE_URL}/api/trips`;
const SOCKET_URL = process.env.REACT_APP_API_BASE_URL;
const REFRESH_INTERVAL_MS = 10000;
const TRIP_REFRESH_INTERVAL_MS = 60000;

const getPosition = (latValue, lngValue) => {
  if (latValue === null || latValue === undefined || latValue === ''
    || lngValue === null || lngValue === undefined || lngValue === '') return null;

  const lat = Number(latValue);
  const lng = Number(lngValue);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return null;
  }
  return [lat, lng];
};

const getTripPath = (trip) => {
  let rawPath = trip.custom_polyline;
  if (typeof rawPath === 'string') {
    try {
      rawPath = JSON.parse(rawPath);
    } catch (error) {
      console.error(`Invalid route geometry for trip ${trip.trip_name}`, error);
      return [];
    }
  }

  if (!Array.isArray(rawPath)) return [];
  return rawPath
    .map((point) => Array.isArray(point)
      ? getPosition(point[0], point[1])
      : getPosition(point?.lat, point?.lng))
    .filter(Boolean);
};

const createVehiclePopup = (trip, location) => {
  const content = document.createElement('div');
  const title = document.createElement('strong');
  title.textContent = trip.trip_name || 'Trip';
  content.appendChild(title);

  [
    ['Vehicle', trip.vehicle_id],
    ['Driver', trip.driver_name],
    ['Trip status', trip.status],
    ['Vehicle status', location.trip_status || location.tripStatus],
    ['Speed', location.speed == null ? null : `${location.speed} km/h`],
    ['Last update', location.created_at || location.timestamp],
  ].forEach(([label, value]) => {
    const row = document.createElement('div');
    row.textContent = `${label}: ${value || '—'}`;
    content.appendChild(row);
  });

  return content;
};

export default function TripLiveTracking({ userData }) {
  const [trips, setTrips] = useState([]);
  const [selectedTripId, setSelectedTripId] = useState('');
  const [location, setLocation] = useState(null);
  const [locationError, setLocationError] = useState('');
  const [tripsError, setTripsError] = useState('');
  const [loadingTrips, setLoadingTrips] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const mapElementRef = useRef(null);
  const mapRef = useRef(null);
  const routeLayersRef = useRef([]);
  const routeLineRef = useRef(null);
  const vehicleMarkerRef = useRef(null);
  const centeredTripRef = useRef('');

  const getHeaders = useCallback(() => {
    const token = localStorage.getItem('token');
    return {
      'x-client-id': String(userData?.client_id || userData?.id || ''),
      'x-role': String(userData?.role || '').toLowerCase(),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }, [userData]);

  const selectedTrip = useMemo(
    () => trips.find((trip) => String(trip.id) === selectedTripId) || null,
    [selectedTripId, trips]
  );
  const selectedLocation = selectedTrip && String(location?.vehicle_id || '') === String(selectedTrip.vehicle_id)
    ? location
    : null;

  useEffect(() => {
    const map = L.map(mapElementRef.current).setView([20.5937, 78.9629], 5);
    mapRef.current = map;
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    return () => {
      map.remove();
      mapRef.current = null;
      routeLayersRef.current = [];
      routeLineRef.current = null;
      vehicleMarkerRef.current = null;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadTrips = async () => {
      try {
        const response = await axios.get(API_BASE, { headers: getHeaders() });
        if (!Array.isArray(response.data)) {
          throw new Error('Trip response was not a list');
        }

        const activeTrips = response.data.filter((trip) => {
          const status = String(trip.status || '').toLowerCase();
          return status !== 'completed' && status !== 'cancelled' && Boolean(trip.vehicle_id);
        });

        if (!cancelled) {
          setTrips(activeTrips);
          setSelectedTripId((currentId) => (
            activeTrips.some((trip) => String(trip.id) === currentId)
              ? currentId
              : String(activeTrips[0]?.id || '')
          ));
          setTripsError('');
          setLoadingTrips(false);
        }
      } catch (error) {
        console.error('Failed to load Trip Management trips:', error);
        if (!cancelled) {
          setTripsError('Unable to load trips from Trip Management.');
          setLoadingTrips(false);
        }
      }
    };

    loadTrips();
    const intervalId = window.setInterval(loadTrips, TRIP_REFRESH_INTERVAL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [getHeaders, refreshKey]);

  useEffect(() => {
    if (!selectedTrip?.vehicle_id) {
      setLocation(null);
      setLocationError('');
      return undefined;
    }

    let cancelled = false;
    const vehicleId = String(selectedTrip.vehicle_id);
    const updateLocation = (data) => {
      const position = getPosition(data?.lat, data?.lng);
      if (!position) return;
      setLocation({ ...data, vehicle_id: vehicleId });
      setLocationError('');
    };

    const loadLocation = async () => {
      try {
        const response = await axios.get(
          `${API_BASE}/tracking/${encodeURIComponent(vehicleId)}`,
          { headers: getHeaders() }
        );
        if (!cancelled) updateLocation(response.data);
      } catch (error) {
        if (cancelled) return;
        if (error.response?.status === 404) {
          setLocation(null);
          setLocationError('Waiting for GPS data from this trip’s vehicle.');
          return;
        }
        console.error(`Failed to load live location for ${vehicleId}:`, error);
        setLocationError('Unable to load this trip’s vehicle location.');
      }
    };

    setLocation(null);
    setLocationError('Waiting for GPS data from this trip’s vehicle.');
    const socket = io(SOCKET_URL);
    socket.on(`vehicle:${vehicleId}`, updateLocation);
    loadLocation();
    const intervalId = window.setInterval(loadLocation, REFRESH_INTERVAL_MS);

    return () => {
      cancelled = true;
      socket.disconnect();
      window.clearInterval(intervalId);
    };
  }, [getHeaders, selectedTrip?.vehicle_id, refreshKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    routeLayersRef.current.forEach((layer) => map.removeLayer(layer));
    routeLayersRef.current = [];
    routeLineRef.current = null;
    centeredTripRef.current = '';

    if (!selectedTrip) return;

    const path = getTripPath(selectedTrip);
    if (path.length > 1) {
      routeLineRef.current = L.polyline(path, { color: '#1F3A5F', weight: 5, opacity: 0.8 }).addTo(map);
      routeLayersRef.current.push(routeLineRef.current);
      const start = L.circleMarker(path[0], { color: '#16a34a', fillColor: '#22c55e', fillOpacity: 1, radius: 7 })
        .addTo(map).bindTooltip('Trip start');
      const end = L.circleMarker(path[path.length - 1], { color: '#dc2626', fillColor: '#ef4444', fillOpacity: 1, radius: 7 })
        .addTo(map).bindTooltip('Trip destination');
      routeLayersRef.current.push(start, end);
    }

    (selectedTrip.stops || []).forEach((stop, index) => {
      const position = getPosition(stop.lat, stop.lng);
      if (!position) return;
      const marker = L.circleMarker(position, {
        color: '#ffffff',
        fillColor: '#f97316',
        fillOpacity: 1,
        radius: 7,
        weight: 2,
      }).addTo(map).bindTooltip(`Stop ${index + 1}: ${stop.stop_name || ''}`);
      routeLayersRef.current.push(marker);
    });

    const bounds = routeLineRef.current?.getBounds();
    if (bounds?.isValid()) map.fitBounds(bounds, { padding: [40, 40], maxZoom: 13 });
  }, [selectedTrip]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedTrip || !selectedLocation) {
      if (map && vehicleMarkerRef.current) {
        map.removeLayer(vehicleMarkerRef.current);
        vehicleMarkerRef.current = null;
      }
      return;
    }

    const position = getPosition(selectedLocation.lat, selectedLocation.lng);
    if (!position) return;

    const vehicleStatus = String(selectedLocation.trip_status || selectedLocation.tripStatus || '').toLowerCase();
    const markerColor = vehicleStatus === 'moving' ? '#2563eb' : '#1f3a5f';
    const tooltip = document.createElement('span');
    tooltip.textContent = `${selectedTrip.vehicle_id} · ${selectedTrip.trip_name}`;

    if (vehicleMarkerRef.current) {
      vehicleMarkerRef.current.setLatLng(position);
      vehicleMarkerRef.current.setStyle({ fillColor: markerColor });
      vehicleMarkerRef.current.setTooltipContent(tooltip);
    } else {
      vehicleMarkerRef.current = L.circleMarker(position, {
        radius: 10,
        color: '#ffffff',
        weight: 3,
        fillColor: markerColor,
        fillOpacity: 1,
      }).addTo(map).bindTooltip(tooltip, { permanent: true, direction: 'top', offset: [0, -8] });
    }
    vehicleMarkerRef.current.bindPopup(createVehiclePopup(selectedTrip, selectedLocation));

    if (centeredTripRef.current !== String(selectedTrip.id)) {
      const bounds = routeLineRef.current?.getBounds();
      if (bounds?.isValid()) {
        bounds.extend(position);
        map.fitBounds(bounds, { padding: [40, 40], maxZoom: 13 });
      } else {
        map.setView(position, 14);
      }
      centeredTripRef.current = String(selectedTrip.id);
    }
  }, [selectedLocation, selectedTrip]);

  return (
    <section style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, background: '#f1f5f9' }}>
      <header style={{
        minHeight: '68px',
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '16px',
        padding: '12px 24px',
        background: '#fff',
        borderBottom: '1px solid #e2e8f0',
      }}>
        <div style={{ minWidth: 0 }}>
          <h1 style={{ margin: 0, color: '#1f3a5f', fontSize: '18px', fontWeight: 800 }}>Trip Live Tracking</h1>
          <div style={{ marginTop: '3px', color: '#64748b', fontSize: '12px' }}>
            Live locations for trips created in Trip Management
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <select
            aria-label="Select trip to track"
            value={selectedTripId}
            onChange={(event) => {
              setSelectedTripId(event.target.value);
              setLocation(null);
              setLocationError('');
            }}
            disabled={trips.length === 0}
            style={{ maxWidth: 'min(42vw, 360px)', padding: '9px 12px', border: '1px solid #cbd5e1', borderRadius: '8px', color: '#1f3a5f', background: '#fff', fontWeight: 600 }}
          >
            {trips.length === 0 && <option value="">{loadingTrips ? 'Loading trips…' : 'No open trips'}</option>}
            {trips.map((trip) => (
              <option key={trip.id} value={String(trip.id)}>
                {trip.trip_name} · {trip.vehicle_id}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setRefreshKey((key) => key + 1)}
            title="Refresh trip tracking"
            aria-label="Refresh trip tracking"
            style={{ display: 'flex', alignItems: 'center', gap: '7px', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '8px', background: '#fff', color: '#1f3a5f', cursor: 'pointer', fontWeight: 700 }}
          >
            <RefreshCw size={15} /> Refresh
          </button>
        </div>
      </header>
      {tripsError && <div role="alert" style={{ padding: '9px 24px', color: '#991b1b', background: '#fee2e2', fontSize: '13px' }}>{tripsError}</div>}
      {locationError && selectedTrip && <div role="status" style={{ padding: '9px 24px', color: '#854d0e', background: '#fef3c7', fontSize: '13px' }}>{locationError}</div>}
      <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
        <div ref={mapElementRef} style={{ width: '100%', height: '100%' }} />
        {!loadingTrips && trips.length === 0 && (
          <div style={{ position: 'absolute', top: '16px', left: '50%', transform: 'translateX(-50%)', zIndex: 500, padding: '10px 16px', borderRadius: '8px', background: '#fff', color: '#475569', boxShadow: '0 2px 10px rgba(15, 23, 42, 0.15)', fontSize: '13px', textAlign: 'center' }}>
            No open trips found. Create a trip in Trip Management to track its vehicle here.
          </div>
        )}
      </div>
    </section>
  );
}
