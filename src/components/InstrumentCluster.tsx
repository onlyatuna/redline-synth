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

export function InstrumentCluster(props: ClusterProps) {
  switch (props.engineId) {
    case 'V8-FlatPlane':
    case 'V12':
      return <FerrariTwinTftCluster {...props} />;
    case 'W-Engine':
      return <Chiron500Cluster {...props} />;
    case 'V10':
      return <LfaRingCluster {...props} />;
    case 'V4':
    case 'V8-CrossPlane':
      return <TrackTftCluster {...props} />;
    case 'V6':
      return <ThreePodZCluster {...props} />;
    case 'Rotary-4':
      return <Stack787BCluster {...props} />;
    case 'Inline-3':
      return <GrYarisTftCluster {...props} />;
    case 'Boxer-4':
    case 'Inline-6':
    case 'V8-Supercharged':
    default:
      return <DualDialCluster {...props} />;
  }
}
