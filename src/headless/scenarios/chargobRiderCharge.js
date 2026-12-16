// AI-controlled chargob riders should charge exposed archers at speed.
import { unit, FACE_SOUTH, FACE_NORTH } from './helpers.js';

export default {
  id: 'chargob-rider-charge',
  name: 'Chargob riders vs exposed archers',
  description: 'AI chargob riders should run and charge exposed archers, like cavalry.',
  maxTicks: 900,
  aiTeams: ['red'],
  build() {
    return [
      unit('blue-archer-1', 'blue', 'archer', 0, -12, FACE_SOUTH),
      unit('red-rider-1', 'red', 'orcBeastRider', 0, 12, FACE_NORTH)
    ];
  }
};
