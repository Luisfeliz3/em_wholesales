import React, { useEffect, useState } from 'react';
import {
  Container,
  Paper,
  Typography,
  Box,
  Button,
  Grid,
  Card,
  CardContent,
  Divider,
  Alert,
  CircularProgress,
  Chip,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
} from '@mui/material';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import API from '../utils/api';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import LocalShippingIcon from '@mui/icons-material/LocalShipping';
import PaymentIcon from '@mui/icons-material/Payment';
import ReceiptIcon from '@mui/icons-material/Receipt';
import ShoppingBagIcon from '@mui/icons-material/ShoppingBag';
import PrintIcon from '@mui/icons-material/Print';
import no_image_avl from "../images/no_images.jpeg";

import { clearCartLocal } from '../store/slices/cartSlice';

const OrderConfirmationPage = () => {
  const { id } = useParams();
  const [query] = useSearchParams();
  const intentId = query.get('payment_intent');
  const dispatch = useDispatch();
  const navigate = useNavigate();
  
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const { userInfo } = useSelector((state) => state.auth);
  const loading = order?._id !== id && !error;

  useEffect(() => {
    if (!userInfo) {
      navigate(`/login?redirect=/orderconfirmation/${id}`, { replace: true });
      return;
    }

    const controller = new AbortController();
    let timer;
    let checks = 0;
    const config = { signal: controller.signal };

    async function refreshOrder() {
      let current;
      try {
        const { data } = await API.get(`/orders/${id}`, config);
        current = data.data;

        if (intentId && !current.isPaid && current.inventoryStatus !== 'released') {
          const response = await API.post('/stripe/confirm-payment', {
            orderId: id,
            paymentIntentId: intentId,
          }, config).catch(() => null);
          if (response?.data?.data?.isPaid || response?.data?.data?.inventoryStatus === 'released') {
            // Reload the order so the receipt uses the populated order details.
            current = (await API.get(`/orders/${id}`, config)).data.data;
          }
        }

        if (controller.signal.aborted) return;
        setOrder(current);
        setError('');
        if (current.isPaid || current.inventoryStatus === 'released') {
          const pending = JSON.parse(sessionStorage.getItem('pendingCheckout'));
          if (pending?.checkoutId === id) {
            sessionStorage.removeItem('pendingCheckout');
            if (current.isPaid) dispatch(clearCartLocal());
          }
          return;
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err.response?.data?.message || 'Could not load your order. Please try again.');
      }

      if (checks++ < 9 && (current || intentId)) {
        timer = setTimeout(refreshOrder, 4000);
      }
    }

    setError('');
    refreshOrder();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [attempt, dispatch, id, intentId, userInfo, navigate]);

  const handlePrint = () => {
    window.print();
  };

  if (loading) {
    return (
      <Container sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress />
        <Typography variant="h6" sx={{ ml: 2 }}>
          Loading order confirmation...
        </Typography>
      </Container>
    );
  }

  if (error) {
    return (
      <Container sx={{ py: 4 }}>
        <Alert 
          severity="error" 
          action={
            <Button color="inherit" size="small" onClick={() => setAttempt(value => value + 1)}>
              Try Again
            </Button>
          }
        >
          {error}
        </Alert>
      </Container>
    );
  }

  if (!order || order._id !== id) {
    return (
      <Container sx={{ py: 4 }}>
        <Alert severity="warning">
          Order not found
        </Alert>
        <Button
          variant="contained"
          onClick={() => navigate('/orders')}
          sx={{ mt: 2 }}
        >
          View My Orders
        </Button>
      </Container>
    );
  }

  return (
    <Container className="order-receipt" maxWidth="lg" sx={{ py: 4 }}>
      {/* Success Header */}
      <Paper sx={{ p: 4, mb: 4, textAlign: 'center', bgcolor: '#f0fdf4' }}>
        {order.isPaid && <CheckCircleIcon sx={{ fontSize: 64, color: '#22c55e', mb: 2 }} />}
        <Typography variant="h4" gutterBottom color="success.main">
          {order.isPaid ? 'Order complete' : 'Order status'}
        </Typography>
        <Typography variant="h6" color="text.secondary" gutterBottom>
          {order.isPaid ? 'Your payment was received.' : order.inventoryStatus === 'released' ? 'Payment was canceled.' : 'Payment is awaiting confirmation.'}
        </Typography>
        <Typography variant="body1" color="text.secondary">
          Order #{order._id?.slice(-8)}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          {order.isPaid && order.paidAt
            ? `Paid on ${new Date(order.paidAt).toLocaleString()}`
            : `Placed on ${new Date(order.createdAt).toLocaleString()}`}
        </Typography>
        <Box sx={{ mt: 3, display: 'flex', gap: 2, justifyContent: 'center', flexWrap: 'wrap' }}>
          <Button 
            variant="contained" 
            onClick={() => navigate('/products')}
            startIcon={<ShoppingBagIcon />}
          >
            Continue Shopping
          </Button>
          <Button 
            variant="outlined" 
            onClick={() => navigate('/orders')}
            startIcon={<ReceiptIcon />}
          >
            View All Orders
          </Button>
          {order.isPaid ? (
            <Button variant="outlined" onClick={handlePrint} startIcon={<PrintIcon />}>
              Print Receipt
            </Button>
          ) : order.inventoryStatus === 'released' ? (
            <Button variant="outlined" onClick={() => navigate('/cart')}>Return to Cart</Button>
          ) : (
            <Button variant="outlined" onClick={() => setAttempt(value => value + 1)}>
              Check Payment Status
            </Button>
          )}
        </Box>
      </Paper>

      {order.isPaid && (
        <Typography component="h2" variant="h5" gutterBottom>
          Receipt
        </Typography>
      )}
      <Grid container spacing={3}>
        {/* Order Status Cards */}
        <Grid item xs={12} md={4}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                <PaymentIcon sx={{ mr: 1, color: order.isPaid ? '#22c55e' : '#eab308' }} />
                <Typography variant="h6">Payment Status</Typography>
              </Box>
              <Chip
                label={order.isPaid ? 'Paid' : order.inventoryStatus === 'released' ? 'Canceled' : 'Pending'}
                color={order.isPaid ? 'success' : 'warning'}
                sx={{ mb: 1 }}
              />
              {order.paidAt && (
                <Typography variant="caption" display="block" color="text.secondary">
                  Paid on: {new Date(order.paidAt).toLocaleString()}
                </Typography>
              )}
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={4}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                <LocalShippingIcon sx={{ mr: 1, color: order.isDelivered ? '#22c55e' : '#eab308' }} />
                <Typography variant="h6">Shipping Status</Typography>
              </Box>
              <Chip
                label={order.isDelivered ? 'Delivered' : 'Processing'}
                color={order.isDelivered ? 'success' : 'info'}
                sx={{ mb: 1 }}
              />
              {order.deliveredAt && (
                <Typography variant="caption" display="block" color="text.secondary">
                  Delivered on: {new Date(order.deliveredAt).toLocaleString()}
                </Typography>
              )}
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={4}>
          <Card sx={{ height: '100%', bgcolor: '#f8fafc' }}>
            <CardContent>
              <Typography variant="h6" gutterBottom color="primary.main">
                Order Total
              </Typography>
              <Typography variant="h3" fontWeight="bold" color="primary.main">
                ${order.totalPrice?.toFixed(2)}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                {order.orderItems?.length || 0} item(s) in order
              </Typography>
            </CardContent>
          </Card>
        </Grid>

        {/* Shipping Address */}
        <Grid item xs={12} md={6}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Shipping Address
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {order.shippingAddress?.street}<br />
                {order.shippingAddress?.city}, {order.shippingAddress?.state} {order.shippingAddress?.zipCode}<br />
                {order.shippingAddress?.country}
              </Typography>
            </CardContent>
          </Card>
        </Grid>

        {/* Payment Method */}
        <Grid item xs={12} md={6}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Payment Method
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {order.paymentMethod}
              </Typography>
              {order.isPaid && order.paymentResult && (
                <>
                  <Divider sx={{ my: 1 }} />
                  <Typography variant="caption" color="text.secondary" display="block">
                    Transaction ID: {order.paymentResult.id?.slice(-8)}
                  </Typography>
                </>
              )}
            </CardContent>
          </Card>
        </Grid>

        {/* Order Items */}
        <Grid item xs={12}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Order Items
              </Typography>
              <TableContainer>
                <Table>
                  <TableHead sx={{ bgcolor: 'grey.50' }}>
                    <TableRow>
                      <TableCell>Product</TableCell>
                      <TableCell align="center">Quantity</TableCell>
                      <TableCell align="right">Unit Price</TableCell>
                      <TableCell align="right">Total</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {order.orderItems?.map((item, index) => (
                      <TableRow key={index} hover>
                        <TableCell>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                            <img
                              src={item.image || no_image_avl}
                              alt={item.name}
                              style={{
                                width: 60,
                                height: 60,
                                objectFit: 'cover',
                                borderRadius: 4,
                              }}
                              onError={(e) => {
                                e.target.src = no_image_avl;
                              }}
                            />
                            <Box>
                              <Typography variant="body1" fontWeight="medium">
                                {item.name}
                              </Typography>
                              <Typography variant="caption" color="text.secondary" display="block">
                                Size: {item.size || 'N/A'} | Color: {item.color || 'N/A'}
                              </Typography>
                            </Box>
                          </Box>
                        </TableCell>
                        <TableCell align="center">
                          <Typography variant="body2">
                            {item.quantity}
                          </Typography>
                        </TableCell>
                        <TableCell align="right">
                          <Typography variant="body2">
                            ${item.price?.toFixed(2)}
                          </Typography>
                        </TableCell>
                        <TableCell align="right">
                          <Typography variant="body2" fontWeight="bold" color="primary.main">
                            ${(item.quantity * item.price).toFixed(2)}
                          </Typography>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>

              <Divider sx={{ my: 2 }} />

              {/* Order Summary */}
              <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                <Box sx={{ width: { xs: '100%', sm: 300 } }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                    <Typography variant="body2" color="text.secondary">
                      Subtotal:
                    </Typography>
                    <Typography variant="body2">
                      ${order.itemsPrice?.toFixed(2)}
                    </Typography>
                  </Box>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                    <Typography variant="body2" color="text.secondary">
                      Shipping:
                    </Typography>
                    <Typography variant="body2">
                      {order.shippingPrice === 0 ? 'FREE' : `$${order.shippingPrice?.toFixed(2)}`}
                    </Typography>
                  </Box>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                    <Typography variant="body2" color="text.secondary">
                      Tax:
                    </Typography>
                    <Typography variant="body2">
                      ${order.taxPrice?.toFixed(2)}
                    </Typography>
                  </Box>
                  <Divider sx={{ my: 1 }} />
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 1 }}>
                    <Typography variant="h6" fontWeight="bold">
                      Total:
                    </Typography>
                    <Typography variant="h6" fontWeight="bold" color="primary.main">
                      ${order.totalPrice?.toFixed(2)}
                    </Typography>
                  </Box>
                </Box>
              </Box>
            </CardContent>
          </Card>
        </Grid>

        {/* Next Steps / What's Next */}
        <Grid item xs={12}>
          <Alert severity="info" sx={{ bgcolor: '#f0f9ff' }}>
            <Typography variant="subtitle1" fontWeight="bold" gutterBottom>
              What's Next?
            </Typography>
            <Grid container spacing={2}>
              <Grid item xs={12} sm={4}>
                <Typography variant="body2">
                  <strong>1.</strong> We'll process your order within 24 hours
                </Typography>
              </Grid>
              <Grid item xs={12} sm={4}>
                <Typography variant="body2">
                  <strong>2.</strong> You'll receive a shipping confirmation email
                </Typography>
              </Grid>
              <Grid item xs={12} sm={4}>
                <Typography variant="body2">
                  <strong>3.</strong> Track your order from your profile
                </Typography>
              </Grid>
            </Grid>
          </Alert>
        </Grid>

        {/* Need Help Section */}
        <Grid item xs={12}>
          <Paper sx={{ p: 3, textAlign: 'center', bgcolor: '#f8fafc' }}>
            <Typography variant="body2" color="text.secondary">
              Have questions about your order? Contact our customer support team at{' '}
              <strong>support@emwholesales.com</strong> or call{' '}
              <strong>1-800-XXX-XXXX</strong>
            </Typography>
          </Paper>
        </Grid>
      </Grid>

      {/* Print Styles */}
      <style>{`
        @media print {
          .order-receipt {
            padding: 0;
            margin: 0;
            max-width: 100%;
          }
          header, .order-receipt .MuiButton-root {
            display: none;
          }
          .order-receipt .MuiAlert-root {
            display: none;
          }
          .order-receipt .MuiPaper-root {
            box-shadow: none;
            border: 1px solid #ddd;
          }
        }
      `}</style>
    </Container>
  );
};

export default OrderConfirmationPage;