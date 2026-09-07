import { cosineSimilarity } from '@/services/search/semantic';

describe('cosineSimilarity', () => {
  it('is 1 for the same direction and 0 for a right angle', () => {
    expect(cosineSimilarity([1, 0], [2, 0])).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0);
  });

  it('is negative for opposite directions', () => {
    expect(cosineSimilarity([1, 0], [-1, 0])).toBeCloseTo(-1);
  });

  it('is 0 rather than NaN for a zero vector', () => {
    expect(cosineSimilarity([0, 0], [1, 1])).toBe(0);
    expect(cosineSimilarity([], [])).toBe(0);
  });

  /**
   * Two vectors of different widths came from different models and are not
   * comparable. This used to walk the shorter of the two and return a number
   * that looked exactly like a similarity - so after an embedding model
   * changed, every result was ranked on a prefix and the top match was
   * whatever happened to agree in its first few hundred dimensions.
   *
   * The `embeddings` table records the model and the dimensions for each
   * vector precisely because this can happen.
   */
  it('refuses to compare vectors of different widths', () => {
    // Identical in the shared prefix, so a prefix comparison would score 1.
    expect(cosineSimilarity([1, 0, 0], [1, 0, 0, 0, 0])).toBe(0);
    expect(cosineSimilarity([1, 0, 0, 0, 0], [1, 0, 0])).toBe(0);
    expect(cosineSimilarity([1], [])).toBe(0);
  });

  it('is symmetric', () => {
    const a = [0.2, -0.5, 0.9];
    const b = [0.1, 0.4, -0.3];
    expect(cosineSimilarity(a, b)).toBeCloseTo(cosineSimilarity(b, a));
  });
});
