/**
 * A linked row on the raised ground turns canvas under the pointer; nothing moves (docs/web/DESIGN.md, Motion). Its
 * text only gains contrast, in every appearance and in increased contrast. Only for rows on the raised ground: on the
 * canvas it would change nothing.
 */
export const highlightOnHover = 'transition-colors duration-150 ease-out hover:bg-canvas';

/** A map marker glides to each new spot over 600 ms, at an even pace (docs/web/DESIGN.md, Motion: the courier). */
export const glide = 'transition-transform duration-600 ease-linear';
