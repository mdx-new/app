# Governance

How decisions are made. The project is young, so this is deliberately short; it should grow
only when a real situation needs it.

## Promises that decisions may not break

1. **Self-hosting is complete.** Every feature in the product is in this repository, under
   the same licence, and works on your own machines. No licence keys, no paid-only switches.
2. **Your content stays yours.** Pages are plain files in your repository.
3. **The licence stays permissive.** The code is Apache-2.0. Contributors keep their
   copyright and sign only the [Developer Certificate of Origin](https://developercertificate.org/);
   there is no contributor licence agreement that would let anyone relicense their work.
4. **Nothing reports home** unless the person running it turns that on.

## Who decides

**Maintainers** review and merge changes and have the final say. Today the project owner is
the only maintainer.

## How a decision happens

- Small changes: open a pull request.
- Larger ones (a new feature, a new outside dependency, a change to file formats, the database
  or security rules): open an issue first and describe the problem. Allow a week for comments
  before the work is merged.
- A maintainer decides and says why, in the issue. Decisions that shape the design are written
  down in [`architecture/`](architecture/README.md) or [`product/`](product/README.md), so they
  can be found and argued with later.

## Becoming a maintainer

People who have made several good contributions and reviewed others' work with care may be
invited by the current maintainers.

## Conduct and security

See the [Code of Conduct](CODE_OF_CONDUCT.md) and the [security policy](SECURITY.md).
