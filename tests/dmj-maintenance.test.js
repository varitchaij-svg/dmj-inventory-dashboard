import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../appsscript_complete.gs', import.meta.url), 'utf8');
function scriptFunction(name, bindings = {}) {
  const body = source.match(new RegExp(`function ${name}\\([\\s\\S]*?\\n}`))[0];
  return new Function(...Object.keys(bindings), body + '\nreturn ' + name)(...Object.values(bindings));
}

it('installs the hourly job once from a scheduled invocation', () => {
  const state = new Map();
  let schedules = 0;
  const bootstrap = scriptFunction('dmjStartMaintenance_', {
    PropertiesService: {getScriptProperties: () => ({
      getProperty: key => state.get(key) ?? null,
      setProperty: (key, value) => state.set(key, value),
    })},
    LockService: {getScriptLock: () => ({tryLock: () => true, releaseLock() {}})},
    ScriptApp: {
      getProjectTriggers: () => [],
      newTrigger(name) {
        expect(name).toBe('dmjMaintenanceHourly');
        return {timeBased: () => ({everyHours: hours => ({create() {
          expect(hours).toBe(1);
          schedules++;
        }})})};
      },
    },
  });
  bootstrap();
  expect(schedules).toBe(0);
  bootstrap({triggerUid: 'clock'});
  bootstrap({triggerUid: 'clock'});
  expect(schedules).toBe(1);
});

it('only counts aged pending LINE items as overdue', () => {
  const now = Date.parse('2026-12-28T08:00:00Z');
  const row = (hours, status) => [new Date(now - hours * 3600000), ...Array(6).fill(''), status];
  const ss = {getSheetByName: () => ({getLastRow: () => 5, getRange: () => ({getValues: () => [
    row(26, 'pending'), row(25, 'pending'), row(50, 'sent'), row(50, 'failed'),
  ]})})};
  const health = scriptFunction('dmjQueueHealth_', {
    SHEET_NOTI_QUEUE: 'queue', NOTI_COL: {CREATED: 2, STATUS: 9},
  });
  expect(health(ss, now)).toEqual({failed: 1, pending: 2, pendingOld: 1});
});

it('uses 26 hours from verified completion and handles old date-only records', () => {
  const overdue = scriptFunction('dmjBackupOverdue_');
  const last = '2026-12-27T23:07:00Z';
  expect(overdue('2026-12-29', last, '2026-12-28', Date.parse(last) + 25 * 3600000)).toBe(false);
  expect(overdue('2026-12-29', last, '2026-12-28', Date.parse(last) + 26 * 3600000)).toBe(true);
  expect(overdue('2026-12-29', null, '2026-12-28', Date.parse('2026-12-29T00:00:00+07:00'))).toBe(false);
  expect(overdue('2026-12-30', null, '2026-12-28', Date.parse('2026-12-30T02:00:00+07:00'))).toBe(true);
});
