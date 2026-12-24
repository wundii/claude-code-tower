import { describe, expect, it } from 'vitest';
import { readDrawing, type Drawing } from './drawing';

const NAMESPACE = 'xmlns="http://www.w3.org/2000/svg"';

function drawing(code: string): Drawing {
  const read = readDrawing(code);
  if (!('picture' in read)) throw new Error(JSON.stringify(read));
  return read;
}

const sizeOf = (attributes: string) => {
  const { width, height } = drawing(`<svg ${NAMESPACE} ${attributes}/>`);
  return [width, height];
};

describe('the size of a drawing', () => {
  it('is its width and height in pixels', () => {
    expect(sizeOf('width="600" height="40.5px" viewBox="0 0 10 10"')).toEqual([600, 40.5]);
  });

  it('takes the missing side from the viewBox', () => {
    expect(sizeOf('width="600" viewBox="0 0 300 200"')).toEqual([600, 400]);
    expect(sizeOf('width="100%" height="100" viewBox="0 0 300 200"')).toEqual([150, 100]);
  });

  it('is the viewBox where width and height tell no pixels', () => {
    expect(sizeOf('width="100%" height="10cm" viewBox="0,0,800,600"')).toEqual([800, 600]);
  });

  it('grows if only a small viewBox tells it, as for a plan in metres', () => {
    const [width, height] = sizeOf('viewBox="0 0 4.36 6.7"');

    expect(height).toBeCloseTo(320);
    expect(width).toBeCloseTo((320 * 4.36) / 6.7);
  });

  it('is missing without a viewBox and pixels', () => {
    expect(readDrawing(`<svg ${NAMESPACE} width="100%"/>`)).toEqual({ key: 'drawing.no_size' });
    expect(readDrawing(`<svg ${NAMESPACE} viewBox="0 0 0 5"/>`)).toEqual({
      key: 'drawing.no_size',
    });
  });
});

describe('the code of a drawing', () => {
  it('gets the namespaces it lacks, once', () => {
    const { svg } = drawing('<!-- a <svg> --><svg viewBox="0 0 9 9"><use xlink:href="#a"/></svg>');

    expect(svg).toBe(
      `<!-- a <svg> --><svg ${NAMESPACE} xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 9 9"><use xlink:href="#a"/></svg>`,
    );
    expect(drawing(svg).svg).toBe(svg);
  });

  it('is shown with a size and a viewBox, and saved as it was written', () => {
    const code = `<svg ${NAMESPACE} width="50" height="20"><rect/></svg>`;

    const read = drawing(code);

    expect(read.svg).toBe(code);
    expect(read.picture).toContain('viewBox="0 0 50 20"');
  });

  it('names itself by the title right below the outermost element', () => {
    const titled = (inside: string) =>
      drawing(`<svg ${NAMESPACE} viewBox="0 0 9 9">${inside}</svg>`).title;

    expect(titled('<title> Grundriss\n  oben </title>')).toBe('Grundriss oben');
    expect(titled('<g><title>Wand</title></g>')).toBeNull();
    expect(titled('<title> </title>')).toBeNull();
  });

  it('has to be XML with an svg outermost', () => {
    expect(readDrawing('<html><svg viewBox="0 0 9 9"/></html>')).toEqual({
      key: 'drawing.not_svg',
    });
    expect(readDrawing('<svg viewBox="0 0 9 9"><g></svg>')).toHaveProperty('text');
  });
});
