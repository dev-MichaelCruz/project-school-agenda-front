import { DATA_LOAD_TIMEOUT_MS, DataLoadState } from './data-load-state';

describe('data-load-state', () => {
  it('should define a 30 second timeout constant', () => {
    expect(DATA_LOAD_TIMEOUT_MS).toBe(30_000);
  });

  it('should accept all documented state values', () => {
    const states: DataLoadState[] = ['idle', 'loading', 'loaded', 'timeout', 'error'];
    expect(states).toEqual(['idle', 'loading', 'loaded', 'timeout', 'error']);
  });
});