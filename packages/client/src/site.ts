/** The one script of a published page. Pages are complete HTML and work without it. */
import { setUpAnalytics } from './analytics.ts';
import { setUpAsk } from './ask.ts';
import { setUpContent } from './content.ts';
import { setUpPlayground } from './playground.ts';
import { setUpShell } from './shell.ts';

setUpShell();
setUpContent();
setUpPlayground();
setUpAsk();
setUpAnalytics();
