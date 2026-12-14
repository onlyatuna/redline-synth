# Redline Synth

[![CI](https://github.com/onlyatuna/redline-synth/actions/workflows/ci.yml/badge.svg)](https://github.com/onlyatuna/redline-synth/actions/workflows/ci.yml)
[![Deploy to GitHub Pages](https://github.com/onlyatuna/redline-synth/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/onlyatuna/redline-synth/actions/workflows/deploy-pages.yml)

Procedural WebAudio `AudioWorklet` engine synthesizer and vehicle drivetrain simulator with multiple instrument cluster layouts.

**Live Demo:** https://onlyatuna.github.io/redline-synth/

## Features

- **Procedural AudioWorklet DSP** (`src/lib/engineWorklet.ts`, `src/lib/AudioEngine.ts`): firing-order synthesis, exhaust delay lines, intake roar, valvetrain resonance, turbo spool/BOV flutter, supercharger whine, 3-stage cold-start cranking/bark, upshift brap, and overrun pops, with `Outdoor` / `Garage` / `Tunnel` acoustic spaces and valve/reverb/boost/master controls.
- **12 Engine Presets** (`src/data/engines.ts`): Inline-3, Boxer-4 (UEL), Inline-6, V4, V6, V8 Cross-Plane, V8 Flat-Plane, V8 Supercharged, V10, V12, W-Engine, and 4-Rotor.
- **8 Instrument Clusters** (`src/components/InstrumentCluster.tsx`): Track TFT, GR Yaris TFT, Twin-TFT, Chiron 500 (non-linear 500 km/h scale and live PS output), LFA Ring (sliding ring toggle), Three-Pod Z, Stack 787B, and Dual Dial (with E46 arc warm-up LEDs), plus a Light Dyno theme.
- **Drivetrain, Telemetry & Persistence** (`src/lib/VehicleSimulation.ts`, `src/utils/transmission.ts`, `src/utils/storage.ts`): 8-substep clutch/drivetrain solver, Comfort/Sport/Race modes (default `RACE`), output-shaft auto transmission with hysteresis and kickdown, closed-loop downshift auto-blip, 2-step Launch Control, TCS wheelspin, EGT, G-force, 0–100 / 0–200 km/h timing, and `localStorage` persistence for settings and per-engine personal bests.

## Controls

| Input | Action |
| --- | --- |
| `Space` | Start / Stop engine |
| `W` / `↑` or Throttle pedal | Gas |
| `S` / `↓` or Brake pedal | Brake |
| `C` or Clutch pedal | Clutch |
| `Shift` / `Ctrl` or Shifter | Shift up / down |
| `M` | Cycle Drive Mode (`COMFORT` / `SPORT` / `RACE`) |
| `T` | Toggle Traction Control (`TCS`) |
| `1st gear + S + W` (Sport/Race) | 2-Step Launch Control |
| UI Panel | `DYNO` light theme, `OUTDOOR`/`GARAGE`/`TUNNEL` spaces, `VALVE`/`SPACE`/`TURBO`/`MASTER` sliders, LFA `RING` toggle |
| Gamepad | Triggers for Gas/Brake, Bumpers/Face buttons for Shift, Rumble haptics |

## Project Structure

- `src/lib/` — `AudioEngine.ts`, `engineWorklet.ts` (DSP worklet), `VehicleSimulation.ts`
- `src/data/` — `engines.ts` (12 engine specs, gear ratios, torque curves, and overrun tuning)
- `src/utils/` — `engineUtils.ts`, `transmission.ts`, `storage.ts`
- `src/components/clusters/` — `AnalogClusters.tsx`, `SupercarClusters.tsx`, `shared.ts`

## Local Development

**Prerequisites:** Node.js

```bash
npm install
npm run dev
```

## Scripts

```bash
npm run test:run   # Run Vitest unit tests
npm run lint       # Type-check with tsc --noEmit
npm run build      # Production build to dist/
npm run clean      # Remove dist/
```

## References

- Drivetrain, clutch, and exhaust overrun afterfire modeling inspired by vehicle physics concepts from [BeamNG.drive](https://www.beamng.com/).
- Filter coefficients follow standard Audio EQ Cookbook biquad formulas. All simulation and audio synthesis code is independently implemented in TypeScript and the Web Audio API.

## Disclaimer

All vehicle, engine, and manufacturer names referenced in this project are trademarks of their respective owners and are used strictly for technical and acoustic reference. This project is not affiliated with, endorsed by, or sponsored by any automotive or motorcycle manufacturer. All engine audio is generated procedurally in real time.

## License

MIT License — see [LICENSE](./LICENSE).
