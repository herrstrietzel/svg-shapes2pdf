import { getBlob, getURL } from "./output"
import { generatePDFString } from "./output_pdfCode"
import { getStylePrologue, parseColor } from "./shapeStyles"
import { svgPathToPDF } from "./svgPathToPdf"
import { addSVGPath } from "./svgShapes2pdf_addPath"

export function Svg2pdfObj(props = {}) {
    Object.assign(this, props)
}


Svg2pdfObj.prototype.addSVGPath = function (
    contents = [],
    {
        fill = null || this.fill,
        stroke = null || this.stroke,
        strokeWidth = null || this.strokeWidth
    } = {}) {
    return addSVGPath(this, contents, { fill, stroke, strokeWidth })
}

/**
 * get shape styles and markup
 */
Svg2pdfObj.prototype.svgPathToPDF = function (
    pathData = [], fill = null, stroke = null, strokeWidth = 0
) {
    return svgPathToPDF(this, pathData, fill, stroke, strokeWidth)
}

Svg2pdfObj.prototype.getStylePrologue = function (fill = null, stroke = null, strokeWidth = 0
) {
    return getStylePrologue(fill, stroke, strokeWidth)
}

/**
 * final pdf markup 
 * and blob object URL
 */

Svg2pdfObj.prototype.generatePDFString = function () {
    return generatePDFString(this)
}

Svg2pdfObj.prototype.parseColor = function (color=null) {
    return parseColor(color)
}

Svg2pdfObj.prototype.getBlob = function () {
    return getBlob(this)
}

Svg2pdfObj.prototype.getURL = function () {
    return getURL(this)
}


/**
 * Core wrapper function
 */
export function svgShapes2pdf(content = [],
    {
        // DIN A4
        width = 595,
        height = 842,
        top = 0,
        right = 0,
        bottom = 0,
        left = 0,
        margins = null,
        fill = null,
        stroke = null,
        strokeWidth = null,
        pages = [],
        pdfOut=''
    } = {}
) {


    // pdf can't handle arcs or quadratic beziers
    let normalizeOptions={
        toAbsolute:true,
        quadraticToCubic:true,
        arcToCubic: true,
    }



    let props = { normalizeOptions, content, width, height, top, right, bottom, left, margins, fill, stroke, strokeWidth, pages, pdfOut }

    // create new object 
    let obj = new Svg2pdfObj(props);


    // normalize styles
    fill = obj.parseColor(fill) || [0, 0, 0, 1];
    stroke = obj.parseColor(stroke);
    strokeWidth = strokeWidth ? parseFloat(strokeWidth) : 0;


    if (margins) {
        [top, right, bottom, left] = margins;
    }

    let contentWidth = width - left - right;
    let contentHeight = height - top - bottom;
    Object.assign(obj, { width, height, top, right, left, bottom, fill, stroke, strokeWidth, contentWidth, contentHeight, content, pages })

    // auto content
    if (content) {
        if (!Array.isArray(content)) obj.content = [content]
        if (obj.content.length) {
            //console.log(obj.content);
            obj.addSVGPath(obj.content)
        }
    }


    return obj;

}