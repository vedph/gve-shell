import { FeatureValueSvgMap, LabeledId } from '@myrmidon/gve-core';

/**
 * Mock values for the r_hints feature, from the entries of thesaurus
 * snapshot-feat-values@en with prefix `r_hints:` in the seed profile of the
 * Cadmus GVE API.
 */
export const MOCK_HINT_VALUES: LabeledId[] = [
  { id: 'diagonal-stroke-down', label: 'diagonal stroke down' },
  { id: 'diagonal-stroke-up', label: 'diagonal stroke up' },
  { id: 'cross-stroke', label: 'cross stroke' },
  { id: 'horizontal-stroke', label: 'horizontal stroke' },
  { id: 'vertical-stroke', label: 'vertical stroke' },
  { id: 'hamburger', label: 'hamburger' },
  { id: 'hotdog', label: 'hotdog' },
  { id: 'pie', label: 'pie' },
  { id: 'slash-double', label: 'double slash' },
  { id: 'backslash-double', label: 'double backslash' },
  { id: 'equals-tilted-up', label: 'tilted up equals' },
  { id: 'scribble-wavy', label: 'scribble (wavy)' },
  { id: 'hook-top-right', label: 'hook top right' },
  { id: 'box', label: 'box' },
  { id: 'filled-box', label: 'filled box' },
  { id: 'bowl', label: 'bowl' },
  { id: 'line-bottom', label: 'line - bottom' },
  { id: 'line-bottom-dotted', label: 'line - bottom dotted' },
  { id: 'line-top', label: 'line - top' },
  { id: 'line-top-dotted', label: 'line - top dotted' },
  { id: 'line-left', label: 'line - left' },
  { id: 'line-right', label: 'line - right' },
  { id: 'bracket-left', label: 'bracket left' },
  { id: 'bracket-right', label: 'bracket right' },
  { id: 'bracket-square-left', label: 'square bracket left' },
  { id: 'bracket-square-right', label: 'square bracket right' },
  { id: 'dotless-exclamation', label: 'dotless exclamation' },
  { id: 'i-dot', label: 'i-dot' },
  { id: 'umlaut', label: 'umlaut' },
  { id: 'half-psi', label: 'half-psi' },
  { id: 'snake', label: 'snake' },
  { id: 'snake-left', label: 'snake left' },
  { id: 'snake-right', label: 'snake right' },
  { id: 'snake-callout', label: 'snake (callout)' },
  { id: 'note-above', label: 'note (above)' },
  { id: 'note-interlinear-above', label: 'note (interlinear above)' },
  { id: 'checkmark', label: 'checkmark' },
  { id: 'circle-dotted', label: 'circle (dotted)' },
  { id: 'nota-bene', label: 'nota bene' },
];

/**
 * Mock SVG codes for the values of the r_hints feature, from the hints in the
 * settings of the same seed profile (it.vedph.gve.snapshot).
 */
