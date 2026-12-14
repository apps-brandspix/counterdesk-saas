import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  AvatarStack,
  Button,
  FilterChipRail,
  GlassChip,
  ListCard,
  LoadingRows,
  OverlapHeroCard,
  PillButton,
  PillSearchBar,
  QuickActionBar,
  RadialSegmentedGauge,
  RatingBadge,
  SegmentedArcGauge,
  SegmentedProgress,
  SparkleDivider,
  SplitSpecPanel,
  StatTile,
  TileCard,
  TiltedLabelTag,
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

  it('renders PillButton, Button, and StatTile', () => {
    const btn = renderToStaticMarkup(
      React.createElement(Button, { variant: 'primary', withArrow: true }, 'Save'),
    );
    expect(btn).toContain('min-h-[48px]');
    expect(btn).toContain('Save');

    const pill = renderToStaticMarkup(
      React.createElement(PillButton, { variant: 'orange', withArrow: true }, 'Explore'),
    );
    expect(pill).toContain('Explore');

    const tile = renderToStaticMarkup(
      React.createElement(StatTile, { label: 'Open cards', value: 12, sublabel: '3 ready' }),
    );
    expect(tile).toContain('Open cards');
    expect(tile).toContain('12');
  });

  it('renders SegmentedArcGauge, GlassChip, OverlapHeroCard, AvatarStack, RatingBadge, TiltedLabelTag, SparkleDivider, ListCard, TileCard', () => {
    const gauge = renderToStaticMarkup(
      React.createElement(SegmentedArcGauge, {
        value: 6,
        max: 12,
        displayValue: '6/12',
        label: 'Done today',
        sublabel: '50% complete',
      }),
    );
    expect(gauge).toContain('role="progressbar"');
    expect(gauge).toContain('6/12');

    const aliasGauge = renderToStaticMarkup(
      React.createElement(RadialSegmentedGauge, { value: 3, max: 6, label: 'Halfway' }),
    );
    expect(aliasGauge).toContain('Halfway');

    const extra = renderToStaticMarkup(
      React.createElement(
        'div',
        null,
        React.createElement(GlassChip, { leader: true }, '98% synced'),
        React.createElement(AvatarStack, { names: ['Asha', 'Vikram'], headline: '98K+' }),
        React.createElement(RatingBadge, { score: '4.8', caption: 'Reviews' }),
        React.createElement(TiltedLabelTag, null, 'Welcome To'),
        React.createElement(SparkleDivider, { label: 'Presets' }),
        React.createElement(OverlapHeroCard, null, 'Hero'),
        React.createElement(ListCard, { title: 'Job 1', metric: '₹500', metricSublabel: '35% of goal' }),
        React.createElement(TileCard, { onCornerClick: () => undefined }, 'Tile'),
        React.createElement(QuickActionBar, { label: 'Quick add', onClick: () => undefined }),
        React.createElement(PillSearchBar, {
          value: '',
          onChange: () => undefined,
          placeholder: 'Search...',
          ariaLabel: 'Search items',
        }),
        React.createElement(FilterChipRail, {
          options: [{ key: 'all', label: 'All', count: 5 }],
          value: 'all',
          onChange: () => undefined,
        }),
        React.createElement(SplitSpecPanel, { spec: 'Spec pane' }, 'Detail pane'),
      ),
    );
    expect(extra).toContain('98% synced');
    expect(extra).toContain('98K+');
    expect(extra).toContain('4.8');
    expect(extra).toContain('Welcome To');
    expect(extra).toContain('35% of goal');
  });
});
