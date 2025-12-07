export {
    abs, acos, asin, atan, atan2, ceil, cos, exp, floor, hypot,
    log, max, min, pow, random, round, sin, sqrt, tan, PI
} from './constants';


import { svgShapes2pdf } from './svgShapes2pdf_main';

export {svgShapes2pdf as svgShapes2pdf}

if (typeof window !== 'undefined') {
    window.svgShapes2pdf = svgShapes2pdf;
}
