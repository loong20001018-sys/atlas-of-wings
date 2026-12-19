/**
 * 6 Data-Driven Flight Contract Kinds assigned across the 24 Atlas missions.
 * Each contract defines distinct operational objectives and bonus scoring rules
 * evaluated live in missionRunner.js.
 */
export const CONTRACTS = [
  {
    id: 'precision-landing',
    name: 'Precision Landing',
    shortName: 'Precision',
    badge: 'PRECISION LAND',
    color: '#34d399',
    baseBonus: 1200,
    description: 'Set down smoothly on the target runway or summit pad with level wings and controlled sink rate.',
  },
  {
    id: 'storm-runner',
    name: 'Storm Runner',
    shortName: 'Storm',
    badge: 'STORM RUNNER',
    color: '#38bdf8',
    baseBonus: 1400,
    description: 'Hold course through crosswinds and active wind-shear fronts without exceeding airframe limits.',
  },
  {
    id: 'night-owl',
    name: 'Night Owl',
    shortName: 'Night Owl',
    badge: 'NIGHT OWL',
    color: '#c084fc',
    baseBonus: 1300,
    description: 'Navigate nocturnal, dusk, or low-visibility IFR corridors relying on illuminated gauges and radar.',
  },
  {
    id: 'cargo-haul',
    name: 'Cargo Haul',
    shortName: 'Cargo',
    badge: 'CARGO HAUL',
    color: '#fb923c',
    baseBonus: 1250,
    description: 'Deliver payload intact by avoiding excessive G-loads and violent pitch excursions.',
  },
  {
    id: 'photo-recon',
    name: 'Photo Recon',
    shortName: 'Photo',
    badge: 'PHOTO RECON',
    color: '#fbbf24',
    baseBonus: 1350,
    description: 'Capture crisp center-ring bullseye passes over scenic alpine peaks, lagoons, and volcanic rims.',
  },
  {
    id: 'speed-sprint',
    name: 'Speed Sprint',
    shortName: 'Speed',
    badge: 'SPEED SPRINT',
    color: '#f43f5e',
    baseBonus: 1500,
    description: 'Beat par and gold split times through tight high-speed canyon and pylon ring sequences.',
  },
];

export const CONTRACT_BY_ID = Object.fromEntries(CONTRACTS.map((c) => [c.id, c]));

export function getContractById(id) {
  return CONTRACT_BY_ID[id] || CONTRACTS[0];
}
