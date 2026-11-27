const Order = require('../models/Order');
const Product = require('../models/Product');
const stripe = require('../config/stripe');
const User = require('../models/User');

function orderQuantities(items, key = item => item.product) {
  const quantities = new Map();
  for (const item of items) {
    const id = String(key(item));
    quantities.set(id, (quantities.get(id) || 0) + item.quantity);
  }
  return quantities;
}

async function updateInventory(order, reserve) {
  return Order.db.transaction(async session => {
    const from = reserve ? 'pending' : 'reserved';
    const to = reserve ? 'reserved' : 'released';
    const claimed = await Order.updateOne(
      { _id: order._id, inventoryStatus: from, isPaid: false },
      { inventoryStatus: to },
      { session }
    );
    if (!claimed.modifiedCount) return;

    function outOfStock() {
      const error = new Error('An item sold out before payment could be completed.');
      error.code = 'OUT_OF_STOCK';
      return error;
    }

    for (const [id, quantity] of orderQuantities(order.orderItems)) {
      const filter = reserve ? { _id: id, inventory: { $gte: quantity }, isActive: { $ne: false } } : { _id: id };
      const result = await Product.updateOne(filter, {
        $inc: { inventory: reserve ? -quantity : quantity },
      }, { session });
      if (reserve && !result.modifiedCount) throw outOfStock();
    }

    const variants = orderQuantities(order.orderItems.filter(item => item.variantId), item => item.variantId);
    for (const [variantId, quantity] of variants) {
      const variant = { _id: variantId };
      if (reserve) variant.inventory = { $gte: quantity };
      const result = await Product.updateOne(
        { variants: { $elemMatch: variant } },
        { $inc: { 'variants.$.inventory': reserve ? -quantity : quantity } },
        { session }
      );
      if (reserve && !result.modifiedCount) throw outOfStock();
    }
  });
}

async function settlePayment(order, intent) {
  if (String(order._id) !== intent.metadata.orderId ||
      order.stripePaymentIntentId !== intent.id ||
      Math.round(order.totalPrice * 100) !== intent.amount || intent.currency !== 'usd') {
    return order;
  }

  if (intent.status === 'requires_capture' && !order.isPaid) {
    try {
      await updateInventory(order, true);
    } catch (error) {
      if (error.code !== 'OUT_OF_STOCK') throw error;
      await stripe.paymentIntents.cancel(intent.id, {}, { idempotencyKey: `stock-cancel-${intent.id}` });
      await Order.updateOne({ _id: order._id, inventoryStatus: 'pending' }, { inventoryStatus: 'released' });
      return Order.findById(order._id);
    }

    const current = await Order.findById(order._id);
    if (current.inventoryStatus !== 'reserved' || current.isPaid) return current;
    intent = await stripe.paymentIntents.capture(intent.id, {}, { idempotencyKey: `capture-${intent.id}` });
  }

  if (intent.status === 'canceled') {
    await updateInventory(order, false);
    await Order.updateOne({ _id: order._id, inventoryStatus: 'pending' }, { inventoryStatus: 'released' });
  }

  if (intent.status === 'succeeded' && intent.amount_received === intent.amount) {
    await Order.db.transaction(async session => {
      const updated = await Order.updateOne({ _id: order._id, isPaid: false }, {
        isPaid: true,
        paidAt: new Date(),
        stripePaymentMethod: intent.payment_method,
        paymentResult: {
          id: intent.id,
          status: intent.status,
          update_time: new Date().toISOString(),
          email_address: intent.receipt_email,
        },
      }, { session });
      if (!updated.modifiedCount || !order.inventoryStatus) return;

      const cartKey = item => JSON.stringify([String(item.product), item.size, item.color]);
      const purchased = orderQuantities(order.orderItems, cartKey);
      const user = await User.findById(order.user).session(session);
      if (!user) return;
      for (const item of user.cart) {
        const key = cartKey(item);
        const sold = Math.min(item.quantity, purchased.get(key) || 0);
        item.quantity -= sold;
        purchased.set(key, (purchased.get(key) || 0) - sold);
      }
      await User.updateOne({ _id: user._id }, { cart: user.cart.filter(item => item.quantity > 0) }, { session });
    });
  }

  return Order.findById(order._id);
}

module.exports = { orderQuantities, settlePayment };
