export function newRunSeed() {
  return (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0 || 1;
}

export function normalizeRunSeed(seed) {
  if (Number.isFinite(seed)) return seed;
  if (typeof seed !== 'string' || !seed.trim()) return newRunSeed();
  const text = seed.trim();
  const number = Number(text);
  return Number.isFinite(number) && String(number) === text ? number : text;
}

// Each consumer owns its stream so extra loot, effects or draft rolls cannot shift later floors.
export function createRunRandom(seed, floorNumber, purpose) {
  let state = 2166136261;
  const key = JSON.stringify([seed, floorNumber, purpose]);
  for (let i = 0; i < key.length; i += 1) {
    state = Math.imul(state ^ key.charCodeAt(i), 16777619);
  }
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
