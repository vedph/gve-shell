import { describe, expect, it } from 'vitest';

import { DEFAULT_SVG_VIEW_BOX, svgToDataUri, SvgViewMode } from './svg-data-uri';

const PREFIX = 'data:image/svg+xml;charset=utf-8,';

function parse(svg: string, mode?: SvgViewMode, background?: string): Element {
  const uri = svgToDataUri(svg, mode, background)!;
  expect(uri.startsWith(PREFIX)).toBe(true);
  const doc = new DOMParser().parseFromString(
    decodeURIComponent(uri.substring(PREFIX.length)),
    'image/svg+xml',
  );
  expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
  expect(doc.documentElement.namespaceURI).toBe('http://www.w3.org/2000/svg');
  expect(doc.documentElement.localName).toBe('svg');
  return doc.documentElement;
}

describe('svgToDataUri', () => {
  it.each([undefined, null, '', '  \n'])('should ignore empty code (%j)', (s) => {
    expect(svgToDataUri(s)).toBeUndefined();
  });

  it.each(['<g><line></g>', '<svg><g></svg>', '<g a="1" a="2"/>'])(
    'should ignore malformed code (%s)',
    (s) => {
      expect(svgToDataUri(s)).toBeUndefined();
    },
  );

  it('should wrap a fragment in the default view box', () => {
    const root = parse('<g><line x1="0" x2="300"/></g>');
    expect(root.getAttribute('viewBox')).toBe(DEFAULT_SVG_VIEW_BOX);
    expect(root.getAttribute('width')).toBe('100%');
    expect(root.getAttribute('height')).toBe('100%');
    expect(root.children).toHaveLength(1);
    expect(root.querySelector('g > line')).not.toBeNull();
  });

  it('should wrap a fragment with many roots, or using xlink', () => {
    expect(parse('<g/><g/>').children).toHaveLength(2);
    expect(parse('<use xlink:href="#a"/>').children).toHaveLength(1);
  });

  it('should keep the view box of a full SVG', () => {
    const root = parse(
      '<?xml version="1.0"?>\n<!-- c -->\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 20" width="5" height="10"><g/></svg>',
    );
    expect(root.getAttribute('viewBox')).toBe('0 0 10 20');
    expect(root.getAttribute('width')).toBe('100%');
    expect(root.querySelector('svg')).toBeNull();
  });

  it('should add missing namespaces to a full SVG', () => {
    const root = parse('<svg viewBox="0 0 1 1"><use xlink:href="#a"/></svg>');
    expect(root.getAttribute('viewBox')).toBe('0 0 1 1');
    expect(parse('<svg/>').children).toHaveLength(0);
  });

  it('should get a missing view box from the size', () => {
    expect(
      parse('<svg width="40px" height="20.5"/>').getAttribute('viewBox'),
    ).toBe('0 0 40 20.5');
    expect(
      parse('<svg width="100%" height="20"/>').getAttribute('viewBox'),
    ).toBe(DEFAULT_SVG_VIEW_BOX);
  });

  it('should fit according to the view mode', () => {
    const ratio = (mode?: SvgViewMode) =>
      parse('<g/>', mode).getAttribute('preserveAspectRatio');
    expect(ratio()).toBe('xMidYMid meet');
    expect(ratio('contain')).toBe('xMidYMid meet');
    expect(ratio('stretch')).toBe('none');
  });

  it('should have no background by default', () => {
    expect(parse('<g/>').getAttribute('style')).toBeNull();
  });

  it('should set the background of the whole image', () => {
    expect(parse('<g/>', 'contain', '#fff').getAttribute('style')).toBe(
      'background-color: #fff',
    );
    // keeping the style of the svg root
    expect(
      parse('<svg style="opacity: 0.5"><g/></svg>', 'contain', 'red').getAttribute(
        'style',
      ),
    ).toBe('opacity: 0.5; background-color: red');
  });

  it('should replace unresolved placeholders', () => {
    const root = parse(
      '<g stroke="{{r_fore-color}}"><path style="fill:{{ a ?? b }};stroke:{{c}}"/><text>{{note ?? x}}!</text></g>',
    );
    expect(root.querySelector('g')!.getAttribute('stroke')).toBe('currentColor');
    expect(root.querySelector('path')!.getAttribute('style')).toBe(
      'fill:currentColor;stroke:currentColor',
    );
    expect(root.querySelector('text')!.textContent).toBe('note!');
  });
});
