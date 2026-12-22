// Where an entry of a conversation stands once the view has gone to it.

/**
 * An entry that fits into the view stands in its middle. One that is higher starts at the
 * top: its beginning is what the user wants to read, and the middle would hide it.
 */
export function placeInView(entryHeight: number, viewHeight: number): ScrollLogicalPosition {
  return entryHeight > viewHeight ? 'start' : 'center';
}
