/**
 * Returns an onWheel handler that prevents unintentional mouse-wheel events from
 * changing the value of a number input when the user is scrolling the page.
 *
 * Usage:
 *   <input type="number" {...noScrollWheel} ... />
 *
 * Behaviour:
 *   - While the input is not the active element, the wheel event is ignored and
 *     focus is blurred away so the browser cannot change the value.
 *   - Keyboard arrows (↑ / ↓) and typed input are completely unaffected.
 *   - Touch scrolling is unaffected (wheel events are not fired on touch devices).
 *   - When the input IS actively focused by the user, the wheel works normally.
 *
 * This prevents the common demo-breaking scenario where a user scrolls a form and
 * accidentally changes a numeric field they did not intend to interact with.
 */
export const noScrollWheel: React.HTMLAttributes<HTMLInputElement> = {
  onWheel: (event: React.WheelEvent<HTMLInputElement>) => {
    // If the input is not the document's active element the user is not
    // intentionally interacting with it — blur immediately so the browser
    // does not change the value.
    if (document.activeElement !== event.currentTarget) {
      event.currentTarget.blur();
    }
  },
};
