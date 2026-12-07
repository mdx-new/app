#!/usr/bin/env node
// Starts the command-line tool straight from its TypeScript source.
import { register } from 'tsx/esm/api';

register();
process.env.DOCS_BIN = '1';
await import('../src/main.ts');
