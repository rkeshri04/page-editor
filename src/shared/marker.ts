/**
 * Attributes the extension puts on page elements for its own use. They are never an edit: `snapshot` leaves them out
 * and `generateSelector` never builds a selector from them. The long, specific names keep a page from using them.
 */
const PREFIX = 'data-inspect-saver-';

/** Set on an element once its saved picture is in place, so the cover that hid it can lift. */
export const APPLIED_ATTR = `${PREFIX}applied`;
/** Set on the element being edited, so the editor's preview rule can find it without a selector. */
export const PREVIEW_ATTR = `${PREFIX}preview`;

export const isOwnAttr = (name: string): boolean => name.startsWith(PREFIX);
