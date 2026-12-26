import type { EmailCopies } from "../../emails.js";

/** The default emails in German. */
export const de: EmailCopies = {
  labels: { withdraw: "Vertrag widerrufen", unsubscribe: "Abmelden" },
  order_placed: {
    subject: "Ihre Bestellung {order_number} ist bestätigt",
    text: [
      "Guten Tag {first_name?},",
      "vielen Dank für Ihre Bestellung {order_number}. Der Gesamtbetrag ist {total_text}.",
      "Wir schreiben Ihnen erneut, sobald sie versandt wird.",
    ],
    action: "Bestellung verfolgen",
  },
  order_preparing: {
    subject: "Ihre Bestellung {order_number} wird vorbereitet",
    text: ["Guten Tag {first_name?},", "Ihre Bestellung {order_number} wird gerade vorbereitet."],
    action: "Bestellung verfolgen",
  },
  order_shipped: {
    subject: "Ihre Bestellung {order_number} ist unterwegs",
    text: ["Guten Tag {first_name?},", "Ihre Bestellung {order_number} hat unser Lager verlassen."],
    action: "Bestellung verfolgen",
  },
  order_delivered: {
    subject: "Ihre Bestellung {order_number} wurde zugestellt",
    text: [
      "Guten Tag {first_name?},",
      "Ihre Bestellung {order_number} wurde zugestellt. Falls etwas nicht stimmt, antworten Sie auf diese E-Mail.",
    ],
    action: "Bestellung ansehen",
  },
  order_cancelled: {
    subject: "Ihre Bestellung {order_number} wurde storniert",
    text: [
      "Guten Tag {first_name?},",
      "Ihre Bestellung {order_number} wurde storniert. Falls Sie bereits bezahlt haben, erhalten Sie das Geld über die verwendete Zahlungsart zurück.",
    ],
    action: "Bestellung ansehen",
  },
  order_refunded: {
    subject: "Erstattung für Ihre Bestellung {order_number}",
    text: [
      "Guten Tag {first_name?},",
      "Wir haben {refunded_text} über die verwendete Zahlungsart erstattet. Bis Ihre Bank den Betrag anzeigt, können einige Tage vergehen.",
    ],
    action: "Bestellung ansehen",
  },
  withdrawal_acknowledged: {
    subject: "Wir haben Ihren Widerruf zur Bestellung {order_number} erhalten",
    text: [
      "Guten Tag {withdrawn_by},",
      "am {withdrawn_at|datetime} (UTC) haben Sie uns mitgeteilt, dass Sie die Bestellung {order_number} für die unten aufgeführten Artikel widerrufen.",
      "{return_instructions?}",
      "Wir erstatten Ihnen den Betrag innerhalb von 14 Tagen. Wir können die Erstattung zurückhalten, bis wir die Artikel erhalten haben oder Sie den Versand nachgewiesen haben.",
    ],
    action: "Bestellung ansehen",
  },
  privacy_confirm: {
    subject: "Bestätigen Sie Ihre Anfrage zu Ihren personenbezogenen Daten",
    text: [
      "Wir haben eine Anfrage zu den personenbezogenen Daten erhalten, die mit dieser E-Mail-Adresse verknüpft sind.",
      "Öffnen Sie den Link unten, um sie zu bestätigen. Falls Sie nichts angefragt haben, ignorieren Sie diese E-Mail.",
    ],
    action: "Anfrage bestätigen",
  },
  customer_sign_in: {
    subject: "Ihr Anmeldelink",
    text: [
      "Öffnen Sie diesen Link, um sich bei {store_name} anzumelden. Er funktioniert einmal und gilt {valid_minutes} Minuten.",
      "Falls Sie ihn nicht angefordert haben, ignorieren Sie diese E-Mail.",
    ],
    action: "Anmelden",
  },
  affiliate_sign_in: {
    subject: "Ihr Anmeldelink für den Partnerbereich",
    text: [
      "Öffnen Sie diesen Link, um Ihre Provisionen bei {store_name} zu sehen. Er funktioniert einmal und gilt {valid_minutes} Minuten.",
      "Falls Sie ihn nicht angefordert haben, ignorieren Sie diese E-Mail.",
    ],
    action: "Anmelden",
  },
  affiliate_payout_method_missing: {
    subject: "Wie sollen wir Ihre Provisionen auszahlen?",
    text: [
      "Guten Tag {first_name?},",
      "für Sie liegen Provisionen bereit, aber wir wissen nicht, wohin wir sie senden sollen. Wählen Sie Ihre Auszahlungsart; bis dahin bleibt Ihr Guthaben erhalten.",
    ],
    action: "Auszahlungsart wählen",
  },
  affiliate_payout_method_changed: {
    subject: "Ihre Auszahlungsart wurde geändert",
    text: [
      "Guten Tag {first_name?},",
      "Ihre Provisionen werden jetzt über {provider} ausgezahlt. Falls diese Änderung nicht von Ihnen stammt, schreiben Sie sofort an {support_email}.",
    ],
  },
  subscription_renewal_notice: {
    subject: "Ihre nächste Lieferung am {renewal_on|date}",
    text: [
      "Guten Tag {first_name?},",
      "am {renewal_on|date} buchen wir {amount_text} von Ihrer gespeicherten Karte ab und versenden die unten aufgeführten Artikel.",
      "Bis dahin können Sie diese Lieferung auslassen, Ihr Abonnement ändern oder kündigen.",
    ],
    action: "Abonnement verwalten",
  },
  subscription_last_delivery: {
    subject: "Ihre letzte Lieferung am {renewal_on|date}",
    text: [
      "Guten Tag {first_name?},",
      "am {renewal_on|date} buchen wir {amount_text} von Ihrer gespeicherten Karte ab und versenden die unten aufgeführten Artikel.",
      "Dies ist die letzte Lieferung Ihres Abonnements, da wir es in diesem Intervall nicht mehr anbieten. Danach endet es automatisch, und es wird nichts mehr abgebucht.",
      "Bis dahin können Sie es kündigen oder behalten, indem Sie ein anderes Intervall wählen, falls das Produkt noch eines anbietet.",
    ],
    action: "Abonnement verwalten",
  },
  subscription_payment_failed: {
    subject: "Ihre Zahlung ist fehlgeschlagen",
    text: [
      "Guten Tag {first_name?},",
      "wir konnten {amount_text} für Ihr Abonnement nicht abbuchen. Bestätigen Sie die Zahlung oder verwenden Sie eine andere Karte; wir versuchen es in einigen Tagen erneut.",
    ],
    action: "Bezahlen oder Karte ändern",
  },
  subscription_paused: {
    subject: "Ihr Abonnement ist pausiert",
    text: [
      "Guten Tag {first_name?},",
      "wir konnten Ihre Karte auch nach mehreren Versuchen nicht belasten, daher ist Ihr Abonnement pausiert. Es wird nichts abgebucht oder versandt, bis Sie es fortsetzen.",
    ],
    action: "Abonnement fortsetzen",
  },
  subscription_postponed: {
    subject: "Ihre nächste Lieferung wurde verschoben",
    text: [
      "Guten Tag {first_name?},",
      "wir können Ihre nächste Lieferung derzeit nicht versenden, daher wurde nichts abgebucht. Wir versuchen es am {renewal_on|date} erneut.",
    ],
    action: "Abonnement verwalten",
  },
  subscription_cancelled: {
    subject: "Ihr Abonnement ist gekündigt",
    text: [
      "Guten Tag {first_name?},",
      "Ihr Abonnement ist gekündigt. Es wird nichts mehr abgebucht.",
    ],
    action: "Abonnement ansehen",
  },
  contact_message: {
    subject: "Nachricht von {name}",
    text: ["{name} ({reply_to}) hat über das Kontaktformular geschrieben:", "{message}"],
  },
  operator_alert: { subject: "{title}", text: ["{title}", "{description}"] },
  operator_password_reset: {
    subject: "Neues Passwort für die Verwaltung wählen",
    text: [
      "Öffnen Sie diesen Link, um ein neues Passwort für die Verwaltung von {store_name} zu wählen.",
      "Falls Sie das nicht angefordert haben, ignorieren Sie diese E-Mail: Ihr Passwort bleibt unverändert.",
    ],
    action: "Passwort wählen",
  },
  operator_invite: {
    subject: "Einladung zur Verwaltung von {store_name}",
    text: [
      "Öffnen Sie diesen Link, um Ihr Konto in der Verwaltung von {store_name} zu erstellen. Er gilt 24 Stunden.",
      "Falls Sie diesen Shop nicht kennen, ignorieren Sie diese E-Mail.",
    ],
    action: "Mein Konto erstellen",
  },
  cart_abandoned: [
    {
      subject: "Ihr Warenkorb wartet auf Sie",
      text: ["Sie haben Artikel in Ihrem Warenkorb gelassen. Sie sind noch da."],
      action: "Zurück zum Warenkorb",
    },
    {
      subject: "Überlegen Sie noch?",
      text: [
        "Ihr Warenkorb ist noch geöffnet. Wenn Sie vor der Bestellung eine Frage haben, antworten Sie auf diese E-Mail.",
      ],
      action: "Zurück zum Warenkorb",
    },
    {
      subject: "Ein Angebot für Ihren Warenkorb",
      text: [
        "Verwenden Sie den Code {coupon_code} für Ihren Warenkorb. Er kann einmal eingelöst werden.",
      ],
      action: "Code einlösen",
    },
  ],
  browse_abandoned: {
    subject: "Haben Sie gefunden, was Sie suchen?",
    text: [
      "Sie haben sich kürzlich unsere Produkte angesehen. Falls Sie unsicher sind, antworten Sie auf diese E-Mail: Wir helfen gern.",
    ],
    action: "Zum Shop",
  },
  how_to_use: {
    subject: "Erste Schritte mit Ihrer Bestellung",
    text: ["Beschreiben Sie hier, wie die Produkte des Shops verwendet werden."],
    action: "Zum Shop",
  },
  review_request: {
    subject: "Wie gefällt Ihnen Ihre Bestellung?",
    text: [
      "Sie haben Ihre Bestellung schon eine Weile. Ihre Meinung, gut oder schlecht, hilft anderen Kunden bei der Auswahl.",
    ],
    action: "Bewertung schreiben",
  },
  cross_sell: {
    subject: "Zeit für eine neue Bestellung?",
    text: [
      "Vielleicht geht Ihre letzte Bestellung zur Neige. Dieselben Artikel können Sie mit wenigen Klicks erneut bestellen.",
    ],
    action: "Zum Shop",
  },
  customer_inactive: [
    {
      subject: "Wir haben uns lange nicht gesehen",
      text: ["Sie waren schon länger nicht mehr bei uns. Das ist neu im Shop."],
      action: "Zum Shop",
    },
    {
      subject: "Ein Code für Ihre nächste Bestellung",
      text: [
        "Verwenden Sie den Code {coupon_code} für Ihre nächste Bestellung. Er kann einmal eingelöst werden.",
      ],
      action: "Code einlösen",
    },
  ],
};
