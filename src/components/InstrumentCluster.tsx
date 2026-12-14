import React from 'react';
import {
  DualDialCluster,
  ThreePodZCluster,
  Stack787BCluster,
} from './clusters/AnalogClusters';
import {
  FerrariTwinTftCluster,
  Chiron500Cluster,
  LfaRingCluster,
  TrackTftCluster,
  GrYarisTftCluster,
} from './clusters/SupercarClusters';
import { CLUSTER_NAME_MAP, type ClusterProps } from './clusters/shared';

export { CLUSTER_NAME_MAP };

const FULL_TFT_ENGINES = new Set(['Inline-3', 'V4', 'V8-CrossPlane', 'V10']);

export function InstrumentCluster(props: ClusterProps) {
  const isPowerOn = props.isPowerOn ?? true;
  const gaugeSweep = props.gaugeSweep ?? 0;

  const maxSpeed =
    props.engineId === 'W-Engine'
      ? 500
      : props.engineId === 'V8-Supercharged'
        ? 320
        : props.engineId === 'V8-FlatPlane' ||
            props.engineId === 'V12' ||
            props.engineId === 'V10' ||
            props.engineId === 'Rotary-4' ||
            props.engineId === 'V4' ||
            props.engineId === 'V8-CrossPlane'
          ? 340
          : props.engineId === 'Inline-6'
            ? 300
            : 280;

  const sweepMaxRpm =
    props.engineId === 'V8-FlatPlane' ||
    props.engineId === 'V12' ||
    props.engineId === 'V10' ||
    props.engineId === 'Rotary-4'
      ? 10000
      : props.engineId === 'Inline-6'
        ? 9000
        : props.engineId === 'Boxer-4' ||
            props.engineId === 'Inline-3' ||
            props.engineId === 'V8-CrossPlane'
          ? 8000
          : props.engineId === 'V8-Supercharged'
            ? 7000
            : props.redline + 1500;

  const displayProps: ClusterProps =
    gaugeSweep > 0
      ? {
          ...props,
          rpm: Math.max(props.rpm, gaugeSweep * sweepMaxRpm),
          speed: Math.max(props.speed, gaugeSweep * maxSpeed),
          boostBar: Math.max(props.boostBar, gaugeSweep * 1.85),
          isFuelCut: props.isFuelCut || gaugeSweep > 0.72,
        }
      : props;

  let clusterEl: React.ReactElement;
  switch (props.engineId) {
    case 'V8-FlatPlane':
    case 'V12':
      clusterEl = <FerrariTwinTftCluster {...displayProps} />;
      break;
    case 'W-Engine':
      clusterEl = <Chiron500Cluster {...displayProps} />;
      break;
    case 'V10':
      clusterEl = <LfaRingCluster {...displayProps} />;
      break;
    case 'V4':
    case 'V8-CrossPlane':
      clusterEl = <TrackTftCluster {...displayProps} />;
      break;
    case 'V6':
      clusterEl = <ThreePodZCluster {...displayProps} />;
      break;
    case 'Rotary-4':
      clusterEl = <Stack787BCluster {...displayProps} />;
      break;
    case 'Inline-3':
      clusterEl = <GrYarisTftCluster {...displayProps} />;
      break;
    case 'Boxer-4':
    case 'Inline-6':
    case 'V8-Supercharged':
    default:
      clusterEl = <DualDialCluster {...displayProps} />;
      break;
  }

  const offClass = FULL_TFT_ENGINES.has(props.engineId)
    ? 'opacity-15 brightness-25 saturate-0'
    : 'opacity-35 brightness-50 saturate-0';

  return (
    <div
      className={`transition-all duration-300 ${
        isPowerOn ? 'opacity-100 brightness-100 saturate-100' : offClass
      }`}
    >
      {clusterEl}
    </div>
  );
}
