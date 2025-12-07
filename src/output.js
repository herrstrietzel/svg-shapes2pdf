// output helpers
export function getBlob(obj) {
    let pdfString = obj.generatePDFString();
    return new Blob([new TextEncoder().encode(pdfString)], { type: 'application/pdf' });
}

export function getURL(obj) {
    let blob = obj.getBlob();
    let url = URL.createObjectURL(blob);
    return url;
}