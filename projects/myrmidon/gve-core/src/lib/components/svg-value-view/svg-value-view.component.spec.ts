import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/angular';

import { SvgValueViewComponent } from './svg-value-view.component';

describe('SvgValueViewComponent', () => {
  it('should show the SVG as an image with default size', async () => {
    await render(SvgValueViewComponent, {
      inputs: { svg: '<g/>', label: 'Box' },
    });
    const img = screen.getByRole('img', { name: 'Box' });
    // not prefixed by "unsafe:" by the sanitizer
    expect(img.getAttribute('src')).toMatch(/^data:image\/svg\+xml/);
    expect(img).toHaveStyle({ width: '150px', height: '50px' });
    expect(img).not.toHaveClass('pending');
  });

  it('should use size, view mode and pending', async () => {
    await render(SvgValueViewComponent, {
      inputs: {
        svg: '<g/>',
        label: 'Box',
        size: { width: 60, height: 30 },
        viewMode: 'stretch',
        pending: true,
      },
    });
    const img = screen.getByRole('img', { name: 'Box (not added yet)' });
    expect(img).toHaveStyle({ width: '60px', height: '30px' });
    expect(img).toHaveClass('pending');
    expect(decodeURIComponent(img.getAttribute('src')!)).toContain(
      'preserveAspectRatio="none"',
    );
  });

  it.each([undefined, '', '<g>'])(
    'should show nothing without valid SVG (%j)',
    async (svg) => {
      await render(SvgValueViewComponent, { inputs: { svg } });
      expect(screen.queryByRole('img')).toBeNull();
    },
  );
});
