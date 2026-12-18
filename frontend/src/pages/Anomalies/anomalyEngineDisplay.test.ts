import { describe, expect, it } from 'vitest';
import {
  anomalySkipRu,
  clampNumber,
  engineChangeLines,
  engineDirtyParts,
  engineDirtySummaryRu,
  humanizeExclusionQuery,
  installProfileRu,
  thresholdImpactSummary,
  thresholdToneVsDefault,
  thresholdsForSave,
} from './anomalyEngineDisplay';
import type { AnomalyThresholds } from '@/api/anomalies';

describe('anomalyEngineDisplay', () => {
  it('maps capacity install profiles to RU size labels', () => {
    expect(installProfileRu('small')).toBe('малый');
    expect(installProfileRu('medium')).toBe('средний');
    expect(installProfileRu('large')).toBe('большой');
    expect(installProfileRu('low')).toBe('малый');
    expect(installProfileRu('high')).toBe('большой');
  });

  it('humanizes exclusion query tokens', () => {
    expect(humanizeExclusionQuery('city:Омск AND action=deny')).toContain('город');
    expect(humanizeExclusionQuery('city:Омск AND action=deny')).toContain('и');
  });

  it('maps skip reasons', () => {
    expect(anomalySkipRu('learning')).toMatch(/Привыкание/);
  });

  it('omits retired horizontal keys on save', () => {
    const t = {
      port_scan_ports: 50,
      horizontal_hosts: 40,
      horizontal_events: 80,
      surge_ratio: 5,
    } as Required<AnomalyThresholds>;
    const saved = thresholdsForSave(t);
    expect(saved).not.toHaveProperty('horizontal_hosts');
    expect(saved).not.toHaveProperty('horizontal_events');
    expect(saved.port_scan_ports).toBe(50);
  });

  it('clamps numbers safely', () => {
    expect(clampNumber('', 1, 10, 5)).toBe(5);
    expect(clampNumber('99', 1, 10, 5)).toBe(10);
    expect(clampNumber('0.07', 0, 1, 0.05, 0.01)).toBe(0.07);
  });

  it('tones thresholds vs defaults', () => {
    expect(thresholdToneVsDefault(60, 50)).toBe('softer');
    expect(thresholdToneVsDefault(40, 50)).toBe('stricter');
    expect(
      thresholdImpactSummary({ port_scan_ports: 60 }, { port_scan_ports: 50 }, ['port_scan_ports']),
    ).toMatch(/мягче/);
    expect(
      thresholdImpactSummary(
        { new_country_min: 8 },
        { new_country_min: 5 },
        ['new_country_min'],
      ),
    ).toMatch(/мягче/);
    expect(
      thresholdImpactSummary(
        { new_country_min: 999999 },
        { new_country_min: 5 },
        ['new_country_min'],
      ),
    ).toMatch(/почти не сработает/);
  });

  it('names the actual unsaved edits', () => {
    const lines = engineChangeLines(
      {
        enabled: true,
        scan_interval_min: 6,
        learning_days: 3,
        suppress_hours: 24,
      },
      {
        enabled: true,
        scan_interval_min: 5,
        learning_days: 3,
        suppress_hours: 24,
      },
      { port_scan_ports: 30, new_country_min: 5 },
      { port_scan_ports: 40, new_country_min: 5 },
      true,
    );
    expect(lines).toContain('Интервал 5 → 6 мин');
    expect(lines.some((line) => line.includes('40 → 30'))).toBe(true);
    expect(lines.some((line) => line.includes('new_country'))).toBe(false);
  });

  it('summarizes dirty parts in RU', () => {
    const parts = engineDirtyParts(
      {
        enabled: false,
        scan_interval_min: 5,
        learning_days: 3,
        suppress_hours: 24,
        exclusions: { port_scan: 'city:X' },
      },
      {
        enabled: true,
        scan_interval_min: 5,
        learning_days: 3,
        suppress_hours: 24,
        exclusions: {},
      },
      true,
    );
    expect(parts.engine).toBe(true);
    expect(parts.exclusions).toBe(true);
    expect(parts.thresholds).toBe(true);
    expect(engineDirtySummaryRu(parts)).toContain('движок');
    expect(engineDirtySummaryRu(parts)).toContain('исключения');
  });
});
