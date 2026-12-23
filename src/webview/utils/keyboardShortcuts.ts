export function isEditableElement(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') {
    return false;
  }
  const el = target as { tagName?: string; isContentEditable?: boolean };
  const tag = el.tagName?.toUpperCase();
  return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || Boolean(el.isContentEditable);
}

export function isInteractiveActivationTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') {
    return false;
  }
  const el = target as {
    tagName?: string;
    getAttribute?: (name: string) => string | null;
    closest?: (selector: string) => unknown;
  };
  if (typeof el.closest === 'function') {
    return el.closest('button, a[href], [role="button"], [role="tab"], [role="radio"], summary') !== null;
  }
  const tag = el.tagName?.toUpperCase();
  const role = typeof el.getAttribute === 'function' ? el.getAttribute('role') : null;
  return (
    tag === 'BUTTON' ||
    tag === 'A' ||
    tag === 'SUMMARY' ||
    role === 'button' ||
    role === 'tab' ||
    role === 'radio'
  );
}
