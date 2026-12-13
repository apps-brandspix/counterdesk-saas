import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  Button,
  FilterChipRail,
  LoadingRows,
  PillSearchBar,
  QuickActionBar,
  RadialSegmentedGauge,
  SegmentedProgress,
  SplitSpecPanel,
  StatTile,
} from '../src/primitives.js';

describe('@counterdesk/ui primitives', () => {
  it('renders LoadingRows with valid ARIA status role', () => {
    const html = renderToStaticMarkup(React.createElement(LoadingRows, { count: 2 }));
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-label="Loading"');
  });

  it('renders SegmentedProgress with valid ARIA progressbar attributes', () => {
    const html = renderToStaticMarkup(
      React.createElement(SegmentedProgress, { currentStep: 3, totalSteps: 5 }),
    );
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="3"');
    expect(html).toContain('aria-valuemax="5"');
    expect(html).toContain('aria-label="Step 3 of 5"');
  });

  it('renders primary Button and StatTile', () => {
    const btn = renderToStaticMarkup(
      React.createElement(Button, { variant: 'primary', withArrow: true }, 'Save'),
    );
    expect(btn).toContain('min-h-[48px]');
    expect(btn).toContain('Save');

    const tile = renderToStaticMarkup(
      React.createElement(StatTile, { label: 'Open cards', value: 12, sublabel: '3 ready' }),
    );
    expect(tile).toContain('Open cards');
    expect(tile).toContain('12');
  });

  it('renders RadialSegmentedGauge, QuickActionBar, PillSearchBar, FilterChipRail, and SplitSpecPanel', () => {
    const gauge = renderToStaticMarkup(
      React.createElement(RadialSegmentedGauge, {
        value: 6,
        max: 12,
        displayValue: '6/12',
        label: 'Done today',
        sublabel: '50% complete',
      }),
    );
    expect(gauge).toContain('role="progressbar"');
    expect(gauge).toContain('aria-valuenow="6"');
    expect(gauge).toContain('6/12');

    const quick = renderToStaticMarkup(
      React.createElement(QuickActionBar, { label: 'Quick add', onClick: () => undefined }),
    );
    expect(quick).toContain('Quick add');

    const search = renderToStaticMarkup(
      React.createElement(PillSearchBar, {
        value: '',
        onChange: () => undefined,
        placeholder: 'Search...',
        ariaLabel: 'Search items',
      }),
    );
    expect(search).toContain('aria-label="Search items"');

    const chips = renderToStaticMarkup(
      React.createElement(FilterChipRail, {
        options: [
          { key: 'all', label: 'All', count: 5 },
          { key: 'ready', label: 'Ready', count: 2 },
        ],
        value: 'all',
        onChange: () => undefined,
      }),
    );
    expect(chips).toContain('aria-pressed="true"');
    expect(chips).toContain('Ready');

    const split = renderToStaticMarkup(
      React.createElement(SplitSpecPanel, { spec: 'Spec pane' }, 'Detail pane'),
    );
    expect(split).toContain('Spec pane');
    expect(split).toContain('Detail pane');
  });
});
