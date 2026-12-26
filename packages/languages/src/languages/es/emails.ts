import type { EmailCopies } from "../../emails.js";

/** The default emails in Spanish. */
export const es: EmailCopies = {
  labels: { withdraw: "Desistir del contrato aquí", unsubscribe: "Darme de baja" },
  order_placed: {
    subject: "Tu pedido {order_number} está confirmado",
    text: [
      "Hola, {first_name?}:",
      "Gracias por tu pedido {order_number}. El importe total es de {total_text}.",
      "Te escribiremos de nuevo cuando lo enviemos.",
    ],
    action: "Seguir mi pedido",
  },
  order_preparing: {
    subject: "Estamos preparando tu pedido {order_number}",
    text: ["Hola, {first_name?}:", "Estamos preparando tu pedido {order_number}."],
    action: "Seguir mi pedido",
  },
  order_shipped: {
    subject: "Tu pedido {order_number} está en camino",
    text: ["Hola, {first_name?}:", "Tu pedido {order_number} ha salido de nuestro almacén."],
    action: "Seguir mi pedido",
  },
  order_delivered: {
    subject: "Tu pedido {order_number} se ha entregado",
    text: [
      "Hola, {first_name?}:",
      "Tu pedido {order_number} se ha entregado. Si hay algún problema, responde a este correo.",
    ],
    action: "Ver mi pedido",
  },
  order_cancelled: {
    subject: "Tu pedido {order_number} se ha cancelado",
    text: [
      "Hola, {first_name?}:",
      "Tu pedido {order_number} se ha cancelado. Si ya lo habías pagado, te devolvemos el dinero por la misma forma de pago.",
    ],
    action: "Ver mi pedido",
  },
  order_refunded: {
    subject: "Reembolso de tu pedido {order_number}",
    text: [
      "Hola, {first_name?}:",
      "Te hemos reembolsado {refunded_text} por la misma forma de pago. Tu banco puede tardar unos días en mostrarlo.",
    ],
    action: "Ver mi pedido",
  },
  withdrawal_acknowledged: {
    subject: "Hemos recibido tu desistimiento del pedido {order_number}",
    text: [
      "Hola, {withdrawn_by}:",
      "El {withdrawn_at|datetime} (UTC) nos comunicaste que desistes del pedido {order_number}, para los artículos indicados más abajo.",
      "{return_instructions?}",
      "Te haremos el reembolso en un plazo de 14 días. Podemos retenerlo hasta recibir los artículos o una prueba de que los has enviado.",
    ],
    action: "Ver mi pedido",
  },
  privacy_confirm: {
    subject: "Confirma tu solicitud sobre tus datos personales",
    text: [
      "Hemos recibido una solicitud sobre los datos personales asociados a esta dirección de correo.",
      "Para confirmarla, abre el enlace de abajo. Si no has pedido nada, ignora este correo.",
    ],
    action: "Confirmar mi solicitud",
  },
  customer_sign_in: {
    subject: "Tu enlace para iniciar sesión",
    text: [
      "Abre este enlace para iniciar sesión en {store_name}. Funciona una sola vez, durante {valid_minutes} minutos.",
      "Si no lo has pedido, ignora este correo.",
    ],
    action: "Iniciar sesión",
  },
  affiliate_sign_in: {
    subject: "Tu enlace para entrar en el área de afiliados",
    text: [
      "Abre este enlace para ver tus comisiones en {store_name}. Funciona una sola vez, durante {valid_minutes} minutos.",
      "Si no lo has pedido, ignora este correo.",
    ],
    action: "Iniciar sesión",
  },
  affiliate_payout_method_missing: {
    subject: "Dinos cómo pagarte tus comisiones",
    text: [
      "Hola, {first_name?}:",
      "Tienes comisiones pendientes de cobro, pero no sabemos dónde enviarlas. Elige cómo quieres recibirlas; guardamos tu saldo hasta entonces.",
    ],
    action: "Elegir cómo cobrar",
  },
  affiliate_payout_method_changed: {
    subject: "Ha cambiado la forma en que recibes tus pagos",
    text: [
      "Hola, {first_name?}:",
      "A partir de ahora recibes tus comisiones a través de {provider}. Si no has hecho este cambio, escribe de inmediato a {support_email}.",
    ],
  },
  subscription_renewal_notice: {
    subject: "Tu próxima entrega, el {renewal_on|date}",
    text: [
      "Hola, {first_name?}:",
      "El {renewal_on|date} cobraremos {amount_text} en tu tarjeta guardada y enviaremos los artículos indicados más abajo.",
      "Hasta entonces puedes omitir esta entrega, cambiar tu suscripción o cancelarla.",
    ],
    action: "Gestionar mi suscripción",
  },
  subscription_last_delivery: {
    subject: "Tu última entrega, el {renewal_on|date}",
    text: [
      "Hola, {first_name?}:",
      "El {renewal_on|date} cobraremos {amount_text} en tu tarjeta guardada y enviaremos los artículos indicados más abajo.",
      "Es la última entrega de tu suscripción, porque ya no la ofrecemos con esta frecuencia. Después terminará automáticamente y no haremos ningún otro cobro.",
      "Hasta entonces puedes cancelarla, o conservarla eligiendo otra frecuencia si el producto aún tiene alguna.",
    ],
    action: "Gestionar mi suscripción",
  },
  subscription_payment_failed: {
    subject: "Tu pago no se ha completado",
    text: [
      "Hola, {first_name?}:",
      "No hemos podido cobrar {amount_text} por tu suscripción. Confirma el pago o usa otra tarjeta; volveremos a intentarlo dentro de unos días.",
    ],
    action: "Pagar o cambiar de tarjeta",
  },
  subscription_paused: {
    subject: "Tu suscripción está en pausa",
    text: [
      "Hola, {first_name?}:",
      "No hemos podido cobrar en tu tarjeta después de varios intentos, así que tu suscripción está en pausa. No cobraremos ni enviaremos nada hasta que la reanudes.",
    ],
    action: "Reanudar mi suscripción",
  },
  subscription_postponed: {
    subject: "Tu próxima entrega se ha aplazado",
    text: [
      "Hola, {first_name?}:",
      "Por ahora no podemos enviar tu próxima entrega, así que no hemos cobrado nada. Volveremos a intentarlo el {renewal_on|date}.",
    ],
    action: "Gestionar mi suscripción",
  },
  subscription_cancelled: {
    subject: "Tu suscripción está cancelada",
    text: ["Hola, {first_name?}:", "Tu suscripción está cancelada. No haremos ningún otro cobro."],
    action: "Ver mi suscripción",
  },
  contact_message: {
    subject: "Mensaje de {name}",
    text: ["{name} ({reply_to}) ha escrito desde el formulario de contacto:", "{message}"],
  },
  operator_alert: { subject: "{title}", text: ["{title}", "{description}"] },
  operator_password_reset: {
    subject: "Elija una nueva contraseña para la administración",
    text: [
      "Abra este enlace para elegir una nueva contraseña para la administración de {store_name}.",
      "Si no lo ha pedido, ignore este correo: su contraseña no cambia.",
    ],
    action: "Elegir una contraseña",
  },
  operator_invite: {
    subject: "Invitación a la administración de {store_name}",
    text: [
      "Abra este enlace para crear su cuenta en la administración de {store_name}. Es válido durante 24 horas.",
      "Si no conoce esta tienda, ignore este correo.",
    ],
    action: "Crear mi cuenta",
  },
  cart_abandoned: [
    {
      subject: "Tu carrito te espera",
      text: ["Has dejado artículos en tu carrito. Siguen ahí por si los quieres."],
      action: "Volver a mi carrito",
    },
    {
      subject: "¿Todavía lo estás pensando?",
      text: [
        "Tu carrito sigue abierto. Si tienes alguna pregunta antes de comprar, responde a este correo.",
      ],
      action: "Volver a mi carrito",
    },
    {
      subject: "Una oferta para tu carrito",
      text: ["Usa el código {coupon_code} en tu carrito. Funciona una sola vez."],
      action: "Usar mi código",
    },
  ],
  browse_abandoned: {
    subject: "¿Has encontrado lo que buscabas?",
    text: [
      "Hace poco has mirado nuestros productos. Si tienes dudas, responde a este correo: podemos ayudarte.",
    ],
    action: "Ir a la tienda",
  },
  how_to_use: {
    subject: "Primeros pasos con tu pedido",
    text: ["Escriba aquí cómo se usan los productos de la tienda."],
    action: "Ir a la tienda",
  },
  review_request: {
    subject: "¿Qué te parece tu pedido?",
    text: [
      "Hace un tiempo que tienes tu pedido. Tu opinión, buena o mala, ayuda a otros clientes a elegir.",
    ],
    action: "Dar mi opinión",
  },
  cross_sell: {
    subject: "¿Es hora de volver a pedir?",
    text: [
      "Puede que tu último pedido se esté acabando. Puedes pedir los mismos artículos en unos clics.",
    ],
    action: "Ir a la tienda",
  },
  customer_inactive: [
    {
      subject: "Hace tiempo que no te vemos",
      text: ["Hace tiempo que no pasas por aquí. Estas son las novedades de la tienda."],
      action: "Ir a la tienda",
    },
    {
      subject: "Un código para tu próximo pedido",
      text: ["Usa el código {coupon_code} en tu próximo pedido. Funciona una sola vez."],
      action: "Usar mi código",
    },
  ],
};
