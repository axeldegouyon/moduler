import type { EmailCopies } from "../../emails.js";

/** The default emails in English, also used for a language that has none of its own. */
export const en: EmailCopies = {
  labels: { withdraw: "Withdraw from contract here", unsubscribe: "Unsubscribe" },
  order_placed: {
    subject: "Your order {order_number} is confirmed",
    text: [
      "Hello {first_name?},",
      "Thank you for your order {order_number}. The total is {total_text}.",
      "We will write to you again when it ships.",
    ],
    action: "Follow my order",
  },
  order_preparing: {
    subject: "Your order {order_number} is being prepared",
    text: ["Hello {first_name?},", "Your order {order_number} is being prepared."],
    action: "Follow my order",
  },
  order_shipped: {
    subject: "Your order {order_number} is on its way",
    text: ["Hello {first_name?},", "Your order {order_number} has left our warehouse."],
    action: "Follow my order",
  },
  order_delivered: {
    subject: "Your order {order_number} has been delivered",
    text: [
      "Hello {first_name?},",
      "Your order {order_number} has been delivered. If something is wrong, reply to this email.",
    ],
    action: "See my order",
  },
  order_cancelled: {
    subject: "Your order {order_number} has been cancelled",
    text: [
      "Hello {first_name?},",
      "Your order {order_number} has been cancelled. If you paid, the money goes back to the payment method you used.",
    ],
    action: "See my order",
  },
  order_refunded: {
    subject: "Your refund for order {order_number}",
    text: [
      "Hello {first_name?},",
      "We refunded {refunded_text} to the payment method you used. Your bank may take a few days to show it.",
    ],
    action: "See my order",
  },
  withdrawal_acknowledged: {
    subject: "We received your withdrawal from order {order_number}",
    text: [
      "Hello {withdrawn_by},",
      "On {withdrawn_at|datetime} (UTC), you told us that you are withdrawing from order {order_number}, for the items below.",
      "{return_instructions?}",
      "We will refund you within 14 days. The refund may wait until we receive the items, or proof that you have sent them.",
    ],
    action: "See my order",
  },
  privacy_confirm: {
    subject: "Confirm your request about your personal data",
    text: [
      "We received a request about the personal data linked to this email address.",
      "To confirm it, open the link below. If you did not ask for anything, ignore this email.",
    ],
    action: "Confirm my request",
  },
  customer_sign_in: {
    subject: "Your sign-in link",
    text: [
      "Open this link to sign in to {store_name}. It works once, for {valid_minutes} minutes.",
      "If you did not ask for it, ignore this email.",
    ],
    action: "Sign in",
  },
  affiliate_sign_in: {
    subject: "Your sign-in link to the partner area",
    text: [
      "Open this link to see your commissions at {store_name}. It works once, for {valid_minutes} minutes.",
      "If you did not ask for it, ignore this email.",
    ],
    action: "Sign in",
  },
  affiliate_payout_method_missing: {
    subject: "Tell us how to pay your commissions",
    text: [
      "Hello {first_name?},",
      "You have commissions to receive, but we do not know where to send them. Choose how you want to be paid; your balance is kept until then.",
    ],
    action: "Choose how I am paid",
  },
  affiliate_payout_method_changed: {
    subject: "The way you are paid has changed",
    text: [
      "Hello {first_name?},",
      "Your commissions are now paid through {provider}. If you did not make this change, write to {support_email} immediately.",
    ],
  },
  subscription_renewal_notice: {
    subject: "Your next delivery on {renewal_on|date}",
    text: [
      "Hello {first_name?},",
      "On {renewal_on|date}, we will charge {amount_text} to your saved card and send the items below.",
      "Until then, you can skip this delivery, change your subscription or cancel it.",
    ],
    action: "Manage my subscription",
  },
  subscription_last_delivery: {
    subject: "Your last delivery on {renewal_on|date}",
    text: [
      "Hello {first_name?},",
      "On {renewal_on|date}, we will charge {amount_text} to your saved card and send the items below.",
      "This is the last delivery of your subscription, because we no longer offer it at this interval. It then ends by itself, and nothing more is charged.",
      "Until then, you can cancel it, or keep it by choosing another interval if the product still has one.",
    ],
    action: "Manage my subscription",
  },
  subscription_payment_failed: {
    subject: "Your payment did not go through",
    text: [
      "Hello {first_name?},",
      "We could not charge {amount_text} for your subscription. Confirm the payment or use another card; we will try again in a few days.",
    ],
    action: "Pay or change my card",
  },
  subscription_paused: {
    subject: "Your subscription is paused",
    text: [
      "Hello {first_name?},",
      "We could not charge your card after several attempts, so your subscription is paused. Nothing is charged or sent until you resume it.",
    ],
    action: "Resume my subscription",
  },
  subscription_postponed: {
    subject: "Your next delivery is postponed",
    text: [
      "Hello {first_name?},",
      "We cannot send your next delivery for now, so nothing was charged. We will try again on {renewal_on|date}.",
    ],
    action: "Manage my subscription",
  },
  subscription_cancelled: {
    subject: "Your subscription is cancelled",
    text: [
      "Hello {first_name?},",
      "Your subscription is cancelled. No further payment will be taken.",
    ],
    action: "See my subscription",
  },
  contact_message: {
    subject: "Message from {name}",
    text: ["{name} ({reply_to}) wrote through the contact form:", "{message}"],
  },
  operator_alert: { subject: "{title}", text: ["{title}", "{description}"] },
  operator_password_reset: {
    subject: "Choose a new password for the admin",
    text: [
      "Open this link to choose a new password for the admin of {store_name}.",
      "If you did not ask for it, ignore this email: your password stays the same.",
    ],
    action: "Choose a password",
  },
  operator_invite: {
    subject: "You are invited to the admin of {store_name}",
    text: [
      "Open this link to create your account in the admin of {store_name}. It works for 24 hours.",
      "If you do not know this store, ignore this email.",
    ],
    action: "Create my account",
  },
  cart_abandoned: [
    {
      subject: "Your cart is waiting",
      text: ["You left items in your cart. They are still there if you want them."],
      action: "Back to my cart",
    },
    {
      subject: "Still thinking about it?",
      text: [
        "Your cart is still open. If you have a question before you order, reply to this email.",
      ],
      action: "Back to my cart",
    },
    {
      subject: "An offer for your cart",
      text: ["Use the code {coupon_code} on your cart. It works once."],
      action: "Use my code",
    },
  ],
  browse_abandoned: {
    subject: "Did you find what you were looking for?",
    text: [
      "You looked at our products recently. If you are not sure, reply to this email: we can help.",
    ],
    action: "Visit the store",
  },
  how_to_use: {
    subject: "Getting started with your order",
    text: ["Write here how to use the products of the store."],
    action: "Visit the store",
  },
  review_request: {
    subject: "What do you think of your order?",
    text: [
      "You have had your order for a while. Your opinion, good or bad, helps other customers choose.",
    ],
    action: "Write a review",
  },
  cross_sell: {
    subject: "Time to order again?",
    text: ["Your last order may be running out. You can order the same items in a few clicks."],
    action: "Visit the store",
  },
  customer_inactive: [
    {
      subject: "It has been a while",
      text: ["We have not seen you for some time. Here is what is new in the store."],
      action: "Visit the store",
    },
    {
      subject: "A code for your next order",
      text: ["Use the code {coupon_code} on your next order. It works once."],
      action: "Use my code",
    },
  ],
};
