/** Official PDF.js compatibility build, shared by private documents and finance. */
export async function loadPdfReader(){
 const [pdfjs,worker]=await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'),import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')]);
 pdfjs.GlobalWorkerOptions.workerSrc=worker.default;
 return pdfjs;
}
