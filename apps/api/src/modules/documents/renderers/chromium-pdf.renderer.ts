import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import type { Browser } from 'playwright-core';
import { AppConfig } from '../../../core/config/app-config.service';
import { type PdfRenderer } from './pdf-renderer.interface';

const TIMEOUT_MS = 15_000;

/**
 * Prints with Chromium, which shapes Nastaliq properly. One browser stays open; each document
 * gets a context of its own, without scripts and without network. Runs in the worker only.
 */
@Injectable()
export class ChromiumPdfRenderer implements PdfRenderer, OnApplicationShutdown {
  readonly name = 'chromium';
  private browser?: Promise<Browser>;

  constructor(private readonly config: AppConfig) {}

  async render(html: string): Promise<Buffer> {
    const browser = await this.open();
    const context = await browser.newContext({ javaScriptEnabled: false, offline: true });
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(TIMEOUT_MS);
      await page.setContent(html, { waitUntil: 'load' });
      return await page.pdf({
        format: 'A4',
        margin: { top: '14mm', bottom: '14mm', left: '14mm', right: '14mm' },
      });
    } finally {
      await context.close();
    }
  }

  async onApplicationShutdown(): Promise<void> {
    const browser = await this.browser?.catch(() => undefined);
    await browser?.close();
  }

  private open(): Promise<Browser> {
    this.browser ??= this.launch().catch((err: unknown) => {
      this.browser = undefined;
      throw err;
    });
    return this.browser;
  }

  private async launch(): Promise<Browser> {
    // Loaded with the first document: the api process never needs it.
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({
      channel: this.config.get('PDF_BROWSER_CHANNEL'),
      executablePath: this.config.get('PDF_BROWSER_PATH'),
      timeout: TIMEOUT_MS,
    });
    // After a crash the next document starts a new one.
    browser.on('disconnected', () => (this.browser = undefined));
    return browser;
  }
}
