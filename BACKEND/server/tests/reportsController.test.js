const test = require('node:test');
const assert = require('node:assert/strict');

const { buildCsvContent } = require('../controllers/reportController');

test('buildCsvContent creates a CSV header and escapes values', () => {
  const columns = ['vehicle', 'driver', 'distance'];
  const rows = [
    { vehicle: 'ABC,123', driver: 'Jane "Doe"', distance: '10' },
  ];

  const csv = buildCsvContent(columns, rows);

  assert.ok(csv.startsWith('vehicle,driver,distance\n'));
  assert.ok(csv.includes('"ABC,123"'));
  assert.ok(csv.includes('"Jane ""Doe"""'));
  assert.ok(csv.includes('10'));
});

test('buildCsvContent handles empty rows gracefully', () => {
  const csv = buildCsvContent(['vehicle', 'status'], []);
  assert.equal(csv, 'vehicle,status\n');
});
