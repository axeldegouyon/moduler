import type { EmailCopies } from "../../emails.js";

/** The default emails in French. */
export const fr: EmailCopies = {
  labels: { withdraw: "Renoncer au contrat ici", unsubscribe: "Se désinscrire" },
  order_placed: {
    subject: "Votre commande {order_number} est confirmée",
    text: [
      "Bonjour {first_name?},",
      "Merci pour votre commande {order_number}. Son montant est de {total_text}.",
      "Nous vous écrirons à nouveau lors de son expédition.",
    ],
    action: "Suivre ma commande",
  },
  order_preparing: {
    subject: "Votre commande {order_number} est en préparation",
    text: ["Bonjour {first_name?},", "Votre commande {order_number} est en cours de préparation."],
    action: "Suivre ma commande",
  },
  order_shipped: {
    subject: "Votre commande {order_number} est en route",
    text: ["Bonjour {first_name?},", "Votre commande {order_number} a quitté notre entrepôt."],
    action: "Suivre ma commande",
  },
  order_delivered: {
    subject: "Votre commande {order_number} a été livrée",
    text: [
      "Bonjour {first_name?},",
      "Votre commande {order_number} a été livrée. En cas de problème, répondez à cet e-mail.",
    ],
    action: "Voir ma commande",
  },
  order_cancelled: {
    subject: "Votre commande {order_number} a été annulée",
    text: [
      "Bonjour {first_name?},",
      "Votre commande {order_number} a été annulée. Si vous l’avez payée, vous êtes remboursé sur le moyen de paiement utilisé.",
    ],
    action: "Voir ma commande",
  },
  order_refunded: {
    subject: "Remboursement de votre commande {order_number}",
    text: [
      "Bonjour {first_name?},",
      "Nous avons remboursé {refunded_text} sur le moyen de paiement utilisé. Votre banque peut mettre quelques jours à l’afficher.",
    ],
    action: "Voir ma commande",
  },
  withdrawal_acknowledged: {
    subject: "Nous avons reçu votre rétractation pour la commande {order_number}",
    text: [
      "Bonjour {withdrawn_by},",
      "Le {withdrawn_at|datetime} (UTC), vous nous avez informés de votre rétractation pour la commande {order_number}, pour les articles ci-dessous.",
      "{return_instructions?}",
      "Nous vous rembourserons sous 14 jours. Le remboursement peut attendre la réception des articles ou la preuve de leur envoi.",
    ],
    action: "Voir ma commande",
  },
  privacy_confirm: {
    subject: "Confirmez votre demande sur vos données personnelles",
    text: [
      "Nous avons reçu une demande sur les données personnelles liées à cette adresse e-mail.",
      "Pour la confirmer, ouvrez le lien ci-dessous. Si vous n’avez rien demandé, ignorez cet e-mail.",
    ],
    action: "Confirmer ma demande",
  },
  customer_sign_in: {
    subject: "Votre lien de connexion",
    text: [
      "Ouvrez ce lien pour vous connecter à {store_name}. Il fonctionne une seule fois, pendant {valid_minutes} minutes.",
      "Si vous ne l’avez pas demandé, ignorez cet e-mail.",
    ],
    action: "Me connecter",
  },
  affiliate_sign_in: {
    subject: "Votre lien de connexion à l’espace partenaire",
    text: [
      "Ouvrez ce lien pour voir vos commissions chez {store_name}. Il fonctionne une seule fois, pendant {valid_minutes} minutes.",
      "Si vous ne l’avez pas demandé, ignorez cet e-mail.",
    ],
    action: "Me connecter",
  },
  affiliate_payout_method_missing: {
    subject: "Dites-nous comment vous verser vos commissions",
    text: [
      "Bonjour {first_name?},",
      "Des commissions vous attendent, mais nous ne savons pas où les envoyer. Choisissez votre mode de versement ; votre solde est conservé d’ici là.",
    ],
    action: "Choisir mon mode de versement",
  },
  affiliate_payout_method_changed: {
    subject: "Votre mode de versement a changé",
    text: [
      "Bonjour {first_name?},",
      "Vos commissions sont désormais versées par {provider}. Si vous n’êtes pas à l’origine de ce changement, écrivez tout de suite à {support_email}.",
    ],
  },
  subscription_renewal_notice: {
    subject: "Votre prochaine livraison le {renewal_on|date}",
    text: [
      "Bonjour {first_name?},",
      "Le {renewal_on|date}, nous débiterons {amount_text} de votre carte enregistrée et enverrons les articles ci-dessous.",
      "D’ici là, vous pouvez sauter cette livraison, modifier votre abonnement ou le résilier.",
    ],
    action: "Gérer mon abonnement",
  },
  subscription_last_delivery: {
    subject: "Votre dernière livraison le {renewal_on|date}",
    text: [
      "Bonjour {first_name?},",
      "Le {renewal_on|date}, nous débiterons {amount_text} de votre carte enregistrée et enverrons les articles ci-dessous.",
      "C’est la dernière livraison de votre abonnement, car nous ne le proposons plus à cette fréquence. Il prendra ensuite fin automatiquement, et plus rien ne sera débité.",
      "D’ici là, vous pouvez le résilier, ou le garder en choisissant une autre fréquence si le produit en propose encore une.",
    ],
    action: "Gérer mon abonnement",
  },
  subscription_payment_failed: {
    subject: "Votre paiement n’a pas abouti",
    text: [
      "Bonjour {first_name?},",
      "Nous n’avons pas pu débiter {amount_text} pour votre abonnement. Confirmez le paiement ou changez de carte ; nous réessaierons dans quelques jours.",
    ],
    action: "Payer ou changer de carte",
  },
  subscription_paused: {
    subject: "Votre abonnement est en pause",
    text: [
      "Bonjour {first_name?},",
      "Nous n’avons pas pu débiter votre carte après plusieurs essais, votre abonnement est donc en pause. Rien n’est prélevé ni envoyé tant que vous ne le reprenez pas.",
    ],
    action: "Reprendre mon abonnement",
  },
  subscription_postponed: {
    subject: "Votre prochaine livraison est reportée",
    text: [
      "Bonjour {first_name?},",
      "Nous ne pouvons pas envoyer votre prochaine livraison pour le moment, rien n’a donc été prélevé. Nous réessaierons le {renewal_on|date}.",
    ],
    action: "Gérer mon abonnement",
  },
  subscription_cancelled: {
    subject: "Votre abonnement est résilié",
    text: [
      "Bonjour {first_name?},",
      "Votre abonnement est résilié. Aucun autre paiement ne sera prélevé.",
    ],
    action: "Voir mon abonnement",
  },
  contact_message: {
    subject: "Message de {name}",
    text: ["{name} ({reply_to}) a écrit avec le formulaire de contact :", "{message}"],
  },
  operator_alert: { subject: "{title}", text: ["{title}", "{description}"] },
  operator_password_reset: {
    subject: "Choisissez un nouveau mot de passe pour l’administration",
    text: [
      "Ouvrez ce lien pour choisir un nouveau mot de passe pour l’administration de {store_name}.",
      "Si vous ne l’avez pas demandé, ignorez cet e-mail : votre mot de passe ne change pas.",
    ],
    action: "Choisir un mot de passe",
  },
  operator_invite: {
    subject: "Vous êtes invité dans l’administration de {store_name}",
    text: [
      "Ouvrez ce lien pour créer votre compte dans l’administration de {store_name}. Il est valable 24 heures.",
      "Si vous ne connaissez pas cette boutique, ignorez cet e-mail.",
    ],
    action: "Créer mon compte",
  },
  cart_abandoned: [
    {
      subject: "Votre panier vous attend",
      text: ["Vous avez laissé des articles dans votre panier. Ils y sont toujours."],
      action: "Retrouver mon panier",
    },
    {
      subject: "Vous hésitez encore ?",
      text: [
        "Votre panier est toujours ouvert. Une question avant de commander ? Répondez à cet e-mail.",
      ],
      action: "Retrouver mon panier",
    },
    {
      subject: "Une offre pour votre panier",
      text: ["Utilisez le code {coupon_code} sur votre panier. Il fonctionne une seule fois."],
      action: "Utiliser mon code",
    },
  ],
  browse_abandoned: {
    subject: "Avez-vous trouvé ce que vous cherchiez ?",
    text: [
      "Vous avez regardé nos produits récemment. Si vous hésitez, répondez à cet e-mail : nous pouvons vous aider.",
    ],
    action: "Voir la boutique",
  },
  how_to_use: {
    subject: "Bien démarrer avec votre commande",
    text: ["Écrivez ici comment utiliser les produits de la boutique."],
    action: "Voir la boutique",
  },
  review_request: {
    subject: "Que pensez-vous de votre commande ?",
    text: [
      "Vous avez reçu votre commande il y a quelque temps. Votre avis, bon ou mauvais, aide les prochains clients à choisir.",
    ],
    action: "Donner mon avis",
  },
  cross_sell: {
    subject: "Besoin de commander à nouveau ?",
    text: [
      "Votre dernière commande touche peut-être à sa fin. Vous pouvez reprendre les mêmes articles en quelques clics.",
    ],
    action: "Voir la boutique",
  },
  customer_inactive: [
    {
      subject: "Cela fait un moment",
      text: ["Nous ne vous avons pas vu depuis quelque temps. Voici les nouveautés."],
      action: "Voir la boutique",
    },
    {
      subject: "Un code pour votre prochaine commande",
      text: [
        "Utilisez le code {coupon_code} sur votre prochaine commande. Il fonctionne une seule fois.",
      ],
      action: "Utiliser mon code",
    },
  ],
};
