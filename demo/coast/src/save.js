// Progress persistence in localStorage.
const KEY = 'coastline-festival-save-v1';

export const DEFAULT_SETTINGS = {
  quality: 1, timeMode: 'cycle', hour: 16.5, season: 'summer', weather: 'clear',
  tcs: true, stm: true, abs: true, manual: false, difficulty: 1, volume: 0.7, line: 'on', camera: 0,
};

function defaults() {
  return {
    credits: 60000, xp: 0, level: 1, owned: ['kaze', 'vesper'], current: 'kaze', colors: {},
    boards: [], records: {}, traps: {}, drifts: {}, jumps: {}, skillTotal: 0, distance: 0,
    settings: { ...DEFAULT_SETTINGS },
  };
}

export function loadSave() {
  const d = defaults();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return d;
    const s = JSON.parse(raw);
    return { ...d, ...s, settings: { ...d.settings, ...(s.settings || {}) } };
  } catch {
    return d;
  }
}

export function writeSave(data) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* storage unavailable */ }
}

export function resetSave() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}

export function xpForLevel(level) { return 2000 + (level - 1) * 600; }
