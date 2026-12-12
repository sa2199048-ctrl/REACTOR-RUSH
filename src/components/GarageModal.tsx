import { ArrowLeft, Check } from 'lucide-react';
import { CAR_CATALOG, getCarSpec, PAINT_SWATCHES } from '../game/catalog';
import { CarPreview3D } from './CarPreview3D';

interface GarageModalProps {
  selectedCarId: string;
  selectedColor: string;
  onSelectCar: (carId: string, defaultColor: string) => void;
  onSelectColor: (hex: string) => void;
  onClose: () => void;
}

export function GarageModal({
  selectedCarId,
  selectedColor,
  onSelectCar,
  onSelectColor,
  onClose,
}: GarageModalProps) {
  const activeCar = getCarSpec(selectedCarId);

  return (
    <div
      data-testid="garage-screen"
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#070a11]/95 p-3 sm:p-6 overflow-y-auto"
    >
      <div className="w-full max-w-5xl rounded-xl border border-slate-700/70 bg-[#0d121d] shadow-2xl overflow-hidden my-auto">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5 bg-[#0a0e17]">
          <div>
            <p className="text-xs font-semibold tracking-wider text-amber-400">GARAGE SHOWROOM</p>
            <h2 className="font-display text-2xl font-bold text-white">Select &amp; Customize Car</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            data-testid="garage-back-btn"
            className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Save &amp; Back
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 p-4 sm:p-6">
          {/* 3D Preview + Paint Swatches */}
          <div className="lg:col-span-6 flex flex-col gap-4">
            <div className="relative h-60 sm:h-72 rounded-lg border border-slate-800 bg-[#080c15] overflow-hidden">
              <CarPreview3D carId={selectedCarId} color={selectedColor} className="w-full h-full" />
              <div className="pointer-events-none absolute top-3 left-3">
                <div className="text-xs font-semibold text-cyan-400">{activeCar.category}</div>
                <div className="font-display text-xl font-bold text-white">{activeCar.name}</div>
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#0a0f19] p-4">
              <div className="text-xs font-semibold text-slate-400 mb-2.5">BODY PAINT FINISH</div>
              <div className="flex flex-wrap items-center gap-2.5">
                {PAINT_SWATCHES.map((swatch) => {
                  const active = selectedColor.toLowerCase() === swatch.hex.toLowerCase();
                  return (
                    <button
                      key={swatch.hex}
                      type="button"
                      onClick={() => onSelectColor(swatch.hex)}
                      aria-label={`Paint ${swatch.name}`}
                      title={swatch.name}
                      className={`flex h-9 w-9 items-center justify-center rounded-lg border-2 transition-transform cursor-pointer ${
                        active ? 'border-white scale-110' : 'border-slate-700 hover:scale-105'
                      }`}
                      style={{ backgroundColor: swatch.hex }}
                    >
                      {active && <Check className="w-4 h-4 text-white drop-shadow" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Car List & Specs */}
          <div className="lg:col-span-6 flex flex-col justify-between gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {CAR_CATALOG.map((car) => {
                const selected = car.id === selectedCarId;
                return (
                  <button
                    key={car.id}
                    type="button"
                    onClick={() => onSelectCar(car.id, car.defaultColor)}
                    data-testid={`garage-car-${car.id}`}
                    className={`text-left rounded-lg border p-3.5 transition-colors cursor-pointer ${
                      selected
                        ? 'border-amber-400 bg-amber-500/10'
                        : 'border-slate-800 bg-[#0a0f19] hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-display text-base font-bold text-white">{car.name}</span>
                      <span
                        className="h-3 w-3 rounded-full border border-white/40"
                        style={{ backgroundColor: car.defaultColor }}
                      />
                    </div>
                    <div className="text-xs text-slate-400">
                      {car.category} · {car.topSpeedKmh} km/h
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Performance Metrics */}
            <div className="rounded-lg border border-slate-800 bg-[#0a0f19] p-4 space-y-3">
              <div className="text-xs font-semibold text-slate-400">VEHICLE PERFORMANCE</div>
              {[
                { label: 'Top Speed', val: `${activeCar.topSpeedKmh} km/h`, pct: (activeCar.topSpeedKmh / 350) * 100, color: 'bg-amber-400' },
                { label: 'Acceleration', val: `${activeCar.acceleration}`, pct: activeCar.acceleration, color: 'bg-emerald-400' },
                { label: 'Handling', val: `${activeCar.handling}`, pct: activeCar.handling, color: 'bg-cyan-400' },
                { label: 'Nitro Power', val: `${activeCar.nitroPower}`, pct: activeCar.nitroPower, color: 'bg-rose-400' },
              ].map((stat) => (
                <div key={stat.label}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-300">{stat.label}</span>
                    <span className="font-mono-tabular font-semibold text-white">{stat.val}</span>
                  </div>
                  <div className="h-2 w-full rounded bg-slate-800 overflow-hidden">
                    <div className={`h-full ${stat.color}`} style={{ width: `${stat.pct}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
