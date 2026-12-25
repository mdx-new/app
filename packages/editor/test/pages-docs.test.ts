import { describe } from 'vitest';
import { survivesEveryPageIn } from './pages.ts';

// The folders are split over two files so that they run side by side.
describe('round trip of the pages in this repository', () => {
  survivesEveryPageIn(['apps/docs', 'examples', 'design', 'product', '.']);
});
