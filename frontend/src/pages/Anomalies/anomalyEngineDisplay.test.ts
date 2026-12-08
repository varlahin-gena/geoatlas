import { describe, expect, it } from 'vitest';
import {
  anomalySkipRu,
  clampNumber,
  humanizeExclusionQuery,
  installProfileRu,
  thresholdsForSave,
} from './anomalyEngineDisplay';
import type { AnomalyThresholds } from '@/api/anomalies';

describe('anomalyEngineDisplay', () => {
  it('maps install profiles to RU', () => {
    expect(installProfileRu('medium')).toBe('средняя');
    expect(installProfileRu('high')).toBe('высокая');
    expect(installProfileRu('low')).toBe('низкая');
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
});
