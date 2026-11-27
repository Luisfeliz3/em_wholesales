import React, { useState, useEffect } from 'react';
import {
  Container,
  Button,
  Typography,
  Box,
  Stepper,
  Step,
  StepLabel,
  Card,
  CardContent,
  Grid,
  Divider,
  Alert,
  CircularProgress,
} from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { createOrder } from '../store/slices/orderSlice';
import { clearCartLocal } from '../store/slices/cartSlice';
import StripePayment from '../components/Payments/StripePayment';
import no_img_avl from "../images/no_images.jpeg";

const steps = ['Shipping', 'Review & Pay'];

const PlaceOrderPage = () => {
  const [showStripePayment, setShowStripePayment] = useState(false);
  const [createdOrder, setCreatedOrder] = useState(null);
  const [localError, setLocalError] = useState('');

  const { cartItems, shippingAddress } = useSelector((state) => state.cart);
  const { userInfo } = useSelector((state) => state.auth);
  const { loading, error } = useSelector((state) => state.order);
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const subtotal = cartItems.reduce((sum, item) => sum + Math.round(item.price * 100) * item.quantity, 0);
  const itemsPrice = createdOrder?.itemsPrice ?? subtotal / 100;
  const taxPrice = createdOrder?.taxPrice ?? Math.round(subtotal * 0.08) / 100;
  const shippingPrice = createdOrder?.shippingPrice ?? (subtotal > 5000 ? 0 : 10);
  const totalPrice = createdOrder?.totalPrice ?? (itemsPrice + taxPrice + shippingPrice);
  const checkoutStorageKey = 'pendingCheckout';
  const reviewItems = createdOrder?.orderItems ?? cartItems;

  useEffect(() => {
    if (!userInfo) navigate('/login?redirect=placeorder');
    else if (!shippingAddress?.street) navigate('/shipping');
  }, [userInfo, shippingAddress, navigate]);

  function handlePaymentSuccess(paidOrder) {
    setShowStripePayment(false);
    sessionStorage.removeItem(checkoutStorageKey);
    dispatch(clearCartLocal());
    navigate(`/orderconfirmation/${paidOrder._id}`, { replace: true });
  }

  function handlePaymentCanceled(message) {
    sessionStorage.removeItem(checkoutStorageKey);
    setShowStripePayment(false);
    setCreatedOrder(null);
    setLocalError(message);
  }

  async function placeOrderHandler() {
    setLocalError('');
    const orderItems = cartItems.map(({ product, quantity, size, color }) => ({ product, quantity, size, color }));
    const signature = JSON.stringify([userInfo._id || userInfo.id, orderItems, shippingAddress]);
    try {
      const previous = JSON.parse(sessionStorage.getItem(checkoutStorageKey));
      const checkoutId = previous?.signature === signature
        ? previous.checkoutId
        : Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => byte.toString(16).padStart(2, '0')).join('');
      sessionStorage.setItem(checkoutStorageKey, JSON.stringify({ signature, checkoutId }));

      const { data } = await dispatch(createOrder({
        checkoutId, orderItems, shippingAddress, paymentMethod: 'Credit Card',
      })).unwrap();
      if (data.isPaid) {
        handlePaymentSuccess(data);
      } else if (data.inventoryStatus === 'released') {
        handlePaymentCanceled('This payment was canceled. Review your cart before trying again.');
      } else {
        setCreatedOrder(data);
        setShowStripePayment(true);
      }
    } catch (err) {
      setLocalError(typeof err === 'string' ? err : err.message || 'Could not start checkout.');
    }
  }

  if (cartItems.length === 0) {
    return (
      <Container maxWidth="lg" sx={{ py: 4, textAlign: 'center' }}>
        <Typography variant="h4" gutterBottom>
          Your Cart is Empty
        </Typography>
        <Button 
          variant="contained" 
          onClick={() => navigate('/products')}
          sx={{ mt: 2 }}
        >
          Continue Shopping
        </Button>
      </Container>
    );
  }

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      <Stepper activeStep={1} sx={{ mb: 4 }}>
        {steps.map((label) => (
          <Step key={label}>
            <StepLabel>{label}</StepLabel>
          </Step>
        ))}
      </Stepper>

      <Typography variant="h4" component="h1" gutterBottom>
        Review Order
      </Typography>

      {(error || localError) && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {error || localError}
        </Alert>
      )}

      <Grid container spacing={4}>
        {/* Order Details */}
        <Grid item xs={12} md={8}>
          {/* Shipping Address */}
          <Card sx={{ mb: 3 }}>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Shipping Address
              </Typography>
              {shippingAddress ? (
                <>
                  <Typography>
                    {shippingAddress.street}<br />
                    {shippingAddress.city}, {shippingAddress.state} {shippingAddress.zipCode}<br />
                    {shippingAddress.country}
                  </Typography>
                  <Button 
                    variant="text" 
                    onClick={() => navigate('/shipping')}
                    sx={{ mt: 1 }}
                  >
                    Edit
                  </Button>
                </>
              ) : (
                <Typography color="text.secondary">
                  No shipping address provided
                </Typography>
              )}
            </CardContent>
          </Card>

          {/* Order Items */}
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Order Items ({cartItems.length})
              </Typography>
              {reviewItems.map((item, index) => (
                <Box key={`${item.product}-${item.size}-${item.color}`}>
                  <Box sx={{ display: 'flex', alignItems: 'center', py: 2 }}>
                    <img
                      src={item.image || no_img_avl}
                      alt={item.name}
                      style={{
                        width: 60,
                        height: 60,
                        objectFit: 'cover',
                        borderRadius: 4,
                        marginRight: 16,
                      }}
                      onError={(e) => {
                        e.target.src = no_img_avl;
                      }}
                    />
                    <Box sx={{ flex: 1 }}>
                      <Typography variant="body1" fontWeight="medium">
                        {item.name}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        Size: {item.size} | Color: {item.color}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        ${item.price} each
                      </Typography>
                    </Box>
                    <Typography variant="body1" fontWeight="medium">
                      {item.quantity} x ${item.price} = ${(item.quantity * item.price).toFixed(2)}
                    </Typography>
                  </Box>
                  {index < reviewItems.length - 1 && <Divider />}
                </Box>
              ))}
            </CardContent>
          </Card>
        </Grid>

        {/* Order Summary */}
        <Grid item xs={12} md={4}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Order Summary
              </Typography>
              
              <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                <Typography>Items ({cartItems.length}):</Typography>
                <Typography>${itemsPrice.toFixed(2)}</Typography>
              </Box>
              
              <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                <Typography>Shipping:</Typography>
                <Typography>
                  {shippingPrice === 0 ? 'FREE' : `$${shippingPrice.toFixed(2)}`}
                </Typography>
              </Box>
              
              <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                <Typography>Tax:</Typography>
                <Typography>${taxPrice.toFixed(2)}</Typography>
              </Box>
              
              <Divider sx={{ my: 2 }} />
              
              <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 3 }}>
                <Typography variant="h6">Total:</Typography>
                <Typography variant="h6">${totalPrice.toFixed(2)}</Typography>
              </Box>

              <Button
                fullWidth
                variant="contained"
                size="large"
                onClick={placeOrderHandler}
                disabled={loading || !userInfo || !shippingAddress?.street}
                sx={{ py: 1.5 }}
              >
                {loading ? (
                  <CircularProgress size={24} color="inherit" />
                ) : (
                  createdOrder ? 'Resume payment' : 'Continue to secure payment'
                )}
              </Button>

              <Typography variant="body2" color="text.secondary" align="center" sx={{ mt: 2 }}>
                By placing your order, you agree to our Terms of Service and Privacy Policy
              </Typography>

              {itemsPrice < 50 && shippingPrice > 0 && (
                <Alert severity="info" sx={{ mt: 2 }}>
                  Add ${(50 - itemsPrice).toFixed(2)} more for free shipping!
                </Alert>
              )}
            </CardContent>
          </Card>

          {/* Order Security Info */}
          <Card sx={{ mt: 2 }}>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                <Box component="span" sx={{ color: 'success.main' }}>
                  🔒 Secure Checkout
                </Box>
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Your payment information is encrypted and secure. 
                 Stripe processes your payment.
              </Typography>
            </CardContent>
          </Card>

          {/* Continue Shopping */}
          <Button
            fullWidth
            variant="outlined"
            onClick={() => navigate('/products')}
            sx={{ mt: 2 }}
          >
            Continue Shopping
          </Button>
        </Grid>
      </Grid>

      {showStripePayment && (
        <StripePayment order={createdOrder} onClose={() => setShowStripePayment(false)}
          onSuccess={handlePaymentSuccess} onCanceled={handlePaymentCanceled} />
      )}
    </Container>
  );
};

export default PlaceOrderPage;