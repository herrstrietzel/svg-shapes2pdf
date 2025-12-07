import { getPathDataFromEl } from "./pathData/pathData_parse_els";

/**
 * Convert SVG path data to PDF commands with coordinate flipping
 * using SVG 2 getPathdata
 * Requires Jarek Foksa's pathdata polyfill – Firefox has native support!
 * https://github.com/jarek-foksa/path-data-polyfill
 * dist: https://cdn.jsdelivr.net/npm/path-data-polyfill@1.0.10/path-data-polyfill.min.js
 */
export function svgPathToPDF(obj, d, fill = null, stroke = null, strokeWidth = null) {

    let pathData = Array.isArray(d) ? d : '';
    //console.log('pathData', pathData);

    if (!pathData) {
        // create temporary path for parsing
        let path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', d)

        pathData = getPathDataFromEl(path, obj.normalizeOptions);

        //pathData = path.getPathData({ normalize: true });
        path.remove();
    }


    let pdfCommands = ''
    pathData.forEach(com => {
        let { type, values } = com;
        if (values.length) {
            // apply offset
            let xOff = obj.left;
            let yOff = obj.bottom + obj.contentHeight;

            for (let i = 1, l = values.length; i < l; i += 2) {
                values[i - 1] = +(xOff + values[i - 1]).toFixed(8);
                values[i] = +(yOff - values[i]).toFixed(8);
            }
        }
        pdfCommands += values.length ? `${values.join(' ')} ${type.toLowerCase()}\n` : 'h\n'
    })

    // default is black fill
    if (!stroke && !fill) {
        fill = [0, 0, 0, 1]
    }

    let { prologue, fillAndStroke } = obj.getStylePrologue({ fill, stroke, strokeWidth });
    let pathDataPdf = `${prologue}${pdfCommands}${fillAndStroke}`;

    return pathDataPdf;
}