// backend/routes/stripe.js
const express = require('express');
const stripe = require('../config/stripe');
const Order = require('../models/Order');
const { settlePayment } = require('../services/checkout');
const User = require('../models/User');
const auth = require('../middleware/auth');
const router = express.Router();

router.post('/create-payment-intent', auth, async (req, res) => {
  try {
    const order = await Order.findOne({ _id: req.body.orderId, user: req.user._id }).populate('user');
    if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });
    if (order.isPaid || order.inventoryStatus === 'released' || !order.inventoryStatus) {
      return res.status(409).json({ success: false, message: 'This order can no longer be paid. Return to your cart to start again.' });
    }

    let intent;
    if (order.stripePaymentIntentId) {
      intent = await stripe.paymentIntents.retrieve(order.stripePaymentIntentId);
    } else {
      let customerId = order.user.stripeCustomerId;
      if (!customerId) {
        const userId = String(order.user._id);
        const customer = await stripe.customers.create({
          metadata: { userId },
        }, { idempotencyKey: `checkout-customer-${userId}` });
        customerId = customer.id;
        await User.updateOne({ _id: order.user._id, stripeCustomerId: order.user.stripeCustomerId ?? null }, {
          stripeCustomerId: customerId,
        });
        customerId = (await User.findById(order.user._id)).stripeCustomerId;
      }

      intent = await stripe.paymentIntents.create({
        amount: Math.round(order.totalPrice * 100),
        currency: 'usd',
        customer: customerId,
        payment_method_types: ['card'],
        capture_method: 'manual',
        metadata: { orderId: String(order._id), userId: String(order.user._id) },
        description: `Order #${String(order._id).slice(-8)}`,
      }, { idempotencyKey: `checkout-intent-${order._id}` });
      await Order.updateOne({ _id: order._id }, { stripePaymentIntentId: intent.id });
    }

    res.json({ success: true, clientSecret: intent.client_secret, paymentIntentId: intent.id });
  } catch (error) {
    console.error('Create payment intent:', error);
    res.status(500).json({ success: false, message: 'Could not prepare payment. Please try again.' });
  }
});

router.post('/confirm-payment', auth, async (req, res) => {
  try {
    const { orderId, paymentIntentId } = req.body;
    const order = await Order.findOne({ _id: orderId, user: req.user._id });
    if (!order || !paymentIntentId || order.stripePaymentIntentId !== paymentIntentId) {
      return res.status(404).json({ success: false, message: 'Payment not found for this order.' });
    }

    const intent = await stripe.paymentIntents.retrieve(paymentIntentId);
    const updatedOrder = await settlePayment(order, intent);
    res.json({ success: true, data: updatedOrder });
  } catch (error) {
    console.error('Confirm payment:', error);
    res.status(500).json({ success: false, message: 'Could not verify payment. Check your order status before trying again.' });
  }
});

// @desc    Create setup intent for saving payment methods
// @route   POST /api/stripe/create-setup-intent
// @access  Private
router.post('/create-setup-intent', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Create or retrieve Stripe customer
    let customerId = user.stripeCustomerId;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        name: user.name,
        metadata: {
          userId: user._id.toString()
        }
      });
      customerId = customer.id;

      // Save Stripe customer ID to user
      user.stripeCustomerId = customerId;
      await user.save();
    }

    const setupIntent = await stripe.setupIntents.create({
      customer: customerId,
      payment_method_types: ['card', 'us_bank_account'],
      metadata: {
        userId: user._id.toString(),
        purpose: 'save_payment_method'
      }
    });

    res.json({
      success: true,
      clientSecret: setupIntent.client_secret,
      setupIntentId: setupIntent.id
    });
  } catch (error) {
    console.error('❌ Create setup intent error:', error);
    res.status(500).json({
      success: false,
      message: 'Error creating setup intent: ' + error.message
    });
  }
});

