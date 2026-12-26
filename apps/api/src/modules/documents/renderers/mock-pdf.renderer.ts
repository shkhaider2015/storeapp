import { textPdf } from '../../../core/pdf/text-pdf';
import { type PdfRenderer } from './pdf-renderer.interface';

/** Tests without a browser: a real PDF that only says what it stands for. */
export class MockPdfRenderer implements PdfRenderer {
  readonly name = 'mock';
  /** The pages it was given, the latest last. */
  readonly pages: string[] = [];

  render(html: string): Promise<Buffer> {
    this.pages.push(html);
    return Promise.resolve(textPdf(['MOCK DOCUMENT']));
  }
}
