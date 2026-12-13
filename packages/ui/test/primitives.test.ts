import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Button, LoadingRows, SegmentedProgress, StatTile } from '../src/primitives.js';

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
});
