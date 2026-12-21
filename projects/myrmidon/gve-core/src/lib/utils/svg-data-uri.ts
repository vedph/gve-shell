/**
 * How an SVG is fitted into the rectangle displaying it:
 * - `contain`: the SVG gets the maximum size possible inside the rectangle
 * while keeping its proportions.
 * - `stretch`: the SVG fills the whole rectangle, shrinking or enlarging in
 * each direction as required, whatever its proportions.
 */
export type SvgViewMode = 'contain' | 'stretch';

/**
 * The size of the rectangle displaying an SVG, in pixels.
 */
export interface SvgViewSize {
  width: number;
  height: number;
}

/**
 * The view box used for SVG code which does not define its own coordinates
 * space, like a fragment with a `g` root. This is the 300x100 design box of
 * GVE hints, plus a margin for strokes and text lying on its edges.
 */
export const DEFAULT_SVG_VIEW_BOX = '-15 -15 330 130';

const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';

// an svg root, after any XML declaration, doctype, comments and whitespaces
const SVG_ROOT_REGEX =
  /^(?:\s|<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>]*>)*<svg(?=[\s/>])/i;

// {{name}} or {{name ?? other ?? ...}}, as in GVE rendition hints
const PLACEHOLDER_REGEX = /\{\{\s*([\w-]+)(?:\s*\?\?\s*[\w-]+)*\s*\}\}/g;

/**
 * Replace the unresolved placeholders in the specified element and its
 * descendants, which otherwise would make the affected shapes invisible:
 * those in attributes (typically colors) with `currentColor`, and those in
 * text with their (first) name.
 */
function replacePlaceholders(element: Element): void {
  for (const attr of Array.from(element.attributes)) {
    if (attr.value.includes('{{')) {
      attr.value = attr.value.replace(PLACEHOLDER_REGEX, 'currentColor');
    }
  }
  for (const node of Array.from(element.childNodes)) {
    if (node.nodeType === Node.ELEMENT_NODE) {
      replacePlaceholders(node as Element);
    } else if (node.nodeValue?.includes('{{')) {
      node.nodeValue = node.nodeValue.replace(PLACEHOLDER_REGEX, '$1');
    }
  }
}

/**
 * Get the view box from the numeric (or pixels) size of an SVG root element.
 */
function getViewBoxFromSize(root: Element): string | undefined {
  const [width, height] = ['width', 'height'].map((name) => {
    const m = /^\s*(\d*\.?\d+)(?:px)?\s*$/.exec(root.getAttribute(name) ?? '');
    return m ? +m[1] : 0;
  });
  return width && height ? `0 0 ${width} ${height}` : undefined;
}

/**
 * Convert SVG code into a data URI to be used as the source of an image
 * filling its container. As an image, the SVG is isolated from the page: it
 * can neither run scripts nor load external resources, and its IDs and
 * styles do not conflict with those of the page or of other SVGs.
 *
 * @param svg The SVG code: either a full document with an `svg` root, whose
 * view box (or size) is used; or just a fragment, like a `g` element, drawn
 * in the {@link DEFAULT_SVG_VIEW_BOX}. Unresolved placeholders like
 * `{{r_fore-color}}` are replaced with `currentColor` in attributes, and with
 * their name in text.
 * @param viewMode The view mode.
 * @param background The optional background color (a CSS color) of the
 * whole image, e.g. to keep a dark drawing visible on a dark surface which
 * cannot be styled (like a Monaco hover). The default is transparent.
 * @returns The data URI, or undefined if the code is empty or malformed.
 */
export function svgToDataUri(
  svg: string | null | undefined,
  viewMode: SvgViewMode = 'contain',
  background?: string,
): string | undefined {
  if (!svg?.trim()) {
    return undefined;
  }

  // ensure that there is an svg root with the required namespaces
  let code: string;
  const rootMatch = SVG_ROOT_REGEX.exec(svg);
  if (rootMatch) {
    const rest = svg.substring(rootMatch[0].length);
    const tag = /^[^>]*/.exec(rest)![0];
    code =
      '<svg' +
      (/\sxmlns\s*=/.test(tag) ? '' : ` xmlns="${SVG_NS}"`) +
      (/\sxmlns:xlink\s*=/.test(tag) ? '' : ` xmlns:xlink="${XLINK_NS}"`) +
      rest;
  } else {
    code = `<svg xmlns="${SVG_NS}" xmlns:xlink="${XLINK_NS}">${svg}</svg>`;
  }

  const doc = new DOMParser().parseFromString(code, 'image/svg+xml');
  // DOMParser does not throw on malformed XML: it returns a document
  // containing a parsererror element instead
  if (doc.getElementsByTagName('parsererror').length) {
    return undefined;
  }

  const root = doc.documentElement;
  replacePlaceholders(root);
  if (!root.getAttribute('viewBox')) {
    root.setAttribute(
      'viewBox',
      getViewBoxFromSize(root) ?? DEFAULT_SVG_VIEW_BOX,
    );
  }
  root.setAttribute('width', '100%');
  root.setAttribute('height', '100%');
  root.setAttribute(
    'preserveAspectRatio',
    viewMode === 'stretch' ? 'none' : 'xMidYMid meet',
  );
  // the background of the root element fills the whole image, including
  // the margins left by fitting the view box
  if (background) {
    const style = root.getAttribute('style');
    root.setAttribute(
      'style',
      (style ? style.replace(/;?\s*$/, '; ') : '') +
        `background-color: ${background}`,
    );
  }

  return (
    'data:image/svg+xml;charset=utf-8,' +
    encodeURIComponent(new XMLSerializer().serializeToString(root))
  );
}
