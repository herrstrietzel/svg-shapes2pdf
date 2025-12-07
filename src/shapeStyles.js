// parse colors for rgb or cmyk inputs
export function parseColor(color = null) {
    if (!color || color === 'none' || color === 'transparent') return null;

    if (typeof color === 'string') {

        if (color === 'black') return [0, 0, 0, 1]
        if (color === 'white') return [0, 0, 0, 0]
        if (color === 'gray') return [0, 0, 0, 0.5]
        if (color === 'red') return [0, 1, 1, 0]

        color = color.split(/\(|\)/)[1].split(/,| /).filter(Boolean).map(Number)
        color = color.length === 3 ?
            color.map(c => +(c / 255).toFixed(3)) :
            color.map(c => +(c / 100).toFixed(3))
    }
    return color
}

export function getStylePrologue(
    {
        fill = null,
        stroke = null,
        strokeWidth = null
    } = {}
) {
    let obj = { fill, stroke, strokeWidth }
    let styles = [];

    for (let prop in obj) {
        let val = obj[prop];
        if (!val) continue;

        let def, suffix;
        if (prop != 'strokeWidth') {
            suffix = val.length === 3 ? 'rg' : 'k';
            if (prop === 'stroke') suffix = suffix.toUpperCase();
            def = `${val.join(' ')} ${suffix}`
        } else {
            suffix = 'w';
            def = `${val} ${suffix}`
        }

        styles.push(def)
    }

    // prologue for fill and strokes
    let fillAndStroke;
    if (fill && stroke) fillAndStroke = 'B';
    else if (fill) fillAndStroke = 'f*';
    else if (stroke) fillAndStroke = 'S*';
    fillAndStroke += `\n`;

    //styles.push(fillAndStroke)
    return { prologue: styles.join(`\n`) + `\n`, fillAndStroke }
    //return styles.join(`\n`) + `\n`;
}