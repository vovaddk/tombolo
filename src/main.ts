import { setBusy } from './app/busy.ts';
import { Store } from './app/store.ts';
import { findCoast } from './core/coasts.ts';
import { steepness } from './core/spec.ts';
import { setUpAsk } from './ui/ask.ts';
import { setUpCoast } from './ui/coast.ts';
import { $ } from './ui/dom.ts';
import { Journey } from './ui/journey.ts';
import { setUpNames } from './ui/names.ts';
import { setUpBlock, setUpCut, setUpLift, setUpSaw } from './ui/places.ts';
import { showValues } from './ui/values.ts';

const store = new Store(location.search);
const news = $('news');

store.on('progress', () => {
  setBusy('plan', store.waiting);
  document.documentElement.style.setProperty('--cut', String(store.waiting ? store.progress : 1));
});
store.on('plan', showValues);
store.on('failed', () => {
  news.textContent = 'The map could not be worked out. Change a setting or reload the page to try again.';
  news.className = 'trouble';
});

const journey = new Journey(store, setUpNames(store));
setUpCoast(store);
const measure = setUpSaw(store, (millimetres) => journey.setSaw(millimetres));
const heights = setUpLift(store, (radians) => journey.turnBy(radians));
journey.onLabels = (labels, mark) => {
  heights.move(labels);
  measure(mark);
};
setUpCut(store);
setUpBlock(store);
setUpAsk(store);

// The address follows the map, and the result is read out, once the visitor pauses.
let first = true;
let pause = 0;
store.on('plan', ({ plan, figures, config }) => {
  if (!plan || !figures) return;
  news.className = 'quiet';
  if (first) {
    first = false;
    void journey.open();
    return;
  }
  clearTimeout(pause);
  pause = window.setTimeout(() => {
    history.replaceState(null, '', `${location.pathname}${store.address()}${location.hash}`);
    news.textContent = `${findCoast(config.coast)?.name}: ${plan.sheets.length} sheets, ${Math.round(plan.side)} mm square. ${steepness(figures.exaggeration)}. About ${figures.price.total} pounds.`;
  }, 500);
});

store.start();
