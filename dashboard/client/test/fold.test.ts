import assert from 'node:assert/strict'
import test from 'node:test'
import { expandedAttr, foldLabel } from '../src/lib/fold.ts'

test('foldLabel says Show when closed and Hide when open', () => {
  assert.equal(foldLabel(false, 'health, deploys and links'), 'Show health, deploys and links')
  assert.equal(foldLabel(true, 'health, deploys and links'), 'Hide health, deploys and links')
})

test('foldLabel works for the incident details fold', () => {
  assert.equal(foldLabel(false, 'details'), 'Show details')
  assert.equal(foldLabel(true, 'details'), 'Hide details')
})

test('expandedAttr returns the strings true and false', () => {
  assert.equal(expandedAttr(true), 'true')
  assert.equal(expandedAttr(false), 'false')
})
