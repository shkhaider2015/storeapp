import {
  amountToCollect,
  formatDateTime,
  formatMoney,
  formatNumber,
  type Locale,
  OrderDocument,
} from '@storeapp/shared';
import { type OrderItem } from '../../orders/entities/order-item.entity';
import { type Order } from '../../orders/entities/order.entity';
import { type StoreSettings } from '../../settings/store-settings.entity';
import { type Html, html, join } from './html';
import { DOCUMENT_TEXTS, PAYMENT_METHOD_TEXTS } from './texts';

export interface OrderPaper {
  store: Pick<
    StoreSettings,
    'brandNameEn' | 'brandNameUr' | 'addressEn' | 'addressUr' | 'contactEmail' | 'contactPhoneE164'
  >;
  order: Order;
  /** Without removed lines. */
  items: OrderItem[];
  /** Once it is booked. */
  shipment: { courierName: string; trackingNumber: string; parcels: number } | null;
}

/** Before a minus sign: keeps it in front of its number in an Urdu line. */
const LRM = '\u200e';

/** Latin letters and digits inside an Urdu line keep their own direction. */
const ltr = (text: string) => html`<bdi dir="ltr">${text}</bdi>`;

const row = (label: string, value: Html | string) =>
  html`<tr>
    <th scope="row">${label}</th>
    <td>${value}</td>
  </tr>`;

/** The page of a document; `renderers` turn it into a PDF. */
export function orderDocumentHtml(
  document: OrderDocument,
  paper: OrderPaper,
  locale: Locale,
): Html {
  return document === OrderDocument.INVOICE ? invoice(paper, locale) : packingSlip(paper, locale);
}

function invoice(paper: OrderPaper, locale: Locale): Html {
  const { order, items } = paper;
  const t = DOCUMENT_TEXTS[locale];
  const money = (paisa: number) => formatMoney(paisa, locale);
  const amount = (label: string, paisa: number) => paisa !== 0 && row(label, money(paisa));
  return page(
    paper,
    locale,
    t.invoice,
    html`<section class="parties">
        <div>
          <h2>${t.billTo}</h2>
          <p>
            ${order.contactName}<br />${ltr(order.contactPhoneE164)}
            ${order.contactEmail && html`<br />${ltr(order.contactEmail)}`}
          </p>
        </div>
        ${address(order, locale)}
      </section>
      <table class="items">
        <thead>
          <tr>
            <th>${t.item}</th>
            <th class="number">${t.quantity}</th>
            <th class="number">${t.price}</th>
            <th class="number">${t.amount}</th>
          </tr>
        </thead>
        <tbody>
          ${join(
            items.map(
              (item) =>
                html`<tr>
                  <td>${description(item, locale)}</td>
                  <td class="number">${formatNumber(item.quantity, locale)}</td>
                  <td class="number">${money(item.unitPrice)}</td>
                  <td class="number">${money(item.lineSubtotal)}</td>
                </tr>`,
            ),
          )}
        </tbody>
      </table>
      <table class="totals">
        <tbody>
          ${row(t.subtotal, money(order.subtotal))}
          ${order.discountTotal > 0 && row(t.discount, `${LRM}${money(-order.discountTotal)}`)}
          ${row(t.shipping, money(order.shippingFee))} ${amount(t.codFee, order.codFee)}
          ${amount(t.tax, order.taxTotal)}
          <tr class="total">
            <th scope="row">${t.total}</th>
            <td>${money(order.total)}</td>
          </tr>
          ${amount(t.paid, order.paidTotal)} ${amount(t.refunded, order.refundedTotal)}
          ${amount(t.toCollect, amountToCollect(order))}
        </tbody>
      </table>
      <p class="end">${t.thanks}</p>`,
  );
}

