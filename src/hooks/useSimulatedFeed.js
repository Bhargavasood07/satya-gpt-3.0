import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { generateEvent, generateInitialEvents, getMetricsSnapshot } from '../data/mockEvents';

export function useSimulatedFeed() {
  const [events, setEvents] = useState(() => generateInitialEvents(15));
  const [selectedEvent, setSelectedEvent] = useState(null);
  const intervalRef = useRef(null);

  // Compute metrics in the same render tick without triggering a secondary re-render
  const metrics = useMemo(() => getMetricsSnapshot(events), [events]);

  // Auto-generate simulated stream events (capped at max 40 for zero memory bloat)
  useEffect(() => {
    const generateNew = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const event = generateEvent();
      setEvents((prev) => [event, ...prev].slice(0, 40));
    };

    const scheduleNext = () => {
      intervalRef.current = setTimeout(() => {
        generateNew();
        scheduleNext();
      }, 5000);
    };

    scheduleNext();

    return () => {
      if (intervalRef.current) clearTimeout(intervalRef.current);
    };
  }, []);

  const addManualEvent = useCallback((overrides = {}) => {
    const event = {
      id: `SCAN-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp: new Date(),
      reviewed: false,
      isSimulated: false,
      ...overrides,
    };

    setEvents((prev) => {
      // Update existing manual scan entry if user ran external check on the same payload
      const existingIndex = prev.findIndex(
        (item) =>
          item.isRealScan &&
          item.payload === event.payload &&
          item.source === event.source
      );
      if (existingIndex >= 0) {
        const updated = [...prev];
        updated[existingIndex] = { ...updated[existingIndex], ...event, id: updated[existingIndex].id };
        return updated;
      }
      return [event, ...prev].slice(0, 40);
    });

    return event;
  }, []);

  return {
    events,
    metrics,
    selectedEvent,
    setSelectedEvent,
    addManualEvent,
  };
}

export default useSimulatedFeed;
