import calculateDistance from '../utils/calculateDistance.js';

describe('calculateDistance straight-line Haversine utility', () => {
  test('returns 0 for identical coordinates', () => {
    expect(calculateDistance(
      { latitude: 18.5204, longitude: 73.8567 },
      { latitude: 18.5204, longitude: 73.8567 }
    )).toBe(0);
  });

  test('computes approximate great-circle distance between Pune and Mumbai', () => {
    const distance = calculateDistance(
      { latitude: 18.5204, longitude: 73.8567 },
      { latitude: 19.0760, longitude: 72.8777 }
    );
    expect(distance).toBeGreaterThan(115);
    expect(distance).toBeLessThan(125);
  });

  test('returns null for missing or out-of-range coordinates', () => {
    expect(calculateDistance(null, { latitude: 18.5, longitude: 73.8 })).toBeNull();
    expect(calculateDistance({ latitude: 95, longitude: 73.8 }, { latitude: 18.5, longitude: 73.8 })).toBeNull();
    expect(calculateDistance({ latitude: 18.5, longitude: 190 }, { latitude: 18.5, longitude: 73.8 })).toBeNull();
    expect(calculateDistance({ latitude: NaN, longitude: 73.8 }, { latitude: 18.5, longitude: 73.8 })).toBeNull();
  });
});
