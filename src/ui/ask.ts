/** The enquiry form. It checks the answers and says plainly that nothing is sent. */
import type { Store } from '../app/store.ts';
import { specification } from '../core/spec.ts';
import { $, make } from './dom.ts';

/** Local calendar day as yyyy-mm-dd. */
export const dayText = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export function setUpAsk(store: Store): void {
  const form = $<HTMLFormElement>('enquiry');
  const errors = $('errors');
  const done = $('done');
  const name = $<HTMLInputElement>('name');
  const email = $<HTMLInputElement>('email');
  const place = $<HTMLInputElement>('place');
  const placeRow = $('place-row');
  const date = $<HTMLInputElement>('date');
  const fields = [name, email, place, date];
  const touched = new Set<HTMLInputElement>();

  const real = () => form.elements.namedItem('what') instanceof RadioNodeList && (form.elements.namedItem('what') as RadioNodeList).value === 'real';
  const earliest = () => {
    const day = new Date();
    day.setDate(day.getDate() + 21);
    return dayText(day);
  };
  const showPlace = () => {
    placeRow.hidden = !real();
    place.required = real();
  };

  /** What is wrong with a field, or an empty text. */
  const problem = (field: HTMLInputElement): string => {
    const { validity } = field;
    const empty = field.required && field.value.trim() === '';
    if (field === name && empty) return 'Write your name, so we know whom to answer.';
    if (field === email && empty) return 'Write your email address, so we can answer.';
    if (field === email && !validity.valid) return 'This address looks incomplete. It should look like name@example.com.';
    if (field === place && real() && empty) return 'Name the place, or choose the invented coast above.';
    if (field === date && validity.badInput) return 'This is not a full date. Fill in the day, month and year, or leave it empty.';
    if (field === date && field.value && field.value < earliest()) return 'This is less than three weeks away. Choose a later date, or leave it empty.';
    return '';
  };
  const check = (field: HTMLInputElement): string => {
    const text = problem(field);
    const slot = $(`${field.id}-error`);
    if (slot.textContent !== text) slot.textContent = text;
    if (text) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
    const help = document.getElementById(`${field.id}-help`);
    const described = [text ? slot.id : '', help?.id ?? ''].filter(Boolean).join(' ');
    if (described) field.setAttribute('aria-describedby', described);
    else field.removeAttribute('aria-describedby');
    return text;
  };
  for (const field of fields) {
    // First look after the visitor has left the field; from then on, while typing.
    field.addEventListener('blur', () => {
      if (field.value === '' && !touched.has(field)) return;
      touched.add(field);
      check(field);
    });
    field.addEventListener('input', () => {
      if (touched.has(field)) check(field);
    });
  }
  form.addEventListener('change', showPlace);
  showPlace();
  date.min = earliest();

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const wrong = fields.map((field) => ({ field, text: field === place && !real() ? '' : check(field) })).filter(({ text }) => text);
    for (const field of fields) touched.add(field);
    errors.hidden = wrong.length < 2;
    errors.querySelector('h4')!.textContent = `${wrong.length} answers need another look`;
    errors.querySelector('ul')!.replaceChildren(
      ...wrong.map(({ field, text }) => {
        const item = make('li');
        const link = make('a', '', text);
        link.href = `#${field.id}`;
        link.addEventListener('click', (click) => {
          click.preventDefault();
          field.focus();
        });
        item.append(link);
        return item;
      }),
    );
    if (wrong.length > 0) {
      wrong[0].field.focus();
      return;
    }
    const { plan, figures, config } = store.state;
    const lines = plan && figures ? specification(config, plan, figures, new URL(store.address() || './', location.href).href.replace(/#.*$/, '')) : '';
    const extra = [real() ? `Place: ${place.value.trim()} (the coast above only shows the settings)` : '', date.value ? `Needed by: ${date.value}` : ''].filter(
      Boolean,
    );
    $('spec').textContent = [lines, ...extra].filter(Boolean).join('\n');
    $('done-text').textContent =
      `${name.value.trim()}, your answers are complete, and they have not left this page. The workshop is invented and has no inbox. You can keep the specification of your map.`;
    form.hidden = true;
    done.hidden = false;
    done.focus();
  });
  $('again').addEventListener('click', () => {
    done.hidden = true;
    form.hidden = false;
    name.focus();
  });
  const copy = $<HTMLButtonElement>('copy');
  copy.addEventListener('click', async () => {
    const spec = $('spec');
    try {
      await navigator.clipboard.writeText(spec.textContent ?? '');
      copy.textContent = 'Copied';
    } catch {
      getSelection()?.selectAllChildren(spec);
      copy.textContent = 'Selected: press Ctrl or ⌘ and C';
    }
    setTimeout(() => (copy.textContent = 'Copy the specification'), 3000);
  });
}
