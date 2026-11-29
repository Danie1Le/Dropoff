/**
 * How a control changes colour under the pointer and while pressed: over 150 ms, ease-out (docs/web/DESIGN.md,
 * Motion). Every hover and pressed style rides on it; reduced motion makes the change instant.
 */
export const colorChange = 'transition-colors duration-150 ease-out';

/**
 * A linked row on the raised ground turns canvas under the pointer and while pressed; nothing moves
 * (docs/web/DESIGN.md, Motion). Its text only gains contrast, in every appearance and in increased contrast. Only for
 * rows on the raised ground: on the canvas it would change nothing.
 */
export const highlightOnHover = `${colorChange} hover:bg-canvas active:bg-canvas`;

/** The route strip's fill and courier dot move on to the order's new place over 240 ms (Motion: the moment). */
export const stripAdvance = 'duration-240 ease-out';

/** The timeline's new current step takes its ring over 150 ms (Motion: the moment). */
export const ringIn = 'transition duration-150 ease-out';

/** A map marker glides to each new spot over 600 ms, at an even pace (docs/web/DESIGN.md, Motion: the courier). */
export const glide = 'transition-transform duration-600 ease-linear';