function packingSlip(paper: OrderPaper, locale: Locale): Html {
  const { order, items, shipment, store } = paper;
  const t = DOCUMENT_TEXTS[locale];
  const units = items.reduce((sum, item) => sum + item.quantity, 0);
  const contact = [store.contactPhoneE164, store.contactEmail].filter((c) => c !== null);
  return page(
    paper,
    locale,
    t.packingSlip,
    html`<section class="parties">
        ${address(order, locale)}
        ${
          shipment &&
          html`<div>
            <h2>${t.courier}</h2>
            <p>
              ${shipment.courierName}<br />${t.trackingNumber}: ${ltr(shipment.trackingNumber)}<br />
              ${t.parcels}: ${formatNumber(shipment.parcels, locale)}
            </p>
          </div>`
        }
      </section>
      <table class="items">
        <thead>
          <tr>
            <th>${t.item}</th>
            <th>${t.sku}</th>
            <th class="number">${t.quantity}</th>
          </tr>
        </thead>
        <tbody>
          ${join(
            items.map(
              (item) =>
                html`<tr>
                  <td>${description(item, locale)}</td>
                  <td>${ltr(item.sku)}</td>
                  <td class="number">${formatNumber(item.quantity, locale)}</td>
                </tr>`,
            ),
          )}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colspan="2">${t.units}</th>
            <td class="number">${formatNumber(units, locale)}</td>
          </tr>
        </tfoot>
      </table>
      ${
        contact.length > 0 &&
        html`<p class="end">
          ${t.contents} ${join(contact.map((c) => html`<span class="contact">${ltr(c)}</span> `))}
        </p>`
      }`,
  );
}

function address(order: Order, locale: Locale): Html {
  const city = locale === 'ur' ? order.shipCityNameUr : order.shipCityNameEn;
  const lines = [
    order.shipAddressLine1,
    order.shipAddressLine2,
    order.shipLandmark,
    order.shipArea,
  ];
  return html`<div>
    <h2>${DOCUMENT_TEXTS[locale].shipTo}</h2>
    <p>
      <strong>${order.shipFullName}</strong><br />
      ${join(lines.filter(Boolean).map((line) => html`<bdi>${line}</bdi><br />`))} ${city}
      ${order.shipPostalCode}<br />${ltr(order.shipPhoneE164)}
    </p>
  </div>`;
}

function description(item: OrderItem, locale: Locale): Html {
  const name = locale === 'ur' ? item.productNameUr : item.productNameEn;
  const options = item.variantOptions.map((option, i) => {
    const label = (locale === 'ur' && option.labelUr) || option.labelEn;
    // `50 ml` reads left to right in Urdu too.
    const text = option.unit ? ltr(`${label} ${option.unit}`) : html`<bdi>${label}</bdi>`;
    return html`${i > 0 && ' / '}${text}`;
  });
  return html`${name}${options.length > 0 && html`<small>${join(options)}</small>`}`;
}

function page(paper: OrderPaper, locale: Locale, title: string, body: Html): Html {
  const { store, order } = paper;
  const t = DOCUMENT_TEXTS[locale];
  const urdu = locale === 'ur';
  const brand = urdu ? store.brandNameUr : store.brandNameEn;
  const storeAddress = (urdu && store.addressUr) || store.addressEn;
  return html`<header>
      <div>
        <strong class="brand">${brand}</strong>
        ${storeAddress && html`<p>${storeAddress}</p>`}
        <p>
          ${store.contactPhoneE164 && ltr(store.contactPhoneE164)}
          ${store.contactEmail && ltr(store.contactEmail)}
        </p>
      </div>
      <div>
        <h1>${title}</h1>
        <table class="facts">
          <tbody>
            ${row(t.orderNumber, ltr(order.orderNumber))}
            ${row(t.orderDate, formatDateTime(order.createdAt, locale, 'date'))}
            ${row(t.paymentMethod, PAYMENT_METHOD_TEXTS[locale][order.paymentMethod])}
          </tbody>
        </table>
      </div>
    </header>
    <main>${body}</main>`;
}
