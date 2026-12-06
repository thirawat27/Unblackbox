const Stripe = require('stripe');
const stripe = Stripe(process.env.STRIPE_SECRET_KEY || 'sk_test_placeholder');

async function createPaymentIntent(amountCents, orderId) {
  return stripe.paymentIntents.create({
    amount: amountCents,
    currency: 'thb',
    metadata: { orderId: String(orderId) },
  });
}

module.exports = { createPaymentIntent };
