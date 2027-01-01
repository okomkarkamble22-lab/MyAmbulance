import { jest } from '@jest/globals';
import app from '../app.js';
import ambulanceService from '../services/ambulanceService.js';

describe('Ambulance HTTP contract', () => {
  let server; let baseUrl;
  beforeAll(async () => { server = app.listen(0); await new Promise((resolve) => server.once('listening', resolve)); baseUrl = `http://127.0.0.1:${server.address().port}/api`; });
  afterAll(async () => { await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); });
  afterEach(() => jest.restoreAllMocks());
  test('available search rejects invalid coordinates before the service', async () => {
    const spy = jest.spyOn(ambulanceService, 'getAvailableAmbulances');
    const response = await fetch(`${baseUrl}/ambulances/available?longitude=200&latitude=20`);
    expect(response.status).toBe(400); expect(spy).not.toHaveBeenCalled();
  });
  test('available search accepts valid public filters', async () => {
    const spy = jest.spyOn(ambulanceService, 'getAvailableAmbulances').mockResolvedValue([]);
    const response = await fetch(`${baseUrl}/ambulances/available?category=BLS`);
    expect(response.status).toBe(200); expect(spy).toHaveBeenCalledWith(expect.objectContaining({ category: 'BLS' }));
  });
  test('public list returns the service bookable projection', async () => {
    jest.spyOn(ambulanceService, 'listAmbulances').mockResolvedValue({ items: [], page: 1, limit: 20, total: 0, totalPages: 0 });
    const response = await fetch(`${baseUrl}/ambulances`);
    expect(response.status).toBe(200); expect((await response.json()).data.items).toEqual([]);
  });
  test('invalid ambulance ids are rejected by route validation', async () => {
    const response = await fetch(`${baseUrl}/ambulances/not-an-id`);
    expect(response.status).toBe(400);
  });
});
