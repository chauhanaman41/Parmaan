import { test } from 'node:test';
import assert from 'node:assert';
import { SCHEMAS, SCHEMA_KEYS, SHARED_INSTRUCTIONS } from '../src/schemas.mjs';

const EXPECTED_KEYS = [
  'loan_application', 'pan_card', 'bank_statement', 'payslip', 'rbi_circular',
  'sanction_letter', 'policy_schedule', 'claim_form', 'medical_bill', 'contract',
  'legal_notice', 'court_order',
];

test('schemas: exactly 12 typed schemas with the normative keys', () => {
  assert.equal(SCHEMA_KEYS.length, 12);
  assert.deepEqual([...SCHEMA_KEYS].sort(), [...EXPECTED_KEYS].sort());
});

function maxDepth(node, d = 0) {
  if (Array.isArray(node)) return node.reduce((m, x) => Math.max(m, maxDepth(x, d)), d);
  if (node && typeof node === 'object') {
    if (node.type === 'array') return maxDepth(node.items || {}, d + 1);
    if (node.properties) {
      return Object.values(node.properties).reduce((m, p) => Math.max(m, maxDepth(p, d + 1)), d + 1);
    }
    return d + 1;
  }
  return d;
}

test('schemas: every schema is structurally valid', () => {
  for (const key of SCHEMA_KEYS) {
    const def = SCHEMAS[key];
    assert.ok(def.schema, `${key} has schema`);
    assert.equal(def.schema.type, 'object', `${key} root object`);
    assert.ok(def.schema.properties, `${key} has properties`);
    assert.ok(Object.keys(def.schema.properties).length > 0, `${key} non-empty properties`);
    assert.ok(def.mode === 'basic' || def.mode === 'advanced', `${key} mode`);
    assert.equal(def.language, 'en-IN', `${key} language`);
    assert.ok(def.instructions.length > 0 && def.instructions.length <= 8000, `${key} instructions length`);
    assert.ok(def.instructions.includes(SHARED_INSTRUCTIONS.slice(0, 30)), `${key} shares instructions`);
    assert.ok(maxDepth(def.schema) <= 12, `${key} nesting ≤ 12`);
    assert.ok(JSON.stringify(def.schema).length < 1024 * 1024, `${key} size < 1 MiB`);
    // recurse: descriptions + enum values present
    const walk = (node) => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (node && typeof node === 'object') {
        if (node.type === 'array') {
          assert.ok(node.items, `${key} array has items`);
          walk(node.items);
          return;
        }
        if (node.properties) {
          for (const [p, sub] of Object.entries(node.properties)) {
            assert.ok(sub.description, `${key}.${p} has description`);
            assert.ok(sub.type, `${key}.${p} has type`);
            if (sub.enum) assert.ok(Array.isArray(sub.enum) && sub.enum.length > 0, `${key}.${p} enum values`);
            walk(sub);
          }
        }
      }
    };
    walk(def.schema);
  }
});