// @desc    Get user's saved payment methods
// @route   GET /api/stripe/payment-methods
// @access  Private
router.get('/payment-methods', auth, async (req, res) => {
  try {
    console.log('🔍 Fetching payment methods for user:', req.user._id);

    const user = await User.findById(req.user._id);

    if (!user || !user.stripeCustomerId) {
      console.log('⚠️ No Stripe customer ID found');
      return res.json({
        success: true,
        data: []
      });
    }

    console.log('👤 Stripe customer ID:', user.stripeCustomerId);

    // Get cards
    const cards = await stripe.paymentMethods.list({
      customer: user.stripeCustomerId,
      type: 'card',
    });

    // Get bank accounts (ACH)
    const bankAccounts = await stripe.paymentMethods.list({
      customer: user.stripeCustomerId,
      type: 'us_bank_account',
    });

    const allPaymentMethods = [...cards.data, ...bankAccounts.data];

    const formattedPaymentMethods = allPaymentMethods.map(pm => ({
      id: pm.id,
      type: pm.type,
      card: pm.card ? {
        brand: pm.card.brand,
        last4: pm.card.last4,
        exp_month: pm.card.exp_month,
        exp_year: pm.card.exp_year
      } : null,
      bank: pm.us_bank_account ? {
        bank_name: pm.us_bank_account.bank_name,
        last4: pm.us_bank_account.last4,
        routing_number: pm.us_bank_account.routing_number
      } : null,
      isDefault: pm.id === user.defaultPaymentMethodId
    }));

    console.log(`✅ Found ${formattedPaymentMethods.length} payment methods`);

    res.json({
      success: true,
      data: formattedPaymentMethods
    });
  } catch (error) {
    console.error('❌ Get payment methods error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching payment methods: ' + error.message
    });
  }
});

// @desc    Set default payment method
// @route   POST /api/stripe/set-default-payment-method
// @access  Private
router.post('/set-default-payment-method', auth, async (req, res) => {
  try {
    const { paymentMethodId } = req.body;

    const user = await User.findById(req.user._id);

    if (!user || !user.stripeCustomerId) {
      return res.status(400).json({
        success: false,
        message: 'No Stripe customer found'
      });
    }

    // Attach payment method to customer if not already attached
    await stripe.paymentMethods.attach(paymentMethodId, {
      customer: user.stripeCustomerId,
    });

    // Set as default payment method
    await stripe.customers.update(user.stripeCustomerId, {
      invoice_settings: {
        default_payment_method: paymentMethodId,
      },
    });

    // Save to user profile
    user.defaultPaymentMethodId = paymentMethodId;
    await user.save();

    res.json({
      success: true,
      message: 'Default payment method updated successfully'
    });
  } catch (error) {
    console.error('❌ Set default payment method error:', error);
    res.status(500).json({
      success: false,
      message: 'Error setting default payment method: ' + error.message
    });
  }
});

// @desc    Diagnostic endpoint to check Stripe configuration
// @route   GET /api/stripe/diagnostic
// @access  Private
router.get('/diagnostic', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user._id);

    res.json({
      success: true,
      diagnostics: {
        userHasStripeCustomer: !!user?.stripeCustomerId,
        stripeCustomerId: user?.stripeCustomerId || null,
        stripeSecretKeyExists: !!process.env.STRIPE_SECRET_KEY,
        stripePublishableKeyExists: !!process.env.STRIPE_PUBLISHABLE_KEY,
        stripeSecretKeyPrefix: process.env.STRIPE_SECRET_KEY?.substring(0, 7),
        nodeEnv: process.env.NODE_ENV,
        apiVersion: '2023-10-16'
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// @desc    Handle Stripe webhooks
// @route   POST /api/stripe/webhook
// @access  Public (Stripe calls this)
router.post('/webhook', express.raw({type: 'application/json'}), async (req, res) => {
  const sig = req.headers['stripe-signature'];
  let event;

  try {
    event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error('❌ Webhook signature verification failed:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  const intent = event.data.object;
  try {
    if (['payment_intent.amount_capturable_updated', 'payment_intent.succeeded', 'payment_intent.canceled'].includes(event.type)
        && intent.metadata?.orderId) {
      const order = await Order.findById(intent.metadata.orderId);
      if (order) {
        // Webhook delivery can arrive out of order. Settle the current Stripe state.
        await settlePayment(order, await stripe.paymentIntents.retrieve(intent.id));
      }
    }
    res.json({ received: true });
  } catch (error) {
    console.error('Stripe webhook settlement:', error);
    res.sendStatus(500);
  }
});

module.exports = router;