export const MOCK_HINT_SVGS: FeatureValueSvgMap = {
  'r_hints:diagonal-stroke-down':
    '<g>\n  <line x1="0" y1="0" x2="300" y2="100" stroke="{{r_fore-color}}" stroke-width="5" />\n</g>',
  'r_hints:diagonal-stroke-up':
    '<g>\n  <line x1="0" y1="100" x2="300" y2="0" stroke="{{r_fore-color}}" stroke-width="5" />\n</g>',
  'r_hints:cross-stroke':
    '<g>\n  <line x1="0" y1="0" x2="300" y2="100" stroke="{{r_fore-color}}" stroke-width="5" />\n  <line x1="0" y1="100" x2="300" y2="0" stroke="{{r_fore-color}}" stroke-width="5" />\n</g>',
  'r_hints:horizontal-stroke':
    '<g>\n  <rect x="0" y="0" width="300" height="100" fill="none" stroke="none"/>\n  <line x1="0" y1="50" x2="300" y2="50" stroke="{{r_fore-color}}" stroke-width="5" />\n</g>',
  'r_hints:vertical-stroke':
    '<g>\n  <rect x="0" y="0" width="300" height="100" fill="none" stroke="none"/>\n  <line x1="150" y1="0" x2="150" y2="100" stroke="{{r_fore-color}}" stroke-width="5" />\n</g>',
  'r_hints:hamburger':
    '<g>\n  <line x1="0" y1="0" x2="300" y2="0" stroke="{{r_fore-color}}" stroke-width="5" />\n  <line x1="0" y1="50" x2="300" y2="50" stroke="{{r_fore-color}}" stroke-width="5" />\n  <line x1="0" y1="100" x2="300" y2="100" stroke="{{r_fore-color}}" stroke-width="5" />\n</g>',
  'r_hints:hotdog':
    '<g>\n  <line x1="50" y1="0" x2="300" y2="0" stroke="{{r_fore-color}}" stroke-width="5" />\n  <line x1="0" y1="50" x2="250" y2="50" stroke="{{r_fore-color}}" stroke-width="5" />\n  <line x1="50" y1="100" x2="300" y2="100" stroke="{{r_fore-color}}" stroke-width="5" />\n</g>',
  'r_hints:pie':
    '<g><line x1="0" y1="80" x2="300" y2="80" stroke="{{r_fore-color}}" stroke-width="5"/><line x1="50" y1="96" x2="250" y2="96" stroke="{{r_fore-color}}" stroke-width="5"/></g>',
  'r_hints:slash-double':
    '<g><line x1="200" y1="5" x2="140" y2="95" stroke="{{r_fore-color}}" stroke-width="5" /><line x1="165" y1="5" x2="105" y2="95" stroke="{{r_fore-color}}" stroke-width="5" /></g>',
  'r_hints:backslash-double':
    '<g><line x1="105" y1="5" x2="165" y2="95" stroke="{{r_fore-color}}" stroke-width="5" /><line x1="140" y1="5" x2="200" y2="95" stroke="{{r_fore-color}}" stroke-width="5" /></g>',
  'r_hints:equals-tilted-up':
    '<g><path style="fill:{{r_fore-color}};stroke:{{r_fore-color}};stroke-width:8;stroke-dasharray:none" d="m 112.44015,46.346597 c 75.1197,-18.193194 75.1197,-18.193194 75.1197,-18.193194" /><path style="fill:{{r_fore-color}};stroke:{{r_fore-color}};stroke-width:8;stroke-dasharray:none" d="m 112.44015,72.0808 c 75.1197,-18.193191 75.1197,-18.193191 75.1197,-18.193191" /></g>',
  'r_hints:scribble-wavy':
    '<g><path d="m 101.71765,72.575516 c 0,-31.957318 0,-63.9146364 10.43942,-68.4799676 10.43943,-4.5653312 19.57393,9.1306626 19.57393,31.9573186 0,22.826656 -9.1345,45.653312 -1.30493,54.783974 7.82957,9.130663 24.79364,9.130663 30.01336,-9.130662 5.21971,-18.261325 0,-50.218643 10.43943,-52.501309 10.43942,-2.282666 16.96407,6.847997 15.65914,22.826656 -1.30493,15.978659 -7.82957,27.391987 -2.60986,29.674653 5.21972,2.282665 11.74436,-6.847997 14.35421,-41.087981" fill="none" stroke="{{r_fore-color}}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" /></g>',
  'r_hints:hook-top-right':
    '<g><path d="m 137.471,7.661 c 31.69,-3.888 48.224,-3.888 52.357,3.888 4.133,7.775 -48.224,67.387 -79.914,84.233" fill="none" stroke="{{r_fore-color}}" stroke-width="9.3" stroke-linecap="round" stroke-linejoin="round" /></g>',
  'r_hints:box':
    '<g>\n  <rect x="0" y="0" width="300" height="100" fill="none" stroke="{{r_fore-color}}" stroke-width="5" />\n</g>',
  'r_hints:filled-box':
    '<g>\n  <rect x="0" y="0" width="300" height="100" fill="{{color}}" fill-opacity="0.3" stroke="{{color}}" stroke-width="5" />\n</g>',
  'r_hints:bowl':
    '<g><path d="M 4.94,10.25 C 7.14,47.77 11.53,83.27 29.12,95.44 H 270.88 C 288.47,83.27 292.87,47.77 295.06,10.25" fill="none" stroke="{{r_fore-color}}" stroke-width="9" stroke-linecap="butt" stroke-linejoin="round" /></g>',
  'r_hints:line-bottom':
    '<g>\n  <rect x="0" y="0" width="300" height="100" fill="none" stroke="none"/>\n  <line x1="0" y1="100" x2="300" y2="100" stroke="{{r_fore-color}}" stroke-width="5" />\n</g>',
  'r_hints:line-bottom-dotted':
    '<g>\n  <rect x="0" y="0" width="300" height="100" fill="none" stroke="none"/>\n  <line x1="0" y1="100" x2="300" y2="100" stroke="{{r_fore-color}}" stroke-width="5" stroke-linecap="round" stroke-dasharray="0 16"/>\n</g>',
  'r_hints:line-top':
    '<g>\n  <rect x="0" y="0" width="300" height="100" fill="none" stroke="none"/>\n  <line x1="0" y1="0" x2="300" y2="0" stroke="{{r_fore-color}}" stroke-width="5" />\n</g>',
  'r_hints:line-top-dotted':
    '<g>\n  <rect x="0" y="0" width="300" height="100" fill="none" stroke="none"/>\n  <line x1="0" y1="0" x2="300" y2="0" stroke="{{r_fore-color}}" stroke-width="5" stroke-linecap="round" stroke-dasharray="0 16"/>\n</g>',
  'r_hints:line-left':
    '<g>\n  <rect x="0" y="0" width="300" height="100" fill="none" stroke="none"/>\n  <line x1="0" y1="0" x2="0" y2="100" stroke="{{r_fore-color}}" stroke-width="5" />\n</g>',
  'r_hints:line-right':
    '<g>\n  <rect x="0" y="0" width="300" height="100" fill="none" stroke="none"/>\n  <line x1="300" y1="0" x2="300" y2="100" stroke="{{r_fore-color}}" stroke-width="5" />\n</g>',
  'r_hints:bracket-left':
    '<g>\n<rect x="0" y="0" width="300" height="100" fill="none" stroke="none"/>\n<path d="m 3.56006,49.999974 q 0,12.676253 4.05023,22.783563 4.05023,10.107306 11.36541,18.656405 h 9.46424 v -0.421105 q -3.1823,-2.905852 -6.36461,-7.117229 -3.22363,-4.169265 -5.662,-9.349266 -2.56244,-5.390561 -4.05023,-11.370725 -1.52918,-5.980156 -1.52918,-13.181614 0,-6.906658 1.52918,-13.139503 1.52912,-6.232838 4.05023,-11.412841 2.60371,-5.348446 5.662,-9.349259 3.01697,-4.042924 6.36461,-7.1172293 V 8.56006 H 18.9757 Q 11.66052,17.109159 7.61029,27.216469 3.56006,37.323779 3.56006,50.000032 Z" style="fill:{{r_fore-color}};stroke:{{r_fore-color}};stroke-width:7;stroke-opacity:1" />\n</g>',
  'r_hints:bracket-right':
    '<g>\n<rect x="0" y="0" width="300" height="100" fill="none" stroke="none"/>\n<path d="m 296.43994,49.999971 q 0,12.676253 -4.05023,22.783563 -4.05023,10.107306 -11.36541,18.656405 h -9.46424 v -0.421105 q 3.1823,-2.905852 6.36461,-7.117229 3.22363,-4.169265 5.662,-9.349266 2.56244,-5.390561 4.05023,-11.370725 1.52918,-5.980156 1.52918,-13.181614 0,-6.906658 -1.52918,-13.139503 -1.52912,-6.232838 -4.05023,-11.412841 -2.60371,-5.348446 -5.662,-9.349259 -3.01697,-4.042924 -6.36461,-7.1172288 V 8.5600575 h 9.46424 q 7.31518,8.5490985 11.36541,18.6564085 4.05023,10.10731 4.05023,22.783563 z" style="fill:{{r_fore-color}};stroke:{{r_fore-color}};stroke-width:7;stroke-opacity:1" />\n</g>',
  'r_hints:bracket-square-left':
    '<g><rect x="0" y="0" width="300" height="100" fill="none" stroke="none"/><path d="M 3.56006,8.56006 V 91.43994 H 18.9757 L 33.873708,91.479598 10.92467,91.018835 V 8.981165 l 10.354846,-0.3071754 13.054955,0.039658 z" style="fill:{{r_fore-color}};stroke:{{r_fore-color}};stroke-width:7;stroke-opacity:1" /></g>',
  'r_hints:bracket-square-right':
    '<g><rect x="0" y="0" width="300" height="100" fill="none" stroke="none"/><path d="M 296.85194,8.56006 V 91.43994 H 281.4363 L 266.538292,91.479598 289.48733,91.018835 V 8.981165 L 279.132484,8.6739896 266.077529,8.7136476 Z" style="fill:{{r_fore-color}};stroke:{{r_fore-color}};stroke-width:7;stroke-opacity:1" /></g>',
  'r_hints:dotless-exclamation':
    '<g><rect style="fill:{{r_fore-color}};stroke-width:5;stroke-linecap:round" width="14.5" height="74" x="142" y="2" /></g>',
  'r_hints:i-dot':
    '<g>\n  <circle\n     style="fill:{{r_fore-color}};fill-opacity:1;stroke:none;stroke-width:5;stroke-linecap:round;stroke-opacity:1"\n     cx="150"\n     cy="9"\n     r="9" />\n</g>',
  'r_hints:umlaut':
    '<g>\n<circle\n  style="fill:{{r_fore-color}};fill-opacity:1;stroke:none;stroke-width:5;stroke-linecap:round;stroke-opacity:1"\n  cx="170"\n  cy="9"\n  r="9" />\n<circle\n  style="fill:{{r_fore-color}};fill-opacity:1;stroke:none;stroke-width:5;stroke-linecap:round;stroke-opacity:1"\n  cx="129"\n  cy="9"\n  r="9" />\n</g>',
  'r_hints:half-psi':
    '<g>\n  <path\n     style="fill:none;fill-opacity:1;stroke:{{r_fore-color}};stroke-width:5.04942;stroke-opacity:1"\n     d="M 150,0 V 100"\n     />\n  <path\n     style="fill:none;fill-opacity:1;stroke:{{r_fore-color}};stroke-width:4.70823;stroke-linecap:round;stroke-opacity:1"\n     d="m 152.09414,34.999888 11.93025,-11.63501 a 30.931452,30.496454 0 0 0 5.68666,-7.604445 l 4.43347,-8.4004413 a 8.2686977,8.1524124 0 0 1 2.87164,-3.0995426 l 2.8897,-1.8269636 v 0"\n     />\n</g>',
  'r_hints:snake':
    '<g>\n  <path\n     style="fill:none;stroke:{{r_fore-color}};stroke-width:5"\n     d="M 197.68715,3.0148358 156.47518,14.039149 a 12.787826,12.680467 0 0 0 -9.33488,10.493488 l -6.78784,48.324095 a 14.545787,14.42367 0 0 1 -7.3582,10.627309 l -25.56877,14.045081 v 0"\n     />\n</g>',
  'r_hints:snake-left':
    '<g>\n  <rect x="0" y="0" width="300" height="100" fill="none" stroke="none"/>\n  <path\n     style="fill:none;stroke:{{r_fore-color}};stroke-width:5"\n     d="M 91.465289,2.7174008 50.253319,13.741714 a 12.787826,12.680467 0 0 0 -9.33488,10.493488 l -6.78784,48.324095 a 14.545787,14.42367 0 0 1 -7.3582,10.627309 L 1.2036293,97.231687 v 0"\n     />\n</g>',
  'r_hints:snake-right':
    '<g>\n  <rect x="0" y="0" width="300" height="100" fill="none" stroke="none"/>\n  <path\n     style="fill:none;stroke:{{r_fore-color}};stroke-width:5"\n     d="M 298.46529,3.0148358 257.25332,14.039149 a 12.787826,12.680467 0 0 0 -9.33488,10.493488 l -6.78784,48.324095 a 14.545787,14.42367 0 0 1 -7.3582,10.627309 l -25.56877,14.045081 v 0"\n     />\n</g>',
  'r_hints:snake-callout':
    '<g>\n  <path\n     style="fill:none;stroke:{{r_fore-color}};stroke-width:5"\n     d="m 197.78287,15.856525 -41.29892,9.551979 a 12.814808,10.986948 0 0 0 -9.35458,9.092047 L 140.32721,76.3708 a 14.576478,12.49734 0 0 1 -7.37373,9.207996 l -25.62272,12.169313 v 0"\n     id="path1" />\n  <text\n     xml:space="preserve"\n     fill="{{r_fore-color}}"\n     x="146"\n     y="12"\n     id="text1">{{note}}</text>\n</g>',
  'r_hints:note-above':
    '<g>\n  <text id="placeholder" x="150" y="50" text-anchor="middle" dominant-baseline="middle" fill="{{r_fore-color}}" font-size="24">{{note}}</text>\n</g>',
  'r_hints:note-interlinear-above':
    '<g><text x="0" y="0" font-size="14" fill="{{r_fore-color}}" id="placeholder">{{note}}</text></g>',
  'r_hints:checkmark':
    '<g><path d="M 101.521975 48.841189 C 107.062322 59.521266 113.987753 78.211400 118.143012 92.896506 127.838617 71.536352 145.844740 39.496122 170.776295 18.135968 181.856986 8.790901 191.552591 3.450863 198.478023 8.790901" fill="none" stroke="{{r_fore-color}}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" /></g>',
  'r_hints:circle-dotted':
    '<g><circle cx="150" cy="50" r="46" fill="none" stroke="{{r_fore-color}}" stroke-width="8" /><circle cx="150" cy="50" r="5" fill="{{r_fore-color}}" /></g>',
  'r_hints:nota-bene':
    '<g><path d="m 111.488,31.589 v 28.837 l 5.926,2.403 17.779,-58.876 7.111,42.054 c 9.482,-20.426 28.446,-44.457 42.669,-26.434 9.482,12.016 -21.334,21.628 -21.334,21.628 23.705,2.403 33.187,32.442 16.593,48.062 -16.593,14.419 -52.15,0 -62.818,0" fill="none" stroke="{{r_fore-color}}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" /></g>',
};
