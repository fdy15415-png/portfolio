// Keep the same two contacts even as the projected laptop screen appears under them.
export function bindTouch(surface, { enabled, drag, pinch, endPinch, look, resetLook }) {
  const fingers = new Map();
  let spacing = 0;
  let pinching = false;
  let dragging = false;

  function separation() {
    const [a, b] = fingers.values();
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  surface.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch' || !enabled() || event.target.closest('#back, dialog')) return;
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (fingers.size === 1) {
      look(event);
    } else if (fingers.size === 2) {
      resetLook();
      pinching = true;
      spacing = separation();
      // Capture on a stable ancestor. A pinch can hide the original touch target.
      for (const id of fingers.keys()) surface.setPointerCapture(id);
    }
  });

  surface.addEventListener('pointermove', event => {
    const finger = fingers.get(event.pointerId);
    if (!finger) return;
    const dx = event.clientX - finger.x;
    const dy = event.clientY - finger.y;
    if (!pinching && !dragging) {
      if (Math.hypot(dx, dy) < 5) return;
      dragging = true;
      // A drag ending on a lamp or folder must not also count as a tap.
      surface.setPointerCapture(event.pointerId);
    }
    finger.x = event.clientX;
    finger.y = event.clientY;
    if (fingers.size === 2) {
      const next = separation();
      pinch(next - spacing);
      spacing = next;
    } else if (!pinching) {
      if (!look(event)) drag(dx, dy);
    }
  });

  function release(event) {
    if (!fingers.delete(event.pointerId)) return;
    if (fingers.size === 2) spacing = separation();
    if (fingers.size) return;
    if (pinching) endPinch();
    pinching = dragging = false;
    resetLook();
  }
  surface.addEventListener('pointerup', release);
  surface.addEventListener('pointercancel', release);
}
