import { Crosshair, Maximize2, Minus, Plus } from 'lucide-react';
import { latLngBounds } from 'leaflet';
import { useMap } from 'react-leaflet';
import { FOCUSED_MAP_ZOOM } from './mapConfig.js';

const MapControls = ({ points = [], focusPoint = null }) => {
  const map = useMap();

  const handleZoomIn = () => map.zoomIn();
  const handleZoomOut = () => map.zoomOut();
  const handleFitBounds = () => {
    const valid = points.filter(Boolean);
    if (valid.length > 1) {
      map.fitBounds(latLngBounds(valid), { padding: [40, 40], maxZoom: 16 });
    } else if (valid[0]) {
      map.setView(valid[0], FOCUSED_MAP_ZOOM);
    }
  };
  const handleRecenter = () => {
    const target = focusPoint || points.find(Boolean);
    if (target) map.setView(target, Math.max(map.getZoom(), FOCUSED_MAP_ZOOM));
  };

  return (
    <div
      className="pointer-events-auto absolute right-3 top-3 z-[1000] flex flex-col gap-1.5"
      role="group"
      aria-label="Map controls"
    >
      <button
        type="button"
        onClick={handleZoomIn}
        title="Zoom in"
        aria-label="Zoom in"
        className="grid h-8 w-8 place-items-center rounded-lg border border-neutral-200 bg-white/95 text-[#171717] shadow-sm hover:border-[#DC2626] hover:text-[#DC2626]"
      >
        <Plus size={15} />
      </button>
      <button
        type="button"
        onClick={handleZoomOut}
        title="Zoom out"
        aria-label="Zoom out"
        className="grid h-8 w-8 place-items-center rounded-lg border border-neutral-200 bg-white/95 text-[#171717] shadow-sm hover:border-[#DC2626] hover:text-[#DC2626]"
      >
        <Minus size={15} />
      </button>
      {points.filter(Boolean).length > 1 && (
        <button
          type="button"
          onClick={handleFitBounds}
          title="Fit all markers"
          aria-label="Fit all markers"
          className="grid h-8 w-8 place-items-center rounded-lg border border-neutral-200 bg-white/95 text-[#171717] shadow-sm hover:border-[#DC2626] hover:text-[#DC2626]"
        >
          <Maximize2 size={14} />
        </button>
      )}
      {(focusPoint || points.some(Boolean)) && (
        <button
          type="button"
          onClick={handleRecenter}
          title="Recenter map"
          aria-label="Recenter map"
          className="grid h-8 w-8 place-items-center rounded-lg border border-neutral-200 bg-white/95 text-[#171717] shadow-sm hover:border-[#DC2626] hover:text-[#DC2626]"
        >
          <Crosshair size={15} />
        </button>
      )}
    </div>
  );
};

export default MapControls;
