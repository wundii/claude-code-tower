import { describe, expect, it } from 'vitest';
import { modelName } from './modelName';

describe('modelName', () => {
  it('names a model by its family and version', () => {
    expect(modelName('claude-fable-5-2')).toBe('Fable 5.2');
    expect(modelName('claude-opus-5-5')).toBe('Opus 5.5');
    expect(modelName('claude-haiku-5')).toBe('Haiku 5');
  });

  it('leaves out the date and a note in brackets', () => {
    expect(modelName('claude-sonnet-4-5-20250929')).toBe('Sonnet 4.5');
    expect(modelName('claude-opus-5-5[1m]')).toBe('Opus 5.5');
  });

  it('keeps the order of an id that names the version first', () => {
    expect(modelName('claude-3-5-sonnet-20241022')).toBe('3.5 Sonnet');
  });

  it('keeps a short name and an empty id as they are', () => {
    expect(modelName('opus')).toBe('Opus');
    expect(modelName('')).toBe('');
  });
});
