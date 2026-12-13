# Engine ASMR Synthesizer

Procedural WebAudio `AudioWorklet` engine synthesizer and vehicle drivetrain simulator with multiple instrument cluster layouts.

**Live Demo:** https://onlyatuna.github.io/redline-synth/

## Features

- **Procedural AudioWorklet DSP** (`src/lib/engineWorklet.ts`, `src/lib/AudioEngine.ts`): firing-order pulse synthesis, exhaust waveguide delay lines, intake roar, mechanical valvetrain resonance, turbo spool/BOV flutter, supercharger whine, 3-stage cold-start cranking/bark, upshift brap, and overrun pops.
- **12 Engine Presets** (`src/data/engines.ts`): Inline-3, Boxer-4 (UEL), Inline-6, V4, V6, V8 Cross-Plane, V8 Flat-Plane, V8 Supercharged, V10, V12, W-Engine, and 4-Rotor.
- **Instrument Clusters** (`src/components/InstrumentCluster.tsx`): GT3/Track TFT, Twin-TFT, LFA Ring, Chiron 500, Three-Pod Z, Stack 787B, and Dual Dial, plus a Light Dyno theme.
- **Drivetrain & Telemetry** (`src/lib/VehicleSimulation.ts`, `src/utils/transmission.ts`): 8-substep clutch/drivetrain solver, Comfort/Sport/Race modes, output-shaft auto transmission with hysteresis and kickdown, closed-loop downshift auto-blip, 2-step Launch Control, TCS wheelspin, EGT, G-force, and 0–100 / 0–200 km/h timing.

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
| Gamepad | Triggers for Gas/Brake, Bumpers/Face buttons for Shift, Rumble haptics |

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
