/** Runs before the page is drawn, so saved choices never cause a flash or a jump. */
import { applyReading, readingChoices } from './reading.ts';

document.documentElement.classList.remove('no-js');
applyReading(readingChoices());
