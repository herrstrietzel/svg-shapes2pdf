export function generatePDFString(obj) {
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

    //console.log(objects);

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

    //console.log(pdf);

    return pdf;
}