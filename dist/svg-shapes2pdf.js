(function (exports) {
    'use strict';

    const {
        abs, acos, asin, atan, atan2, ceil, cos, exp, floor,
        log, hypot, max, min, pow, random, round, sin, sqrt, tan, PI
    } = Math;

    // output helpers
    function getBlob(obj) {
        let pdfString = obj.generatePDFString();
        return new Blob([new TextEncoder().encode(pdfString)], { type: 'application/pdf' });
    }

    function getURL(obj) {
        let blob = obj.getBlob();
        let url = URL.createObjectURL(blob);
        return url;
    }

    function generatePDFString(obj) {
        let pages = obj.pages;
        let pageObjects = [];
        let kidsIndices = [];

        let objectIndex = 3; // Pages start at object 3

        // Build page objects and content streams
        pages.forEach((page, i) => {
            let { content, width, height } = page;
            let contentLength = new TextEncoder().encode(content).length;

            // Store the page object index for /Kids reference
            kidsIndices.push(`${objectIndex} 0 R`);

            let pageObj = `<<\n/Type /Page\n/Parent 2 0 R\n/MediaBox [0 0 ${width} ${height}]\n/Contents ${objectIndex + 1} 0 R\n/Resources <<\n/Font <<\n/F1 <<\n/Type /Font\n/Subtype /Type1\n/BaseFont /Helvetica\n>>\n>>\n>>\n>>`;

            let contentObj = `<<\n/Length ${contentLength}\n>>\nstream\n${content}endstream`;

            pageObjects.push(pageObj);
            pageObjects.push(contentObj);

            objectIndex += 2; // Each page has 2 objects (page + content)
        });

        // Build objects array in order
        let objects = [
            // Object 1: Catalog
            '<<\n/Type /Catalog\n/Pages 2 0 R\n>>',

            // Object 2: Pages dictionary
            `<<\n/Type /Pages\n/Kids [${kidsIndices.join(' ')}]\n/Count ${pages.length}\n>>`,

            // Objects 3+: Pages and content streams
            ...pageObjects,
        ];

        // Start PDF output
        let pdf = `%PDF-1.4\n`;
        let xref = [];

        // Add all objects to PDF
        for (let i = 0; i < objects.length; i++) {
            xref.push(pdf.length);
            pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
        }

        // Add xref table
        pdf += `xref\n0 ${objects.length + 1}\n`;
        pdf += '0000000000 65535 f \n';
        for (let pos of xref) {
            pdf += `${String(pos).padStart(10, '0')} 00000 n \n`;
        }

        // Add trailer
        let xrefPos = pdf.length;
        let infoObjectNum = objects.length; // Info is the last object
        pdf += `trailer\n<<\n/Size ${objects.length + 1}\n/Root 1 0 R\n/Info ${infoObjectNum} 0 R\n>>\n`;
        pdf += `startxref\n${xrefPos}\n%%EOF`;

        return pdf;
    }

    // parse colors for rgb or cmyk inputs
    function parseColor(color = null) {
        if (!color || color === 'none' || color === 'transparent') return null;

        if (typeof color === 'string') {

            if (color === 'black') return [0, 0, 0, 1]
            if (color === 'white') return [0, 0, 0, 0]
            if (color === 'gray') return [0, 0, 0, 0.5]
            if (color === 'red') return [0, 1, 1, 0]

            color = color.split(/\(|\)/)[1].split(/,| /).filter(Boolean).map(Number);
            color = color.length === 3 ?
                color.map(c => +(c / 255).toFixed(3)) :
                color.map(c => +(c / 100).toFixed(3));
        }
        return color
    }

    function getStylePrologue(
        {
            fill = null,
            stroke = null,
            strokeWidth = null
        } = {}
    ) {
        let obj = { fill, stroke, strokeWidth };
        let styles = [];

        for (let prop in obj) {
            let val = obj[prop];
            if (!val) continue;

            let def, suffix;
            if (prop != 'strokeWidth') {
                suffix = val.length === 3 ? 'rg' : 'k';
                if (prop === 'stroke') suffix = suffix.toUpperCase();
                def = `${val.join(' ')} ${suffix}`;
            } else {
                suffix = 'w';
                def = `${val} ${suffix}`;
            }

            styles.push(def);
        }

        // prologue for fill and strokes
        let fillAndStroke;
        if (fill && stroke) fillAndStroke = 'B';
        else if (fill) fillAndStroke = 'f*';
        else if (stroke) fillAndStroke = 'S*';
        fillAndStroke += `\n`;

        return { prologue: styles.join(`\n`) + `\n`, fillAndStroke }

    }

    /**
     * convert cubic circle approximations
     * to more compact arcs
     */

    function pathDataArcsToCubics(pathData, {
        arcAccuracy = 1
    } = {}) {

        let pathDataCubic = [pathData[0]];
        for (let i = 1, len = pathData.length; i < len; i++) {

            let com = pathData[i];
            let comPrev = pathData[i - 1];
            let valuesPrev = comPrev.values;
            let valuesPrevL = valuesPrev.length;
            let p0 = { x: valuesPrev[valuesPrevL - 2], y: valuesPrev[valuesPrevL - 1] };

            if (com.type === 'A') {
                // add all C commands instead of Arc
                let cubicArcs = arcToBezier(p0, com.values, arcAccuracy);
                cubicArcs.forEach((cubicArc) => {
                    pathDataCubic.push(cubicArc);
                });
            }

            else {
                // add command
                pathDataCubic.push(com);
            }
        }

        return pathDataCubic

    }

    function pathDataQuadraticToCubic(pathData) {

        let pathDataQuadratic = [pathData[0]];
        for (let i = 1, len = pathData.length; i < len; i++) {

            let com = pathData[i];
            let comPrev = pathData[i - 1];
            let valuesPrev = comPrev.values;
            let valuesPrevL = valuesPrev.length;
            let p0 = { x: valuesPrev[valuesPrevL - 2], y: valuesPrev[valuesPrevL - 1] };

            if (com.type === 'Q') {
                pathDataQuadratic.push(quadratic2Cubic(p0, com.values));
            }

            else {
                // add command
                pathDataQuadratic.push(com);
            }
        }

        return pathDataQuadratic
    }

    /**
     * convert quadratic commands to cubic
     */
    function quadratic2Cubic(p0, values) {
        if (Array.isArray(p0)) {
            p0 = {
                x: p0[0],
                y: p0[1]
            };
        }
        let cp1 = {
            x: p0.x + 2 / 3 * (values[0] - p0.x),
            y: p0.y + 2 / 3 * (values[1] - p0.y)
        };
        let cp2 = {
            x: values[2] + 2 / 3 * (values[0] - values[2]),
            y: values[3] + 2 / 3 * (values[1] - values[3])
        };
        return ({ type: "C", values: [cp1.x, cp1.y, cp2.x, cp2.y, values[2], values[3]] });
    }

    /**
     * convert pathData to 
     * This is just a port of Dmitry Baranovskiy's 
     * pathToRelative/Absolute methods used in snap.svg
     * https://github.com/adobe-webplatform/Snap.svg/
     */

    function pathDataToAbsoluteOrRelative(pathData, toRelative = false, decimals = -1) {
        if (decimals >= 0) {
            pathData[0].values = pathData[0].values.map(val => +val.toFixed(decimals));
        }

        let M = pathData[0].values;
        let x = M[0],
            y = M[1],
            mx = x,
            my = y;

        for (let i = 1, len = pathData.length; i < len; i++) {
            let com = pathData[i];
            let { type, values } = com;
            let newType = toRelative ? type.toLowerCase() : type.toUpperCase();

            if (type !== newType) {
                type = newType;
                com.type = type;

                switch (type) {
                    case "a":
                    case "A":
                        values[5] = toRelative ? values[5] - x : values[5] + x;
                        values[6] = toRelative ? values[6] - y : values[6] + y;
                        break;
                    case "v":
                    case "V":
                        values[0] = toRelative ? values[0] - y : values[0] + y;
                        break;
                    case "h":
                    case "H":
                        values[0] = toRelative ? values[0] - x : values[0] + x;
                        break;
                    case "m":
                    case "M":
                        if (toRelative) {
                            values[0] -= x;
                            values[1] -= y;
                        } else {
                            values[0] += x;
                            values[1] += y;
                        }
                        mx = toRelative ? values[0] + x : values[0];
                        my = toRelative ? values[1] + y : values[1];
                        break;
                    default:
                        if (values.length) {
                            for (let v = 0; v < values.length; v++) {
                                values[v] = toRelative
                                    ? values[v] - (v % 2 ? y : x)
                                    : values[v] + (v % 2 ? y : x);
                            }
                        }
                }
            }

            let vLen = values.length;
            switch (type) {
                case "z":
                case "Z":
                    x = mx;
                    y = my;
                    break;
                case "h":
                case "H":
                    x = toRelative ? x + values[0] : values[0];
                    break;
                case "v":
                case "V":
                    y = toRelative ? y + values[0] : values[0];
                    break;
                case "m":
                case "M":
                    mx = values[vLen - 2] + (toRelative ? x : 0);
                    my = values[vLen - 1] + (toRelative ? y : 0);
                default:
                    x = values[vLen - 2] + (toRelative ? x : 0);
                    y = values[vLen - 1] + (toRelative ? y : 0);
            }

            if (decimals >= 0) {
                com.values = com.values.map(val => +val.toFixed(decimals));
            }
        }
        return pathData;
    }

    function pathDataToAbsolute(pathData, decimals = -1) {
        return pathDataToAbsoluteOrRelative(pathData, false, decimals)
    }

    /**
     * decompose/convert shorthands to "longhand" commands:
     * H, V, S, T => L, L, C, Q
     * reversed method: pathDataToShorthands()
     */

    function pathDataToLonghands(pathData, decimals = -1, test = true) {

        // analyze pathdata – if you're sure your data is already absolute skip it via test=false
        let hasRel=false;

        if (test) {
            let commandTokens = pathData.map(com => { return com.type }).join('');
            let hasShorthands = /[hstv]/gi.test(commandTokens);
            hasRel = /[astvqmhlc]/g.test(commandTokens);

            if (!hasShorthands) {
                return pathData;
            }
        }

        pathData = test && hasRel ? pathDataToAbsolute(pathData, decimals) : pathData;

        let pathDataLonghand = [];
        let comPrev = {
            type: "M",
            values: pathData[0].values
        };
        pathDataLonghand.push(comPrev);

        for (let i = 1, len = pathData.length; i < len; i++) {
            let com = pathData[i];
            let { type, values } = com;
            let valuesL = values.length;
            let valuesPrev = comPrev.values;
            let valuesPrevL = valuesPrev.length;
            let [x, y] = [values[valuesL - 2], values[valuesL - 1]];
            let cp1X, cp1Y, cpN1X, cpN1Y, cpN2X, cpN2Y, cp2X, cp2Y;
            let [prevX, prevY] = [
                valuesPrev[valuesPrevL - 2],
                valuesPrev[valuesPrevL - 1]
            ];
            switch (type) {
                case "H":
                    comPrev = {
                        type: "L",
                        values: [values[0], prevY]
                    };
                    break;
                case "V":
                    comPrev = {
                        type: "L",
                        values: [prevX, values[0]]
                    };
                    break;
                case "T":
                    [cp1X, cp1Y] = [valuesPrev[0], valuesPrev[1]];
                    [prevX, prevY] = [
                        valuesPrev[valuesPrevL - 2],
                        valuesPrev[valuesPrevL - 1]
                    ];
                    // new control point
                    cpN1X = prevX + (prevX - cp1X);
                    cpN1Y = prevY + (prevY - cp1Y);
                    comPrev = {
                        type: "Q",
                        values: [cpN1X, cpN1Y, x, y]
                    };
                    break;
                case "S":

                    [cp1X, cp1Y] = [valuesPrev[0], valuesPrev[1]];
                    [prevX, prevY] = [
                        valuesPrev[valuesPrevL - 2],
                        valuesPrev[valuesPrevL - 1]
                    ];

                    [cp2X, cp2Y] =
                        valuesPrevL > 2 && comPrev.type!=='A' ?
                            [valuesPrev[2], valuesPrev[3]] :
                            [prevX, prevY];

                    // new control points
                    cpN1X = 2 * prevX - cp2X;
                    cpN1Y = 2 * prevY - cp2Y;
                    cpN2X = values[0];
                    cpN2Y = values[1];
                    comPrev = {
                        type: "C",
                        values: [cpN1X, cpN1Y, cpN2X, cpN2Y, x, y]
                    };

                    break;
                default:
                    comPrev = {
                        type: type,
                        values: values
                    };
            }
            // round final longhand values
            if (decimals > -1) {
                comPrev.values = comPrev.values.map(val => { return +val.toFixed(decimals) });
            }

            pathDataLonghand.push(comPrev);
        }
        return pathDataLonghand;
    }

    /** 
     * convert arctocommands to cubic bezier
     * based on puzrin's a2c.js
     * https://github.com/fontello/svgpath/blob/master/lib/a2c.js
     * returns pathData array
    */

    function arcToBezier(p0, values, splitSegments = 1) {
        const TAU = PI * 2;
        let [rx, ry, rotation, largeArcFlag, sweepFlag, x, y] = values;

        if (rx === 0 || ry === 0) {
            return []
        }

        let phi = rotation ? rotation * TAU / 360 : 0;
        let sinphi = phi ? sin(phi) : 0;
        let cosphi = phi ? cos(phi) : 1;
        let pxp = cosphi * (p0.x - x) / 2 + sinphi * (p0.y - y) / 2;
        let pyp = -sinphi * (p0.x - x) / 2 + cosphi * (p0.y - y) / 2;

        if (pxp === 0 && pyp === 0) {
            return []
        }
        rx = abs(rx);
        ry = abs(ry);
        let lambda =
            pxp * pxp / (rx * rx) +
            pyp * pyp / (ry * ry);
        if (lambda > 1) {
            let lambdaRt = sqrt(lambda);
            rx *= lambdaRt;
            ry *= lambdaRt;
        }

        /** 
         * parametrize arc to 
         * get center point start and end angles
         */
        let rxsq = rx * rx,
            rysq = rx === ry ? rxsq : ry * ry;

        let pxpsq = pxp * pxp,
            pypsq = pyp * pyp;
        let radicant = (rxsq * rysq) - (rxsq * pypsq) - (rysq * pxpsq);

        if (radicant <= 0) {
            radicant = 0;
        } else {
            radicant /= (rxsq * pypsq) + (rysq * pxpsq);
            radicant = sqrt(radicant) * (largeArcFlag === sweepFlag ? -1 : 1);
        }

        let centerxp = radicant ? radicant * rx / ry * pyp : 0;
        let centeryp = radicant ? radicant * -ry / rx * pxp : 0;
        let centerx = cosphi * centerxp - sinphi * centeryp + (p0.x + x) / 2;
        let centery = sinphi * centerxp + cosphi * centeryp + (p0.y + y) / 2;

        let vx1 = (pxp - centerxp) / rx;
        let vy1 = (pyp - centeryp) / ry;
        let vx2 = (-pxp - centerxp) / rx;
        let vy2 = (-pyp - centeryp) / ry;

        // get start and end angle
        const vectorAngle = (ux, uy, vx, vy) => {
            let dot = +(ux * vx + uy * vy).toFixed(9);
            if (dot === 1 || dot === -1) {
                return dot === 1 ? 0 : PI
            }
            dot = dot > 1 ? 1 : (dot < -1 ? -1 : dot);
            let sign = (ux * vy - uy * vx < 0) ? -1 : 1;
            return sign * acos(dot);
        };

        let ang1 = vectorAngle(1, 0, vx1, vy1),
            ang2 = vectorAngle(vx1, vy1, vx2, vy2);

        if (sweepFlag === 0 && ang2 > 0) {
            ang2 -= PI * 2;
        }
        else if (sweepFlag === 1 && ang2 < 0) {
            ang2 += PI * 2;
        }

        let ratio = +(abs(ang2) / (TAU / 4)).toFixed(0) || 1;

        // increase segments for more accureate length calculations
        let segments = ratio * splitSegments;
        ang2 /= segments;
        let pathDataArc = [];

        // If 90 degree circular arc, use a constant
        // https://pomax.github.io/bezierinfo/#circles_cubic
        // k=0.551784777779014
        const angle90 = 1.5707963267948966;
        const k = 0.551785;
        let a = ang2 === angle90 ? k :
            (
                ang2 === -angle90 ? -k : 4 / 3 * tan(ang2 / 4)
            );

        let cos2 = ang2 ? cos(ang2) : 1;
        let sin2 = ang2 ? sin(ang2) : 0;
        let type = 'C';

        const approxUnitArc = (ang1, ang2, a, cos2, sin2) => {
            let x1 = ang1 != ang2 ? cos(ang1) : cos2;
            let y1 = ang1 != ang2 ? sin(ang1) : sin2;
            let x2 = cos(ang1 + ang2);
            let y2 = sin(ang1 + ang2);

            return [
                { x: x1 - y1 * a, y: y1 + x1 * a },
                { x: x2 + y2 * a, y: y2 - x2 * a },
                { x: x2, y: y2 }
            ];
        };

        for (let i = 0; i < segments; i++) {
            let com = { type: type, values: [] };
            let curve = approxUnitArc(ang1, ang2, a, cos2, sin2);

            curve.forEach((pt) => {
                let x = pt.x * rx;
                let y = pt.y * ry;
                com.values.push(cosphi * x - sinphi * y + centerx, sinphi * x + cosphi * y + centery);
            });
            pathDataArc.push(com);
            ang1 += ang2;
        }

        return pathDataArc;
    }

    /**
     * parse normalized
     */

    function normalizePathData(pathData = [],
        {
            toAbsolute = true,
            toLonghands = true,
            quadraticToCubic = false,
            arcToCubic = false,
            arcAccuracy = 2,
        } = {},

        {
            hasRelatives = true, hasShorthands = true, hasQuadratics = true, hasArcs = true, testTypes = false
        } = {}
    ) {

        // pathdata properties - test= true adds a manual test 
        if (testTypes) {

            let commands = Array.from(new Set(pathData.map(com => com.type))).join('');
            hasRelatives = /[lcqamts]/gi.test(commands);
            hasQuadratics = /[qt]/gi.test(commands);
            hasArcs = /[a]/gi.test(commands);
            hasShorthands = /[vhst]/gi.test(commands);
            isPoly = /[mlz]/gi.test(commands);
        }

        /**
         * normalize:
         * convert to all absolute
         * all longhands
         */

        if ((hasQuadratics && quadraticToCubic) || (hasArcs && arcToCubic)) {
            toLonghands = true;
            toAbsolute = true;
        }

        if (hasRelatives && toAbsolute) pathData = pathDataToAbsoluteOrRelative(pathData, false);
        if (hasShorthands && toLonghands) pathData = pathDataToLonghands(pathData, -1, false);
        if (hasArcs && arcToCubic) pathData = pathDataArcsToCubics(pathData, arcAccuracy);
        if (hasQuadratics && quadraticToCubic) pathData = pathDataQuadraticToCubic(pathData);

        return pathData;

    }

    function parsePathDataNormalized(d,
        {
            // necessary for most calculations
            toAbsolute = true,
            toLonghands = true,

            // not necessary unless you need cubics only
            quadraticToCubic = false,

            // mostly a fallback if arc calculations fail      
            arcToCubic = false,
            // arc to cubic precision - adds more segments for better precision     
            arcAccuracy = 4,
        } = {}
    ) {

        let pathDataObj = parsePathDataString(d);
        let { hasRelatives, hasShorthands, hasQuadratics, hasArcs } = pathDataObj;
        let pathData = pathDataObj.pathData;

        // normalize
        pathData = normalizePathData(pathData,
            { toAbsolute, toLonghands, quadraticToCubic, arcToCubic, arcAccuracy },

            { hasRelatives, hasShorthands, hasQuadratics, hasArcs }
        );

        return pathData;
    }

    const commandSet = new Set([
        0x4D, 0x6D, 0x41, 0x61, 0x43, 0x63,
        0x4C, 0x6C, 0x51, 0x71, 0x53, 0x73,
        0x54, 0x74, 0x48, 0x68, 0x56, 0x76,
        0x5A, 0x7A
    ]);

    const paramCountsArr = new Uint8Array(128);
    // M starting point
    paramCountsArr[0x4D] = 2;
    paramCountsArr[0x6D] = 2;

    // A Arc
    paramCountsArr[0x41] = 7;
    paramCountsArr[0x61] = 7;

    // C Cubic Bézier
    paramCountsArr[0x43] = 6;
    paramCountsArr[0x63] = 6;

    // L Line To
    paramCountsArr[0x4C] = 2;
    paramCountsArr[0x6C] = 2;

    // Q Quadratic Bézier
    paramCountsArr[0x51] = 4;
    paramCountsArr[0x71] = 4;

    // S Smooth Cubic Bézier
    paramCountsArr[0x53] = 4;
    paramCountsArr[0x73] = 4;

    // T Smooth Quadratic Bézier
    paramCountsArr[0x54] = 2;
    paramCountsArr[0x74] = 2;

    // H Horizontal Line
    paramCountsArr[0x48] = 1;
    paramCountsArr[0x68] = 1;

    // V Vertical Line
    paramCountsArr[0x56] = 1;
    paramCountsArr[0x76] = 1;

    // Z Close Path
    paramCountsArr[0x5A] = 0;
    paramCountsArr[0x7A] = 0;

    function parsePathDataString(d, debug = true) {

        d = d.trim();

        const SPECIAL_SPACES = new Set([
            0x1680, 0x180E, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006,
            0x2007, 0x2008, 0x2009, 0x200A, 0x202F, 0x205F, 0x3000, 0xFEFF
        ]);

        const isSpace = (ch) => {
            return (ch === 0x20) || (ch === 0x002C) || // White spaces or comma
                (ch === 0x0A) || (ch === 0x0D) ||   // nl cr
                (ch === 0x2028) || (ch === 0x2029) || // Line terminators
                (ch === 0x09) || (ch === 0x0B) || (ch === 0x0C) || (ch === 0xA0) ||
                (ch >= 0x1680 && SPECIAL_SPACES.has(ch));
        };

        let i = 0, len = d.length;
        let lastCommand = "";
        let pathData = [];
        let itemCount = -1;
        let val = '';
        let wasE = false;
        let floatCount = 0;
        let valueIndex = 0;
        let maxParams = 0;
        let needsNewSegment = false;
        let foundCommands = new Set([]);

        // collect errors 
        let log = [];
        let feedback;

        const addSeg = () => {
            // Create new segment if needed before adding the minus sign
            if (needsNewSegment) {

                // sanitize implicit linetos
                if (lastCommand === 'M') lastCommand = 'L';
                else if (lastCommand === 'm') lastCommand = 'l';

                pathData.push({ type: lastCommand, values: [] });

                itemCount++;
                valueIndex = 0;
                needsNewSegment = false;
            }
        };

        const pushVal = (checkFloats = false) => {

            // regular value or float
            if (!checkFloats ? val !== '' : floatCount > 0) {

                // error: no first command
                if (debug && itemCount === -1) {

                    feedback = 'Pathdata must start with M command';
                    log.push(feedback);

                    // add M command to collect subsequent errors
                    lastCommand = 'M';
                    pathData.push({ type: lastCommand, values: [] });
                    maxParams = 2;
                    valueIndex = 0;
                    itemCount++;

                }

                if (lastCommand === 'A' || lastCommand === 'a') {
                    val = sanitizeArc();

                    pathData[itemCount].values.push(...val);

                } else {
                    // error: leading zeroes
                    if (debug && val[1] && val[1] !== '.' && val[0] === '0') {
                        feedback = `${itemCount}. command: Leading zeros not valid: ${val}`;
                        log.push(feedback);
                    }
                    pathData[itemCount].values.push(+val);
                }

                valueIndex++;
                val = '';
                floatCount = 0;

                // Mark that a new segment is needed if maxParams is reached
                needsNewSegment = valueIndex >= maxParams;

            }
        };

        const sanitizeArc = () => {

            let valLen = val.length;
            let arcSucks = false;

            // large arc and sweep
            if (valueIndex === 3 && valLen === 2) {

                val = [+val[0], +val[1]];
                arcSucks = true;
                valueIndex++;
            }

            // sweep and final
            else if (valueIndex === 4 && valLen > 1) {

                val = [+val[0], +val[1]];
                arcSucks = true;
                valueIndex++;
            }

            // large arc, sweep and final pt combined
            else if (valueIndex === 3 && valLen >= 3) {

                val = [+val[0], +val[1], +val.substring(2)];
                arcSucks = true;
                valueIndex += 2;
            }

            return !arcSucks ? [+val] : val;

        };

        const validateCommand = () => {

            if (itemCount > 0) {
                let lastCom = pathData[itemCount];
                let valLen = lastCom.values.length;

                if ((valLen && valLen < maxParams) || (valLen && valLen > maxParams) || ((lastCommand === 'z' || lastCommand === 'Z') && valLen > 0)) {
                    let diff = maxParams - valLen;
                    feedback = `${itemCount}. command of type "${lastCommand}": ${diff} values too few - ${maxParams} expected`;

                    let prevFeedback = log[log.length - 1];

                    if (prevFeedback !== feedback) {
                        log.push(feedback);
                    }
                }
            }
        };

        let isE = false;
        let isMinusorPlus = false;
        let isDot = false;

        while (i < len) {

            let charCode = d.charCodeAt(i);

            let isDigit = (charCode > 47 && charCode < 58);
            if (!isDigit) {
                isE = (charCode === 101 || charCode === 69);
                isMinusorPlus = (charCode === 45 || charCode === 43);
                isDot = charCode === 46;
            }

            /**
             * number related:
             * digit, e-notation, dot or -/+ operator
             */

            if (
                isDigit ||
                isMinusorPlus ||
                isDot ||
                isE
            ) {

                // minus or float/dot separated: 0x2D=hyphen; 0x2E=dot
                if (!wasE && (charCode === 0x2D || charCode === 0x2E)) {

                    // checkFloats changes condition for value adding
                    let checkFloats = charCode === 0x2E;

                    // new val
                    pushVal(checkFloats);

                    // new segment
                    addSeg();

                    // concatenated floats
                    if (checkFloats) {
                        floatCount++;
                    }
                }

                // regular splitting
                else {

                    addSeg();
                }

                val += d[i];

                // e/scientific notation in value
                wasE = isE;
                i++;
                continue;
            }

            /**
             * Separated by white space 
             */
            if ((charCode < 48 || charCode > 5759) && isSpace(charCode)) {

                // push value
                pushVal();

                i++;
                continue;
            }

            /**
             * New command introduced by
             * alphabetic A-Z character
             */
            if (charCode > 64) {

                // is valid command
                let isValid = commandSet.has(charCode);

                if (!isValid) {
                    feedback = `${itemCount}. command "${d[i]}" is not a valid type`;
                    log.push(feedback);
                    i++;
                    continue
                }

                // command is concatenated without whitespace
                if (val !== '') {
                    pathData[itemCount].values.push(+val);
                    valueIndex++;
                    val = '';
                }

                // check if previous command was correctly closed
                if (debug) validateCommand();

                lastCommand = d[i];
                maxParams = paramCountsArr[charCode];
                let isM = lastCommand === 'M' || lastCommand === 'm';
                let wasClosePath = itemCount > 0 && (pathData[itemCount].type === 'z' || pathData[itemCount].type === 'Z');

                foundCommands.add(lastCommand);

                // add omitted M command after Z
                if (wasClosePath && !isM) {
                    pathData.push({ type: 'm', values: [0, 0] });
                    itemCount++;
                }

                // init new command
                pathData.push({ type: lastCommand, values: [] });
                itemCount++;

                // reset counters
                floatCount = 0;
                valueIndex = 0;
                needsNewSegment = false;

                i++;
                continue;
            }

            // exceptions - prevent infinite loop
            if (!isDigit) {
                feedback = `${itemCount}. ${d[i]} is not a valid separarator or token`;
                log.push(feedback);
                val = '';
            }

            i++;

        }

        // final value
        pushVal();
        if (debug) validateCommand();

        // return error log
        if (debug && log.length) {
            feedback = 'Invalid path data:\n' + log.join('\n');
            if (debug === 'log') {
                console.log(feedback);
            } else {
                throw new Error(feedback)
            }
        }

        pathData[0].type = 'M';

        /**
         * check if absolute/relative or 
         * shorthands are present
         * to specify if normalization is required
         */

        let commands = Array.from(foundCommands).join('');
        let hasRelatives = /[lcqamts]/g.test(commands);
        let hasShorthands = /[vhst]/gi.test(commands);
        let hasArcs = /[a]/gi.test(commands);
        let hasQuadratics = /[qt]/gi.test(commands);

        return {
            pathData,
            hasRelatives,
            hasShorthands,
            hasQuadratics,
            hasArcs
        }

    }

    function stringifyPathData(pathData) {
        return pathData.map(com => { return `${com.type} ${com.values.join(' ')}` }).join(' ');
    }

    // retrieve pathdata from svg geometry elements
    function getPathDataFromEl(el,
        {
            quadraticToCubic = false,
            arcToCubic = false,
        } = {},
        stringify = false) {

        let pathData = [];
        let type = el.nodeName;
        let atts, attNames, d, x, y, width, height, r, rx, ry, cx, cy, x1, x2, y1, y2;
        let svg = el?.parentNode?.closest('svg') || null;

        // convert relative or absolute units 
        const svgElUnitsToPixel = (el, decimals = 9) => {

            let svg = el.nodeName !== "svg" ? el.parentNode.closest("svg") : el;

            // convert real life units to pixels
            const translateUnitToPixel = (value) => {

                if (value === null) {
                    return 0
                }

                let dpi = 96;
                let unit = value.match(/([a-z]+)/gi);
                unit = unit ? unit[0] : "";
                let val = parseFloat(value);
                let rat;

                // no unit - already pixes/user unit
                if (!unit) {
                    return val;
                }

                switch (unit) {
                    case "in":
                        rat = dpi;
                        break;
                    case "pt":
                        rat = (1 / 72) * 96;
                        break;
                    case "cm":
                        rat = (1 / 2.54) * 96;
                        break;
                    case "mm":
                        rat = ((1 / 2.54) * 96) / 10;
                        break;
                    // just a default approximation
                    case "em":
                    case "rem":
                        rat = 16;
                        break;
                    default:
                        rat = 1;
                }
                let valuePx = val * rat;
                return +valuePx.toFixed(decimals);
            };

            // svg width and height attributes
            let width = svg.getAttribute("width");
            width = width ? translateUnitToPixel(width) : 300;
            let height = svg.getAttribute("height");
            height = width ? translateUnitToPixel(height) : 150;

            let vB = svg.getAttribute("viewBox");
            vB = vB
                ? vB
                    .replace(/,/g, " ")
                    .split(" ")
                    .filter(Boolean)
                    .map((val) => {
                        return +val;
                    })
                : [];

            let w = vB.length ? vB[2] : width;
            let h = vB.length ? vB[3] : height;
            let scaleX = w / 100;
            let scaleY = h / 100;
            let scalRoot = sqrt((pow(scaleX, 2) + pow(scaleY, 2)) / 2);

            let attsH = ["x", "width", "x1", "x2", "rx", "cx", "r"];
            let attsV = ["y", "height", "y1", "y2", "ry", "cy"];

            let atts = el.getAttributeNames();
            atts.forEach((att) => {
                let val = el.getAttribute(att);
                let valAbs = val;
                if (attsH.includes(att) || attsV.includes(att)) {
                    let scale = attsH.includes(att) ? scaleX : scaleY;
                    scale = att === "r" && w != h ? scalRoot : scale;
                    let unit = val.match(/([a-z|%]+)/gi);
                    unit = unit ? unit[0] : "";
                    if (val.includes("%")) {
                        valAbs = parseFloat(val) * scale;
                    }

                    else {
                        valAbs = translateUnitToPixel(val);
                    }
                    el.setAttribute(att, +valAbs);
                }
            });
        };

        if (svg) {
            svgElUnitsToPixel(el);
        }

        const getAtts = (attNames) => {
            atts = {};
            attNames.forEach(att => {
                atts[att] = +el.getAttribute(att);
            });
            return atts
        };

        switch (type) {
            case 'path':
                d = el.getAttribute("d");
                pathData = parsePathDataNormalized(d, { quadraticToCubic, arcToCubic });
                break;

            case 'rect':
                attNames = ['x', 'y', 'width', 'height', 'rx', 'ry'];
                ({ x, y, width, height, rx, ry } = getAtts(attNames));

                if (!rx && !ry) {
                    pathData = [
                        { type: "M", values: [x, y] },
                        { type: "L", values: [x + width, y] },
                        { type: "L", values: [x + width, y + height] },
                        { type: "L", values: [x, y + height] },
                        { type: "Z", values: [] }
                    ];
                } else {

                    if (rx > width / 2) {
                        rx = width / 2;
                    }
                    if (ry > height / 2) {
                        ry = height / 2;
                    }
                    pathData = [
                        { type: "M", values: [x + rx, y] },
                        { type: "L", values: [x + width - rx, y] },
                        { type: "A", values: [rx, ry, 0, 0, 1, x + width, y + ry] },
                        { type: "L", values: [x + width, y + height - ry] },
                        { type: "A", values: [rx, ry, 0, 0, 1, x + width - rx, y + height] },
                        { type: "L", values: [x + rx, y + height] },
                        { type: "A", values: [rx, ry, 0, 0, 1, x, y + height - ry] },
                        { type: "L", values: [x, y + ry] },
                        { type: "A", values: [rx, ry, 0, 0, 1, x + rx, y] },
                        { type: "Z", values: [] }
                    ];
                }
                break;

            case 'circle':
            case 'ellipse':

                attNames = ['cx', 'cy', 'rx', 'ry', 'r'];
                ({ cx, cy, r, rx, ry } = getAtts(attNames));

                if (type === 'circle') {
                    r = r;
                    rx = r;
                    ry = r;
                } else {
                    rx = rx ? rx : r;
                    ry = ry ? ry : r;
                }

                pathData = [
                    { type: "M", values: [cx + rx, cy] },
                    { type: "A", values: [rx, ry, 0, 1, 1, cx - rx, cy] },
                    { type: "A", values: [rx, ry, 0, 1, 1, cx + rx, cy] },
                ];

                break;
            case 'line':
                attNames = ['x1', 'y1', 'x2', 'y2'];
                ({ x1, y1, x2, y2 } = getAtts(attNames));
                pathData = [
                    { type: "M", values: [x1, y1] },
                    { type: "L", values: [x2, y2] }
                ];
                break;
            case 'polygon':
            case 'polyline':

                let points = el.getAttribute('points').replaceAll(',', ' ').split(' ').filter(Boolean);

                for (let i = 0; i < points.length; i += 2) {
                    pathData.push({
                        type: (i === 0 ? "M" : "L"),
                        values: [+points[i], +points[i + 1]]
                    });
                }
                if (type === 'polygon') {
                    pathData.push({
                        type: "Z",
                        values: []
                    });
                }
                break;
        }

        // convert arcs and quadratics to cubic
        if (quadraticToCubic || arcToCubic) {
            pathData = normalizePathData(pathData, {
                quadraticToCubic,
                arcToCubic
            });
        }

        return stringify ? stringifyPathData(pathData) : pathData;

    }

    /**
     * Convert SVG path data to PDF commands with coordinate flipping
     * using SVG 2 getPathdata
     * Requires Jarek Foksa's pathdata polyfill – Firefox has native support!
     * https://github.com/jarek-foksa/path-data-polyfill
     * dist: https://cdn.jsdelivr.net/npm/path-data-polyfill@1.0.10/path-data-polyfill.min.js
     */
    function svgPathToPDF(obj, d, fill = null, stroke = null, strokeWidth = null) {

        let pathData = Array.isArray(d) ? d : '';

        if (!pathData) {
            // create temporary path for parsing
            let path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            path.setAttribute('d', d);

            pathData = getPathDataFromEl(path, obj.normalizeOptions);

            path.remove();
        }

        let pdfCommands = '';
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
            pdfCommands += values.length ? `${values.join(' ')} ${type.toLowerCase()}\n` : 'h\n';
        });

        // default is black fill
        if (!stroke && !fill) {
            fill = [0, 0, 0, 1];
        }

        let { prologue, fillAndStroke } = obj.getStylePrologue({ fill, stroke, strokeWidth });
        let pathDataPdf = `${prologue}${pdfCommands}${fillAndStroke}`;

        return pathDataPdf;
    }

    // Add an SVG path to the PDF
    function addSVGPath(obj, contents = [], {
        fill = obj.fill,
        stroke = obj.stroke,
        strokeWidth = obj.strokeWidth
    } = {}) {

        contents.forEach(pathData => {

            let pdfContent = '';
            let width = obj.width;
            let height = obj.height;

            // check input type
            let type = pathData.includes('<svg') && pathData.includes('</svg') ? 'svg' : 'path';

            if (type === 'path') {
                pdfContent += obj.svgPathToPDF(pathData, fill, stroke, strokeWidth);
            }

            else {
                // create temporary DOM element for style parsing
                let svg = new DOMParser().parseFromString(pathData, 'text/html').querySelector('svg');
                let wrap = document.createElement('div');
                wrap.style.cssText = `position:absolute; left:0; width:0; height:0; opacity:0;z-index:-1`;
                wrap.append(svg);

                // inherit page size from SVG viewBox
                let viewBox = svg.getAttribute('viewBox') ? svg.viewBox.baseVal : '';
                if (viewBox) {
                    let { x, y } = viewBox;
                    obj.left = x;
                    obj.top = y;
                    width = viewBox.width;
                    height = viewBox.height;
                    obj.contentWidth = width - obj.left - obj.right;
                    obj.contentHeight = height - obj.top - obj.bottom;
                }

                let els = svg.querySelectorAll('path, polygon, polyline, line, circle, ellipse, rect');
                els.forEach(el => {

                    let pathData = getPathDataFromEl(el, obj.normalizeOptions);

                    let style = window.getComputedStyle(el);

                    let fill = obj.parseColor(style.fill) || obj.fill;
                    let stroke = obj.parseColor(style.stroke) || obj.stroke;
                    let strokeWidth = style.strokeWidth ? parseFloat(style.strokeWidth) : obj.strokeWidth;

                    pdfContent += obj.svgPathToPDF(pathData, fill, stroke, strokeWidth);
                });
                wrap.remove();
            }

            // add to page array
            obj.pages.push({ content: pdfContent, width, height });
        });

    }

    function Svg2pdfObj(props = {}) {
        Object.assign(this, props);
    }

    Svg2pdfObj.prototype.addSVGPath = function (
        contents = [],
        {
            fill = this.fill,
            stroke = this.stroke,
            strokeWidth = this.strokeWidth
        } = {}) {
        return addSVGPath(this, contents, { fill, stroke, strokeWidth })
    };

    /**
     * get shape styles and markup
     */
    Svg2pdfObj.prototype.svgPathToPDF = function (
        pathData = [], fill = null, stroke = null, strokeWidth = 0
    ) {
        return svgPathToPDF(this, pathData, fill, stroke, strokeWidth)
    };

    Svg2pdfObj.prototype.getStylePrologue = function (fill = null, stroke = null, strokeWidth = 0
    ) {
        return getStylePrologue(fill)
    };

    /**
     * final pdf markup 
     * and blob object URL
     */

    Svg2pdfObj.prototype.generatePDFString = function () {
        return generatePDFString(this)
    };

    Svg2pdfObj.prototype.parseColor = function (color=null) {
        return parseColor(color)
    };

    Svg2pdfObj.prototype.getBlob = function () {
        return getBlob(this)
    };

    Svg2pdfObj.prototype.getURL = function () {
        return getURL(this)
    };

    /**
     * Core wrapper function
     */
    function svgShapes2pdf(content = [],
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
        };

        let props = { normalizeOptions, content, width, height, top, right, bottom, left, margins, fill, stroke, strokeWidth, pages, pdfOut };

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
        Object.assign(obj, { width, height, top, right, left, bottom, fill, stroke, strokeWidth, contentWidth, contentHeight, content, pages });

        // auto content
        if (content) {
            if (!Array.isArray(content)) obj.content = [content];
            if (obj.content.length) {

                obj.addSVGPath(obj.content);
            }
        }

        return obj;

    }

    if (typeof window !== 'undefined') {
        window.svgShapes2pdf = svgShapes2pdf;
    }

    exports.PI = PI;
    exports.abs = abs;
    exports.acos = acos;
    exports.asin = asin;
    exports.atan = atan;
    exports.atan2 = atan2;
    exports.ceil = ceil;
    exports.cos = cos;
    exports.exp = exp;
    exports.floor = floor;
    exports.hypot = hypot;
    exports.log = log;
    exports.max = max;
    exports.min = min;
    exports.pow = pow;
    exports.random = random;
    exports.round = round;
    exports.sin = sin;
    exports.sqrt = sqrt;
    exports.svgShapes2pdf = svgShapes2pdf;
    exports.tan = tan;

})(this["svg-shapes2pdf"] = this["svg-shapes2pdf"] || {});
