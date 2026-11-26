/**
 * In-process test runner for environments that cannot spawn child processes
 * (the DSH sandbox denies the `node --test` child spawn). Importing the files
 * registers their `node:test` cases in this process.
 */
import './core.test.mjs'
