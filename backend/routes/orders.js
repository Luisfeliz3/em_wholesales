// backend/routes/orders.js
const express = require('express');
const Order = require('../models/Order');
const Product = require('../models/Product');
const User = require('../models/User');
const auth = require('../middleware/auth');
const router = express.Router();
const mongoose = require('mongoose');
const { orderQuantities } = require('../services/checkout');

// IMPORTANT: Specific routes MUST come before parameterized routes
// Order: /myorders, / (admin), then /:id, etc.

// @desc    Get logged in user orders (SPECIFIC ROUTE - MUST COME FIRST)
// @route   GET /api/orders/myorders
// @access  Private
router.get('/myorders', auth, async (req, res) => {
  try {
    console.log('📦 Fetching orders for user:', req.user._id);
    
    const orders = await Order.find({ user: req.user._id })
      .sort({ createdAt: -1 })
      .populate('orderItems.product', 'name images price');

    console.log(`✅ Found ${orders.length} orders for user`);
    
    res.json({
      success: true,
      data: orders,
      count: orders.length
    });
  } catch (error) {
    console.error('Get user orders error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching user orders: ' + error.message
    });
  }
});

// @desc    Get all orders (Admin) - SPECIFIC ROUTE
// @route   GET /api/orders
// @access  Private/Admin
router.get('/', auth, async (req, res) => {
  try {
    if (!req.user.isAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Admin access required'
      });
    }

    const orders = await Order.find({})
      .populate('user', 'name email')
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      data: orders,
      count: orders.length
    });
  } catch (error) {
    console.error('Get all orders error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching orders'
    });
  }
});

// @desc    Get order by ID (PARAMETERIZED ROUTE - COMES AFTER SPECIFIC ROUTES)
// @route   GET /api/orders/:id
// @access  Private
router.get('/:id', auth, async (req, res) => {
  try {
    console.log('🔍 Fetching order by ID:', req.params.id);
    
    // Validate if the ID is a valid MongoDB ObjectId
    const isValidObjectId = require('mongoose').Types.ObjectId.isValid;
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid order ID format'
      });
    }
    
    const order = await Order.findById(req.params.id)
      .populate('user', 'name email')
      .populate('orderItems.product', 'name images price');

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      });
    }

    // Check if user owns the order or is admin
    if (order.user._id.toString() !== req.user._id.toString() && !req.user.isAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to access this order'
      });
    }

    res.json({
      success: true,
      data: order
    });
  } catch (error) {
    console.error('Get order error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching order: ' + error.message
    });
  }
});

// @desc    Create new order
// @route   POST /api/orders
// @access  Private
router.post('/', auth, async (req, res) => {
  try {
    const { checkoutId, orderItems, shippingAddress, paymentMethod } = req.body;
    const fields = ['street', 'city', 'state', 'zipCode', 'country'];
    if ((checkoutId !== undefined && (typeof checkoutId !== 'string' || !/^[a-f0-9]{24}$/.test(checkoutId))) ||
        !Array.isArray(orderItems) || !orderItems.length ||
        !orderItems.every(item => item && mongoose.isValidObjectId(item.product) &&
          Number.isSafeInteger(item.quantity) && item.quantity > 0) ||
        !fields.every(field => typeof shippingAddress?.[field] === 'string' && shippingAddress[field].trim()) ||
        !['Credit Card', 'Apple Pay', 'Google Pay'].includes(paymentMethod)) {
      return res.status(400).json({ success: false, message: 'Check your cart, shipping address, and payment method.' });
    }

    if (checkoutId) {
      const previous = await Order.findOne({ _id: checkoutId, user: req.user._id });
      if (previous) return res.json({ success: true, data: previous });
    }

    const quantities = orderQuantities(orderItems);
    const products = await Product.find({ _id: { $in: [...quantities.keys()] }, isActive: { $ne: false } });
    const byId = new Map(products.map(product => [String(product._id), product]));
    for (const [id, quantity] of quantities) {
      const product = byId.get(id);
      if (!product || product.inventory < quantity) {
        return res.status(409).json({ success: false, message: `${product?.name || 'An item'} is unavailable in the requested quantity.` });
      }
    }

    const quotedItems = orderItems.map(item => {
      const product = byId.get(String(item.product));
      const variant = product.variants.find(option => option.name && option.name === item.size) || product.variants[0];
      const price = variant?.price ?? product.price;
      return {
        product: product._id,
        name: product.name,
        image: product.images[0]?.url,
        quantity: item.quantity,
        size: item.size,
        variantId: variant?._id,
        color: item.color,
        price: Math.round(price * 100) / 100,
      };
    });
    const variantQuantities = orderQuantities(quotedItems.filter(item => item.variantId), item => item.variantId);
    if (products.some(product => product.variants.some(variant =>
      (variantQuantities.get(String(variant._id)) || 0) > (variant.inventory ?? product.inventory)))) {
      return res.status(409).json({ success: false, message: 'A product option is unavailable in the requested quantity.' });
    }
    if (quotedItems.some(item => !Number.isFinite(item.price) || item.price < 0)) {
      return res.status(409).json({ success: false, message: 'An item has no valid price. Please contact the store.' });
    }

    const subtotal = quotedItems.reduce((sum, item) => sum + Math.round(item.price * 100) * item.quantity, 0);
    const tax = Math.round(subtotal * 0.08);
    const shipping = subtotal > 5000 ? 0 : 1000;
    const createdOrder = await Order.create({
      ...(checkoutId && { _id: checkoutId }),
      user: req.user._id,
      orderItems: quotedItems,
      shippingAddress: Object.fromEntries(fields.map(field => [field, shippingAddress[field].trim()])),
      paymentMethod,
      itemsPrice: subtotal / 100,
      taxPrice: tax / 100,
      shippingPrice: shipping / 100,
      totalPrice: (subtotal + tax + shipping) / 100,
      inventoryStatus: 'pending',
    });

    const populatedOrder = await Order.findById(createdOrder._id)
      .populate('user', 'name email')
      .populate('orderItems.product', 'name images');

    res.status(201).json({
      success: true,
      data: populatedOrder,
      message: 'Order created successfully'
    });
  } catch (error) {
    if (error.code === 11000 && req.body.checkoutId) {
      const previous = await Order.findOne({ _id: req.body.checkoutId, user: req.user._id });
      if (previous) return res.json({ success: true, data: previous });
    }
    console.error('Order creation error:', error);
    res.status(500).json({
      success: false,
      message: 'Error creating order: ' + error.message
    });
  }
});

// @desc    Update order to delivered (Admin)
// @route   PUT /api/orders/:id/deliver
// @access  Private/Admin
router.put('/:id/deliver', auth, async (req, res) => {
  try {
    if (!req.user.isAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Admin access required'
      });
    }

    const order = await Order.findById(req.params.id);

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      });
    }

    order.isDelivered = true;
    order.deliveredAt = Date.now();

    const updatedOrder = await order.save();

    res.json({
      success: true,
      data: updatedOrder,
      message: 'Order delivered successfully'
    });
  } catch (error) {
    console.error('Update order to delivered error:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating order delivery status'
    });
  }
});

module.exports = router;