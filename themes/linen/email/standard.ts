import {
  type EmailContent,
  type EmailLayout,
  type EmailLink,
  html,
  type Html,
  renderText,
} from "@modulerjs/config/email";
import { COLORS, type EmailDesignOptions, FONT } from "./options.ts";

/**
 * Build a design with the name of the store above one light panel. It uses tables and inline styles, because many mailboxes still
 * ignore the rest.
 *
 * @param options The logo, the colours and the font of the store.
 * @returns The design.
 */
export function standardEmail(options: EmailDesignOptions = {}): EmailLayout {
  const colors = { ...COLORS, ...options.colors };
  const { logo, font = FONT } = options;
  const small = `font-size:13px;line-height:1.5;color:${colors.muted}`;
  const cell = `padding:12px 0;border-top:1px solid ${colors.line}`;

  const header = ({ store }: EmailContent) =>
    html`<a href="${store.url}" style="color:${colors.text};text-decoration:none">
      ${
        logo
          ? html`<img
              src="${new URL(logo.src, store.url).href}"
              alt="${store.name}"
              width="${logo.width}"
              height="${logo.height}"
              style="display:block;border:0"
            />`
          : html`<strong style="font-size:20px">${store.name}</strong>`
      }
    </a>`;

  const button = ({ label, url }: EmailLink) =>
    html`<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px">
      <tr>
        <td style="border-radius:8px;background:${colors.accent}">
          <a
            href="${url}"
            style="display:inline-block;padding:12px 24px;font-weight:600;color:${colors.onAccent};text-decoration:none"
            >${label}</a
          >
        </td>
      </tr>
    </table>`;

  const rows = (lines: Html[]) =>
    lines.length > 0 &&
    html`<table
      role="presentation"
      width="100%"
      cellpadding="0"
      cellspacing="0"
      style="margin:0 0 24px;border-bottom:1px solid ${colors.line}"
    >
      ${lines.map(
        (line) =>
          html`<tr>
            ${line}
          </tr>`,
      )}
    </table>`;

  const parcels = (email: EmailContent) =>
    rows(
      email.parcels.map(
        ({ label, url }) =>
          html`<td style="${cell}">
            ${url ? html`<a href="${url}" style="color:${colors.accent}">${label}</a>` : label}
          </td>`,
      ),
    );

  const items = (email: EmailContent) =>
    rows(
      email.items.map(
        ({ title, quantity }) =>
          html`<td style="${cell}">${title}</td>
            <td
              align="${email.direction === "rtl" ? "left" : "right"}"
              style="${cell};white-space:nowrap;color:${colors.muted}"
            >
              × ${quantity}
            </td>`,
      ),
    );

  const footer = ({ legalLinks, store }: EmailContent) =>
    html`${legalLinks.map(
        ({ label, url }) =>
          html`<p style="margin:0 0 8px">
            <a href="${url}" style="color:${colors.muted}">${label}</a>
          </p>`,
      )}
      <p style="margin:0">
        ${store.name}${store.company && html`<br />${store.company}, ${store.address}`}
      </p>`;

  return (email) =>
    html`<!doctype html>
      <html lang="${email.locale}" dir="${email.direction}">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width" />
          <meta name="color-scheme" content="light" />
          <title>${email.subject}</title>
        </head>
        <body style="margin:0;padding:0;background:${colors.background}">
          <table
            role="presentation"
            width="100%"
            cellpadding="0"
            cellspacing="0"
            style="background:${colors.background}"
          >
            <tr>
              <td align="center" style="padding:24px 12px">
                <table
                  role="presentation"
                  width="100%"
                  cellpadding="0"
                  cellspacing="0"
                  style="max-width:600px;text-align:start;font-family:${font};font-size:16px;line-height:1.6;color:${colors.text}"
                >
                  <tr>
                    <td style="padding:0 24px 16px">${header(email)}</td>
                  </tr>
                  <tr>
                    <td
                      style="padding:32px 24px 8px;background:${colors.surface};border-radius:8px"
                    >
                      ${renderText(email.text, {
                        paragraph: "margin:0 0 16px",
                        list: "margin:0 0 16px;padding-inline-start:24px",
                        link: `color:${colors.accent}`,
                      })}
                      ${email.button && button(email.button)} ${parcels(email)} ${items(email)}
                    </td>
                  </tr>
                  <tr>
                    <td style="padding:16px 24px;${small}">${footer(email)}</td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
        </body>
      </html>`;
}
