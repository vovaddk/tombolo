export const $ = <T extends HTMLElement>(id: string): T => {
  const found = document.getElementById(id);
  if (!found) throw new Error(`No element with the id ${id}`);
  return found as T;
};

export function make<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

/** Fills a list box, and keeps it in step with the map. */
export function choices(id: string, options: { value: string; label: string }[], choose: (value: string) => void): (value: string) => void {
  const select = $<HTMLSelectElement>(id);
  select.replaceChildren(...options.map(({ value, label }) => new Option(label, value)));
  select.addEventListener('change', () => choose(select.value));
  return (value) => (select.value = value);
}
