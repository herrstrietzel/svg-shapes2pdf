import { getPathDataFromEl } from "./pathData/pathData_parse_els";

// Add an SVG path to the PDF
export function addSVGPath(obj, contents = [], {
    fill = null || obj.fill,
    stroke = null || obj.stroke,
    strokeWidth = null || obj.strokeWidth
} = {}) {


    contents.forEach(pathData => {

        let pdfContent = '';
        let width = obj.width;
        let height = obj.height;

        // check input type
        let type = pathData.includes('<svg') && pathData.includes('</svg') ? 'svg' : 'path';
        //let svgContent = '';

        if (type === 'path') {
            pdfContent += obj.svgPathToPDF(pathData, fill, stroke, strokeWidth);
        }

        else if ('svg') {
            // create temporary DOM element for style parsing
            let svg = new DOMParser().parseFromString(pathData, 'text/html').querySelector('svg');
            let wrap = document.createElement('div')
            wrap.style.cssText = `position:absolute; left:0; width:0; height:0; opacity:0;z-index:-1`;
            wrap.append(svg)

            // inherit page size from SVG viewBox
            let viewBox = svg.getAttribute('viewBox') ? svg.viewBox.baseVal : ''
            if (viewBox) {
                let { x, y } = viewBox;
                obj.left = x
                obj.top = y
                width = viewBox.width
                height = viewBox.height
                obj.contentWidth = width - obj.left - obj.right;
                obj.contentHeight = height - obj.top - obj.bottom;
            }

            let els = svg.querySelectorAll('path, polygon, polyline, line, circle, ellipse, rect')
            els.forEach(el => {

                let pathData = getPathDataFromEl(el, obj.normalizeOptions);
                //console.log('pathData:', pathData);

                //let pathData = el.getPathData({ normalize: true })
                //console.log(el, pathData);
                let style = window.getComputedStyle(el)

                let fill = obj.parseColor(style.fill) || obj.fill
                let stroke = obj.parseColor(style.stroke) || obj.stroke
                let strokeWidth = style.strokeWidth ? parseFloat(style.strokeWidth) : obj.strokeWidth

                pdfContent += obj.svgPathToPDF(pathData, fill, stroke, strokeWidth);
            })
            wrap.remove()
        }

        // add to page array
        obj.pages.push({ content: pdfContent, width, height });
    })

}
