/** Turns one HTML page into a PDF. Chosen by PDF_RENDERER. */
export interface PdfRenderer {
  readonly name: 'chromium' | 'mock';
  render(html: string): Promise<Buffer>;
}

export const PDF_RENDERER = Symbol('PDF_RENDERER');
