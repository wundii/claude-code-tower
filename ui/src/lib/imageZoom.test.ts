import { describe, expect, it } from 'vitest';

import { ImageZoomState, ZOOM_MAX, ZOOM_MIN } from './imageZoom.svelte';

describe('ImageZoomState', () => {
  it('starts fitted and lies still while it is', () => {
    const zoom = new ImageZoomState();

    zoom.pan(10, 10);

    expect(zoom.fitted).toBe(true);
    expect([zoom.x, zoom.y]).toEqual([0, 0]);
  });

  it('zooms from the scale the picture is drawn at', () => {
    const zoom = new ImageZoomState();

    zoom.zoom(2, 0.25);

    expect(zoom.scale).toBe(0.5);
    expect(zoom.fitted).toBe(false);
  });

  it('keeps what lies in the middle there when it zooms', () => {
    const zoom = new ImageZoomState();
    zoom.actual();
    zoom.pan(30, -20);

    zoom.zoom(2, 1);

    expect([zoom.x, zoom.y]).toEqual([60, -40]);
  });

  it('stays between the smallest and the largest scale', () => {
    const zoom = new ImageZoomState();

    zoom.zoom(1000, 1);
    expect(zoom.scale).toBe(ZOOM_MAX);

    zoom.zoom(0.000001, ZOOM_MAX);
    expect(zoom.scale).toBe(ZOOM_MIN);
  });

  it('shows the picture pixel by pixel, and fits it again', () => {
    const zoom = new ImageZoomState();
    zoom.zoom(3, 1);
    zoom.pan(5, 5);

    zoom.actual();
    expect([zoom.scale, zoom.x, zoom.y]).toEqual([1, 0, 0]);

    zoom.pan(5, 5);
    zoom.fit();
    expect([zoom.scale, zoom.x, zoom.y]).toEqual([null, 0, 0]);
  });
});
