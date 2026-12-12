// How large a picture is drawn in the viewer and where it lies (spec 0013, B3 to B6): fitted
// into the room there is, or at a scale of its own, moved by the user. A thing of the display.

/** The smallest and the largest scale: 1 is one pixel of the picture per pixel of the screen. */
export const ZOOM_MIN = 0.05;
export const ZOOM_MAX = 8;
/** How much one step of the mouse wheel zooms. */
export const ZOOM_STEP = 1.15;

export class ImageZoomState {
  /** The scale the user chose, or `null` while the picture is fitted into the room. */
  scale = $state<number | null>(null);
  /** How far the picture is moved from the middle, in pixels of the screen. */
  x = $state(0);
  y = $state(0);

  get fitted(): boolean {
    return this.scale === null;
  }

  /** Fits the picture into the room again. */
  fit(): void {
    this.scale = null;
    this.x = 0;
    this.y = 0;
  }

  /** Shows the picture pixel by pixel, from its middle. */
  actual(): void {
    this.scale = 1;
    this.x = 0;
    this.y = 0;
  }

  /**
   * Zooms by the factor. `from` is the scale the picture is drawn at right now, which only
   * the view knows while the picture is fitted. What lies in the middle stays there.
   */
  zoom(factor: number, from: number): void {
    const scale = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, from * factor));
    const grown = from > 0 ? scale / from : 1;

    this.scale = scale;
    this.x *= grown;
    this.y *= grown;
  }

  /** Moves the picture. A fitted picture lies still: all of it is to be seen. */
  pan(byX: number, byY: number): void {
    if (this.scale === null) return;

    this.x += byX;
    this.y += byY;
  }
}
