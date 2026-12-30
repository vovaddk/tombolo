/** Says on the page itself whether something is still being worked out. Tests and styles wait for it. */
const reasons = new Set<string>();

export function setBusy(reason: string, busy: boolean): void {
  if (busy) reasons.add(reason);
  else reasons.delete(reason);
  document.documentElement.dataset.busy = reasons.size ? 'yes' : 'no';
}
